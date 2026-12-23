# API Contract | WarungCerdas v1.0

- **Base URL:** `/api/v1`
- **Content-Type:** `application/json`
- **Autentikasi:** `Authorization: Bearer <token>` (wajib untuk semua endpoint kecuali `GET /health` dan `POST /auth/login`)
- **Format Tanggal:** `YYYY-MM-DD` (tanggal EXP & filter) dan ISO-8601 `YYYY-MM-DDTHH:mm:ssZ` (timestamp)

---

## 0. Standar Response, Timeout & Konstanta (Enum)

### Format Response Sukses (`200` / `201`)
```json
{
  "success": true,
  "message": "Pesan singkat status aksi",
  "data": {}
}
```

### Format Response Gagal (`400` / `401` / `404` / `409` / `500` / `503` / `504`)
```json
{
  "success": false,
  "error_code": "VALIDATION_ERROR",
  "message": "Pesan error yang jelas untuk ditampilkan di UI",
  "errors": [
    { "field": "sell_price", "message": "Harga jual harus lebih dari 0" }
  ]
}
```

### Aturan Timeout & Cold Start (Render Free Tier)
Karena layanan backend di-deploy pada infrastruktur gratis Render yang mengalami *spin-down* (*cold start*) saat tidak aktif, Frontend dan Backend wajib menerapkan batasan waktu (*timeout*) berikut:

1. **Timeout Sisi Client (Frontend → Backend):**
   - **Pengecekan awal (`GET /health`):** `30000ms` (30 detik) untuk membangunkan server saat aplikasi pertama kali dibuka.
   - **Request transaksi & CRUD standar:** `15000ms` (15 detik).
   - **Penanganan jika Timeout / `502` / `503` / `504`:** Frontend menghentikan *loading spinner* dan menampilkan pesan ramah pengguna:
     > *"Server sedang dalam proses pemanasan (cold start) atau sementara sibuk. Silakan tunggu sebentar atau kembali lagi dalam 15 menit."*
   - **Keamanan Retry Transaksi:** Jika `POST /transactions` mengalami *timeout*, Frontend wajib menggunakan `idempotency_key` yang sama saat mencoba ulang agar transaksi dan pemotongan stok tidak tercatat ganda.

2. **Timeout Sisi Server (Backend → Eksternal):**
   - **Koneksi Database PostgreSQL:** Maksimal `10000ms` (10 detik). Jika melewati batas waktu, Backend mengembalikan HTTP `504 Gateway Timeout` dengan payload:
     ```json
     {
       "success": false,
       "error_code": "SERVER_TIMEOUT",
       "message": "Server membutuhkan waktu terlalu lama untuk merespons (cold start). Silakan kembali lagi dalam 15 menit.",
       "retry_after_minutes": 15
     }
     ```
   - **Middleware Timeout Global Express:** Maksimal `14000ms` (14 detik) per request agar respons `504` tetap dikirim sebelum timeout client `15s`.
   - **Pemanggilan Layanan AI (`POST /predict`):** Maksimal `5000ms` (5 detik). Jika layanan AI *timeout* atau sedang *cold start*, Backend **tidak boleh gagal (`500`)**, melainkan langsung mengembalikan `200 OK` dengan `"fallback": true` agar pemilik warung tetap bisa mengisi kategori dan satuan secara manual.

---

### Nilai Tetap (Enum)

#### 1. Kategori Produk (14 Kelas)
1. `Beras & Biji-bijian`
2. `Minyak, Gula & Tepung`
3. `Telur & Produk Segar`
4. `Mie & Makanan Instan`
5. `Bumbu Dapur & Penyedap`
6. `Minuman Kemasan & Botol`
7. `Kopi, Teh & Seduhan`
8. `Makanan Ringan & Biskuit`
9. `Roti & Kue Kemasan`
10. `Sabun, Sampo & Perawatan Diri`
11. `Detergen & Kebersihan Rumah`
12. `Kebutuhan Bayi & Kesehatan`
13. `Rokok & Korek Api`
14. `Gas, Galon & Perlengkapan Umum`

