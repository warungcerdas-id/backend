CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  username VARCHAR(50) UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS ai_logs (
  id SERIAL PRIMARY KEY,
  input_name VARCHAR(255) NOT NULL,
  suggested_category VARCHAR(100),
  suggested_unit VARCHAR(50),
  confidence NUMERIC(5, 4) DEFAULT 0,
  is_fallback BOOLEAN NOT NULL DEFAULT TRUE,
  accepted BOOLEAN,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS products (
  id SERIAL PRIMARY KEY,
  name VARCHAR(150) NOT NULL,
  category VARCHAR(100) NOT NULL,
  unit VARCHAR(30) NOT NULL,
  sell_price NUMERIC(14, 2) NOT NULL CHECK (sell_price > 0),
  stock NUMERIC(12, 2) NOT NULL DEFAULT 0,
  min_stock NUMERIC(12, 2) NOT NULL DEFAULT 0,
  is_favorite BOOLEAN NOT NULL DEFAULT FALSE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS product_batches (
  id SERIAL PRIMARY KEY,
  product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  quantity_in NUMERIC(12, 2) NOT NULL CHECK (quantity_in > 0),
  remaining_qty NUMERIC(12, 2) NOT NULL CHECK (remaining_qty >= 0),
  buy_price NUMERIC(14, 2) NOT NULL DEFAULT 0,
  expired_date DATE,
  status VARCHAR(20) NOT NULL DEFAULT 'active', -- active | depleted | disposed
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS transactions (
  id SERIAL PRIMARY KEY,
  invoice_code VARCHAR(50) UNIQUE NOT NULL,
  idempotency_key VARCHAR(100) UNIQUE NOT NULL,
  total_amount NUMERIC(14, 2) NOT NULL DEFAULT 0,
  has_stock_correction BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS transaction_items (
  id SERIAL PRIMARY KEY,
  transaction_id INTEGER NOT NULL REFERENCES transactions(id) ON DELETE CASCADE,
  product_id INTEGER NOT NULL REFERENCES products(id),
  product_name VARCHAR(150) NOT NULL,
  unit VARCHAR(30) NOT NULL,
  quantity NUMERIC(12, 2) NOT NULL CHECK (quantity > 0),
  unit_price NUMERIC(14, 2) NOT NULL,
  subtotal NUMERIC(14, 2) NOT NULL
);

CREATE TABLE IF NOT EXISTS stock_mutations (
  id SERIAL PRIMARY KEY,
  product_id INTEGER NOT NULL REFERENCES products(id),
  batch_id INTEGER REFERENCES product_batches(id),
  type VARCHAR(20) NOT NULL, -- IN | SALE | CORRECTION | SEPARATE | RETURN
  qty_change NUMERIC(12, 2) NOT NULL,
  stock_after NUMERIC(12, 2) NOT NULL,
  reference_note VARCHAR(255),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_products_active ON products(is_active);
CREATE INDEX IF NOT EXISTS idx_products_favorite ON products(is_favorite) WHERE is_active = TRUE;
CREATE INDEX IF NOT EXISTS idx_batches_product ON product_batches(product_id);
CREATE INDEX IF NOT EXISTS idx_batches_exp ON product_batches(expired_date);
CREATE INDEX IF NOT EXISTS idx_transactions_created ON transactions(created_at);
CREATE INDEX IF NOT EXISTS idx_mutations_product ON stock_mutations(product_id);
CREATE INDEX IF NOT EXISTS idx_tx_items_tx_id ON transaction_items(transaction_id);
CREATE INDEX IF NOT EXISTS idx_tx_items_product_id ON transaction_items(product_id);
CREATE INDEX IF NOT EXISTS idx_mutations_created ON stock_mutations(created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_batches_fefo
  ON product_batches(product_id, expired_date ASC NULLS LAST, id ASC)
  WHERE status = 'active' AND remaining_qty > 0;