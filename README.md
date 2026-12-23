# WarungCerdas - Backend REST API

Layanan backend REST API untuk aplikasi kasir (*Point of Sale*) dan manajemen stok berbasis *batch* kedaluwarsa **WarungCerdas**. Dirancang untuk menangani pencatatan transaksi harian warung kelontong dengan toleransi jaringan tidak stabil, pelacakan stok *First-Expired, First-Out* (FEFO), serta integrasi saran kategori berbasis AI.

## Live Deployment & Dokumentasi

- **Production Base URL:** `https://warungcerdas-backend.onrender.com`
- **Interactive API Playground (Scalar):** [warungcerdas-backend.onrender.com/docs](https://warungcerdas-backend.onrender.com/docs)
- **Health Check Endpoint:** [warungcerdas-backend.onrender.com/api/v1/health](https://warungcerdas-backend.onrender.com/api/v1/health)
- **Spesifikasi Kontrak API:** [`docs/api-contract.md`](docs/api-contract.md) | [`docs/openapi.json`](docs/openapi.json)

## Arsitektur & Fitur Utama

- **Idempotent POS Checkout:** Setiap transaksi kasir mewajibkan `idempotency_key` dan *row-level locking* (`FOR UPDATE`) di PostgreSQL untuk mencegah pencatatan transaksi ganda akibat koneksi terputus atau klik berulang.
- **FEFO Batch & Expiration Tracking:** Pengurangan stok saat penjualan otomatis memprioritaskan *batch* barang aktif dengan tanggal kedaluwarsa terdekat (zona waktu `Asia/Jakarta`), dilengkapi alur konfirmasi `409 Conflict` saat stok tercatat minus.
- **Graceful AI Fallback:** Integrasi prediksi kategori dan satuan produk (`POST /api/v1/products/suggest-meta`) dibatasi *timeout* ketat 5 detik (`AbortSignal`). Jika layanan ML belum siap atau lambat, API otomatis beralih ke mode manual (`HTTP 200` dengan `fallback: true`) tanpa memblokir alur kasir.
- **Cold-Start Guard & Connection Pooling:** Menggunakan PostgreSQL *connection pooling* (Neon) serta *timeout middleware* terpusat (`14s`) agar respons kegagalan tetap terstruktur sebelum batas waktu *client* habis.
- **Audit Trail & Data Export:** Pencatatan otomatis seluruh riwayat mutasi stok (`IN`, `SALE`, `CORRECTION`, `SEPARATE`, `RETURN`) serta ekspor langsung dataset ke format `JSON` dan `CSV` untuk kebutuhan analisis data.

## Tech Stack

- **Language & Runtime:** TypeScript, Node.js
- **Framework:** Express.js
- **Database:** PostgreSQL (`pg` connection pool, hosted on Neon)
- **Validation & Security:** Joi, JSON Web Token (`jsonwebtoken`), `bcryptjs`, CORS
- **API Documentation:** OpenAPI 3.1, Scalar API Reference
- **Deployment:** Render

## Struktur Direktori

```text
backend/
├── db/
│   ├── schema.sql          # Skema tabel relasional PostgreSQL dan index
│   └── seed.js             # Migrasi skema & data awal
├── docs/
│   ├── api-contract.md     # Kontrak API v1.0 dan aturan penanganan error
│   └── openapi.json        # Spesifikasi OpenAPI 3.1 untuk Scalar UI
├── src/
│   ├── config/
│   │   ├── constants.ts    # Enum 14 kategori, 13 satuan, dan tipe mutasi stok
│   │   └── db.ts           # Konfigurasi PostgreSQL connection pool
│   ├── controllers/        # Handler bisnis (auth, products, batches, transactions, recap)
│   ├── middlewares/        # Autentikasi JWT, validasi skema Joi, dan timeout/error handler
│   ├── routes/             # Definisi rute API /api/v1
│   ├── types/              # Deklarasi tipe TypeScript & augmentasi Express Request
│   ├── utils/              # Kalkulasi selisih hari dan status kedaluwarsa (EXP)
│   └── index.ts            # Entry point server Express & dokumentasi Scalar
├── .env.example
├── .gitignore
├── package.json
├── tsconfig.json
└── README.md
```

## Menjalankan Secara Lokal

1. **Instal dependensi:**
   ```bash
   pnpm install
   ```

2. **Konfigurasi environment:**
   Salin `.env.example` menjadi `.env` dan sesuaikan kredensial database PostgreSQL:
   ```env
   PORT=5000
   NODE_ENV=development
   DATABASE_URL="postgresql://user:password@host:5432/warungcerdas?sslmode=require"
   JWT_SECRET="ganti_dengan_secret_key"
   AI_SERVICE_URL="http://localhost:8000"
   AI_API_KEY="ganti_dengan_api_key_ai"
   ```

3. **Inisialisasi database & data awal:**
   ```bash
   pnpm exec tsx db/seed.js
   ```

4. **Jalankan server:**
   ```bash
   # Mode pengembangan (watch mode)
   pnpm dev

   # Pengecekan tipe & build produksi
   pnpm typecheck
   pnpm build
   pnpm start
   ```
   Dokumentasi interaktif lokal dapat diakses di `http://localhost:5000/docs`.

## Akun Uji Default

Gunakan kredensial berikut pada `POST /api/v1/auth/login` (atau langsung melalui halaman `/docs`):

- **Username:** `pakdede`
- **Password:** `password123`