#### 2. Satuan Produk (13 Satuan)
`pcs` | `pak` | `renteng` | `dus` | `bal` | `karung` | `botol` | `kaleng` | `kg` | `gram` | `liter` | `tabung` | `galon`

#### 3. Status EXP Batch
- `safe` — Aman (`> exp_days` dari hari ini)
- `near_exp` — Hampir kedaluwarsa (`0` s.d. `exp_days` hari dari hari ini, default `exp_days = 30`)
- `expired` — Kedaluwarsa (`< hari ini`)
- `unrecorded` — Belum dicatat (`expired_date` bernilai `null`)

#### 4. Tipe Mutasi Stok
`IN` | `SALE` | `CORRECTION` | `SEPARATE` | `RETURN`

---

## 1. Health Check & Autentikasi

### `GET /health`
Cek kesiapan server sekaligus *wake-up ping* saat halaman web dibuka.
- **Response `200`:**
```json
{
  "success": true,
  "message": "Server aktif",
  "data": {
    "status": "ok",
    "timestamp": "2026-12-10T13:30:00Z"
  }
}
```

### `POST /auth/login`
Login pemilik toko (Pak Dede).
- **Request Body:**
```json
{
  "username": "pakdede",
  "password": "password123"
}
```
- **Response `200`:**
```json
{
  "success": true,
  "message": "Login berhasil",
  "data": {
    "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6...",
    "user": {
      "id": 1,
      "name": "Pak Dede",
      "username": "pakdede"
    }
  }
}
```
- **Response `401`:** Username atau password salah.

### `GET /auth/me`
Validasi sesi token saat aplikasi dimuat ulang.
- **Response `200`:**
```json
{
  "success": true,
  "message": "Sesi valid",
  "data": {
    "id": 1,
    "name": "Pak Dede",
    "username": "pakdede"
  }
}
```

---

## 2. Katalog Produk, Favorit & Saran AI (`/products`)

### `POST /products/suggest-meta`
Meminta saran kategori dan satuan dari layanan AI saat mendaftarkan produk baru. Endpoint ini **selalu mengembalikan HTTP `200`** (dengan `fallback: true` bila layanan AI *timeout*, *cold start*, atau skor keyakinan rendah) agar alur tambah produk tidak pernah terblokir.
- **Request Body:**
```json
{
  "name": "Beras Cap Topi Koki 5kg"
}
```
- **Response `200` (AI Berhasil & Yakin):**
```json
{
  "success": true,
  "message": "Saran kategori dan satuan ditemukan",
  "data": {
    "ai_log_id": 12,
    "suggested_category": "Beras & Biji-bijian",
    "suggested_unit": "karung",
    "confidence": 0.87,
    "fallback": false
  }
}
```
- **Response `200` (Fallback — AI Timeout / Cold Start / Tidak Yakin):**
```json
{
  "success": true,
  "message": "Layanan saran AI sedang bersiap (timeout). Silakan pilih kategori dan satuan secara manual, atau coba lagi dalam 15 menit.",
  "data": {
    "ai_log_id": 13,
    "suggested_category": null,
    "suggested_unit": null,
    "confidence": 0,
    "fallback": true
  }
}
```

### `GET /products`
Mengambil daftar produk aktif untuk halaman kasir dan katalog.
- **Query Params (opsional):**
  - `search` (string) — pencarian nama produk (*case-insensitive*)
  - `category` (string) — filter sesuai enum kategori
  - `is_favorite` (`true` | `false`) — filter produk favorit kasir cepat
  - `low_stock` (`true`) — filter produk dengan `stock <= min_stock`
- **Response `200`:**
```json
{
  "success": true,
  "message": "Daftar produk berhasil dimuat",
  "data": [
    {
      "id": 1,
      "name": "Telur Ayam Negeri",
      "category": "Telur & Produk Segar",
      "unit": "kg",
      "sell_price": 28000,
      "stock": 12.5,
      "min_stock": 5,
      "is_favorite": true,
      "nearest_exp_date": "2026-12-20",
      "nearest_exp_status": "near_exp"
    }
  ]
}
```

