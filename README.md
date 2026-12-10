# WarungCerdas - Backend REST API

Layanan backend REST API untuk aplikasi kasir dan manajemen stok **WarungCerdas** (Asah 2026 Capstone Project).

## Tech Stack

- **Runtime & Framework:** Node.js, Express.js
- **Database:** PostgreSQL (`pg`)
- **Validasi & Autentikasi:** Joi, JSON Web Token (`jsonwebtoken`), `bcryptjs`

## Dokumentasi Kontrak API

Spesifikasi lengkap seluruh *endpoint*, skema *request/response*, kode error, daftar enum (14 kategori dan 13 satuan), serta aturan penanganan *timeout / cold start* tersedia pada berkas [`docs/api-contract.md`](docs/api-contract.md).

## Struktur Direktori

```text
backend/
├── db/
│   ├── schema.sql          # Skema tabel PostgreSQL dan index
│   └── seed.js             # Migrasi skema & data awal (akun + produk contoh)
├── docs/
│   └── api-contract.md     # Kontrak API v1.0
├── src/
│   ├── config/
│   │   ├── constants.js    # Enum kategori, satuan, dan tipe mutasi stok
│   │   └── db.js           # Konfigurasi PostgreSQL connection pool
│   ├── controllers/        # Logika bisnis (auth, products, batches, transactions, recap)
│   ├── middlewares/        # Autentikasi JWT, validasi Joi, dan timeout/error handler
│   ├── routes/             # Definisi rute API /api/v1
│   ├── utils/              # Helper perhitungan status kedaluwarsa (EXP)
│   └── index.js            # Entry point server Express
├── .env.example
├── .gitignore
├── package.json
└── README.md
```

## Konfigurasi Environment

Buat berkas `.env` di direktori utama dengan variabel berikut:

```env
PORT=5000
NODE_ENV=development
DATABASE_URL="postgresql://user:password@host:5432/warungcerdas"
JWT_SECRET="ganti_dengan_secret_key"
AI_SERVICE_URL="http://localhost:8000"
AI_API_KEY="ganti_dengan_api_key_ai"
```

## Menjalankan Secara Lokal

1. Instal seluruh dependensi:
   ```bash
   pnpm install
   ```

2. Buat tabel database dan isi data awal (*seed*):
   ```bash
   node db/seed.js
   ```

3. Jalankan server dalam mode pengembangan:
   ```bash
   pnpm dev
   ```

4. Untuk menjalankan dalam mode produksi:
   ```bash
   pnpm start
   ```

## Akun Uji Default

Setelah menjalankan `node db/seed.js`, gunakan kredensial berikut pada `POST /api/v1/auth/login`:

- **Username:** `pakdede`
- **Password:** `password123`