### `GET /products/:id`
Detail satu produk beserta daftar batch stok yang masih memiliki sisa (`remaining_qty > 0`).
- **Response `200`:**
```json
{
  "success": true,
  "message": "Detail produk ditemukan",
  "data": {
    "id": 1,
    "name": "Telur Ayam Negeri",
    "category": "Telur & Produk Segar",
    "unit": "kg",
    "sell_price": 28000,
    "stock": 12.5,
    "min_stock": 5,
    "is_favorite": true,
    "batches": [
      {
        "id": 14,
        "remaining_qty": 12.5,
        "buy_price": 25000,
        "expired_date": "2026-12-20",
        "exp_status": "near_exp",
        "status": "active"
      }
    ]
  }
}
```

### `POST /products`
Menambahkan produk baru ke katalog. Jika sebelumnya memanggil `POST /products/suggest-meta`, sertakan `ai_log_id` (opsional) untuk mencatat apakah saran AI diterima atau diubah manual.
- **Request Body:**
```json
{
  "name": "Kopi Kapal Api Special",
  "category": "Kopi, Teh & Seduhan",
  "unit": "renteng",
  "sell_price": 15000,
  "min_stock": 3,
  "is_favorite": true,
  "ai_log_id": 12
}
```
- **Response `201`:** Mengembalikan objek produk baru (`stock` awal bernilai `0`).

### `PATCH /products/:id`
Mengubah detail produk atau toggle status favorit (`is_favorite`).
- **Request Body (parsial, kirim field yang diubah saja):**
```json
{
  "sell_price": 16000,
  "min_stock": 5,
  "is_favorite": false
}
```
- **Response `200`:** Mengembalikan objek produk setelah diperbarui.

### `DELETE /products/:id`
Menonaktifkan produk dari katalog (*soft delete* agar riwayat transaksi dan mutasi lama tetap utuh).
- **Response `200`:**
```json
{
  "success": true,
  "message": "Produk berhasil dihapus dari katalog",
  "data": { "id": 1 }
}
```

---

## 3. Barang Masuk & Pemantauan EXP (`/batches`)

### `POST /batches`
Mencatat stok masuk per batch saat barang datang. Otomatis menambah `products.stock` dan mencatat log mutasi `IN`. Kirim `"expired_date": null` jika barang tidak memiliki tanggal kedaluwarsa.
- **Request Body:**
```json
{
  "product_id": 1,
  "quantity": 10,
  "buy_price": 25000,
  "expired_date": "2026-12-25"
}
```
- **Response `201`:**
```json
{
  "success": true,
  "message": "Barang masuk berhasil dicatat",
  "data": {
    "id": 14,
    "product_id": 1,
    "quantity_in": 10,
    "remaining_qty": 10,
    "buy_price": 25000,
    "expired_date": "2026-12-25",
    "exp_status": "near_exp",
    "status": "active"
  }
}
```

### `GET /batches`
Menampilkan daftar batch untuk halaman indikator EXP.
- **Query Params (opsional):**
  - `exp_status`: `safe` | `near_exp` | `expired` | `unrecorded`
  - `exp_days`: integer (default `30`, ambang batas hari hampir kedaluwarsa)
  - `product_id`: integer
- **Response `200`:**
```json
{
  "success": true,
  "message": "Daftar batch berhasil dimuat",
  "data": [
    {
      "id": 14,
      "product_id": 1,
      "product_name": "Telur Ayam Negeri",
      "unit": "kg",
      "remaining_qty": 10,
      "expired_date": "2026-12-25",
      "days_until_exp": 15,
      "exp_status": "near_exp",
      "status": "active"
    }
  ]
}
```

### `PATCH /batches/:id/dispose`
Mencatat barang yang dipisahkan dari rak (`SEPARATE`) atau diretur ke sales (`RETURN`). Otomatis mengurangi `remaining_qty` batch serta stok layak jual (`products.stock`) dan mencatat mutasi.
- **Request Body:**
```json
{
  "action": "RETURN",
  "quantity": 2,
  "notes": "Diretur ke sales karena mendekati EXP"
}
```
- **Response `200`:**
```json
{
  "success": true,
  "message": "Tindakan pisah/retur berhasil dicatat",
  "data": {
    "batch_id": 14,
    "remaining_qty": 8,
    "status": "active",
    "product_stock_after": 10.5
  }
}
```

---

## 4. Kasir Cepat & Transaksi (`/transactions`)

### `POST /transactions`
Menyimpan transaksi penjualan dan otomatis mengurangi `products.stock`.
- **`idempotency_key`:** UUID unik yang dibuat Frontend per keranjang untuk mencegah transaksi ganda jika tombol Simpan tertekan dua kali atau terjadi *timeout* saat *cold start*. Jika key yang sama dikirim ulang dengan isi `items` yang sama (setelah normalisasi/merge `product_id`), Backend mengembalikan respons transaksi yang sudah tersimpan (`200`). Jika `items` berbeda, Backend menolak dengan `409 IDEMPOTENCY_CONFLICT`.
- **`allow_negative_stock`:** Default `false`. Jika ada item yang jumlah belinya melebihi `stock` tercatat, Backend mengembalikan `409 Conflict` agar Frontend menampilkan dialog konfirmasi *"Stok tercatat kurang, lanjutkan sebagai koreksi?"*. Jika pemilik memilih lanjut, Frontend mengirim ulang payload yang sama dengan `"allow_negative_stock": true`.
- **FEFO & Format Invoice:** Pengurangan `product_batches` aktif dilakukan otomatis dengan urutan FEFO (`expired_date ASC NULLS LAST, id ASC`). Setiap pengurangan batch dicatat sebagai mutasi `SALE` dengan `batch_id`, dan jika stok kurang hanya selisih minusnya yang dicatat sebagai `CORRECTION` (`batch_id: null`). Format `invoice_code` (`TRX-YYYYMMDD-<id>`) menggunakan `id` urutan global auto-increment (tidak reset per hari).
- **Request Body:**
```json
{
  "idempotency_key": "550e8400-e29b-41d4-a716-446655440000",
  "allow_negative_stock": false,
  "items": [
    { "product_id": 1, "quantity": 2 },
    { "product_id": 4, "quantity": 3 }
  ]
}
```
- **Response `201` (Berhasil):**
```json
{
  "success": true,
  "message": "Transaksi berhasil disimpan",
  "data": {
    "id": 102,
    "invoice_code": "TRX-20261210-001",
    "total_amount": 101000,
    "has_stock_correction": false,
    "created_at": "2026-12-10T08:15:00Z",
    "items": [
      {
        "product_id": 1,
        "product_name": "Telur Ayam Negeri",
        "unit": "kg",
        "quantity": 2,
        "unit_price": 28000,
        "subtotal": 56000
      },
      {
        "product_id": 4,
        "product_name": "Kopi Kapal Api Special",
        "unit": "renteng",
        "quantity": 3,
        "unit_price": 15000,
        "subtotal": 45000
      }
    ]
  }
}
```
- **Response `409` (Stok Tercatat Kurang — Butuh Konfirmasi):**
```json
{
  "success": false,
  "error_code": "INSUFFICIENT_STOCK",
  "message": "Stok tercatat tidak mencukupi untuk beberapa barang",
  "data": {
    "insufficient_items": [
      {
        "product_id": 1,
        "product_name": "Telur Ayam Negeri",
        "recorded_stock": 1,
        "requested_qty": 2
      }
    ]
  }
}
```
- **Response `409` (`idempotency_key` Dipakai Ulang dengan Keranjang Berbeda):**
```json
{
  "success": false,
  "error_code": "IDEMPOTENCY_CONFLICT",
  "message": "idempotency_key sudah digunakan untuk transaksi dengan isi keranjang yang berbeda"
}
```

### `GET /transactions`
Riwayat transaksi penjualan.
- **Query Params (opsional):** `date_from` (`YYYY-MM-DD`), `date_to` (`YYYY-MM-DD`)
- **Response `200`:**
```json
{
  "success": true,
  "message": "Riwayat transaksi berhasil dimuat",
  "data": [
    {
      "id": 102,
      "invoice_code": "TRX-20261210-001",
      "total_amount": 101000,
      "item_count": 2,
      "has_stock_correction": false,
      "created_at": "2026-12-10T08:15:00Z"
    }
  ]
}
```

### `GET /transactions/:id`
Detail item pada satu transaksi.
- **Response `200`:** Mengembalikan objek transaksi lengkap beserta array `items` (struktur identik dengan `data` pada `POST /transactions`).

---

## 5. Rekap, Mutasi Stok & Ekspor Data (`/recap`)

### `GET /recap/summary`
Ringkasan untuk halaman Rekap & Dasbor di aplikasi web.
- **Query Params (opsional):** `date_from`, `date_to`, `exp_days` (default `30`)
- **Response `200`:**
```json
{
  "success": true,
  "message": "Rekap berhasil dimuat",
  "data": {
    "sales_summary": {
      "total_revenue": 850000,
      "total_transactions": 24,
      "total_items_sold": 68
    },
    "alerts": {
      "low_stock_count": 3,
      "near_exp_count": 2,
      "expired_count": 1
    },
    "top_products": [
      {
        "product_id": 1,
        "product_name": "Telur Ayam Negeri",
        "unit": "kg",
        "total_qty_sold": 18.5,
        "total_revenue": 518000
      }
    ]
  }
}
```

### `GET /recap/mutations`
Log audit pergerakan stok agar saldo dapat ditelusuri ke setiap transaksi, barang masuk, maupun tindakan pisah/retur.
- **Query Params (opsional):** `product_id`, `type` (`IN` | `SALE` | `CORRECTION` | `SEPARATE` | `RETURN`), `date_from`, `date_to`
- **Response `200`:**
```json
{
  "success": true,
  "message": "Log mutasi stok berhasil dimuat",
  "data": [
    {
      "id": 45,
      "product_id": 1,
      "batch_id": 14,
      "product_name": "Telur Ayam Negeri",
      "unit": "kg",
      "type": "SALE",
      "qty_change": -2,
      "stock_after": 10.5,
      "reference_note": "TRX-20261210-001",
      "created_at": "2026-12-10T08:15:00Z"
    }
  ]
}
```

### `GET /recap/export`
Ekspor data transaksi atau stok dalam format JSON terstruktur (atau CSV via `?format=csv`) untuk kebutuhan analisis dan pembaruan dasbor tim Data Science.
- **Query Params (opsional):**
  - `dataset`: `transactions` | `products` | `batches` | `mutations` (default `transactions`)
  - `format`: `json` | `csv` (default `json`)
  - Kolom `dataset=transactions`: `transaction_id` (alias `t.id`), `invoice_code`, `created_at`, `has_stock_correction`, `product_id`, `product_name`, `unit`, `quantity`, `unit_price`, `subtotal`.

---

## 6. Kontrak Internal: Backend ↔ AI Service (FastAPI)

Endpoint ini **hanya dipanggil oleh Backend Express** menggunakan `timeout` maksimal `5000ms` (tidak terekspos langsung ke Frontend).

### `POST /predict`
- **Headers:** `X-Internal-API-Key: <AI_API_KEY>`
- **Request Body:**
```json
{
  "product_name": "Beras Cap Topi Koki 5kg"
}
```
- **Response `200`:**
```json
{
  "category": "Beras & Biji-bijian",
  "unit": "karung",
  "confidence": 0.87,
  "is_confident": true
}
```