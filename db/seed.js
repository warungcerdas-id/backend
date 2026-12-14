import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import bcrypt from 'bcryptjs';
import { pool } from '../src/config/db.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

async function seed() {
  const client = await pool.connect();
  try {
    const schemaSql = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8');
    await client.query('BEGIN');
    await client.query(schemaSql);

    const passwordHash = await bcrypt.hash('password123', 10);
    await client.query(
      `INSERT INTO users (name, username, password_hash)
       VALUES ($1, $2, $3)
       ON CONFLICT (username) DO NOTHING`,
      ['Pak Dede', 'pakdede', passwordHash]
    );

    const { rows: existingProducts } = await client.query(
      'SELECT COUNT(*)::int AS count FROM products'
    );
    if (existingProducts[0].count === 0) {
      const sampleProducts = [
        // Produk awal katalog
        { name: 'Telur Ayam Negeri', category: 'Telur & Produk Segar', unit: 'kg', sell_price: 28000, buy_price: 25000, stock: 12.5, min_stock: 5, is_favorite: true, exp: '2026-12-20' },
        { name: 'Beras Cap Topi Koki 5kg', category: 'Beras & Biji-bijian', unit: 'karung', sell_price: 74000, buy_price: 68000, stock: 8, min_stock: 3, is_favorite: true, exp: '2027-06-15' },
        { name: 'Minyak Goreng Bimoli 1L', category: 'Minyak, Gula & Tepung', unit: 'pcs', sell_price: 18500, buy_price: 16500, stock: 15, min_stock: 5, is_favorite: true, exp: '2027-04-10' },
        { name: 'Kopi Kapal Api Special', category: 'Kopi, Teh & Seduhan', unit: 'renteng', sell_price: 15000, buy_price: 13000, stock: 10, min_stock: 3, is_favorite: true, exp: '2027-03-01' },
        { name: 'Indomie Goreng Original', category: 'Mie & Makanan Instan', unit: 'dus', sell_price: 112000, buy_price: 104000, stock: 4, min_stock: 2, is_favorite: false, exp: '2026-12-05' },

        // 8 SKU terdaftar pada model AI detector
        { name: 'Aqua Botol 600ml', category: 'Minuman Kemasan & Botol', unit: 'botol', sell_price: 4000, buy_price: 3000, stock: 24, min_stock: 10, is_favorite: true, exp: '2027-08-15' },
        { name: 'Bear Brand Susu Steril 189ml', category: 'Minuman Kemasan & Botol', unit: 'kaleng', sell_price: 11000, buy_price: 9500, stock: 12, min_stock: 6, is_favorite: false, exp: '2027-05-20' },
        { name: 'Indomie Mi Goreng 85g', category: 'Mie & Makanan Instan', unit: 'pcs', sell_price: 3500, buy_price: 2900, stock: 40, min_stock: 20, is_favorite: true, exp: '2027-04-15' },
        { name: 'Indomie Rasa Soto Mie 70g', category: 'Mie & Makanan Instan', unit: 'pcs', sell_price: 3500, buy_price: 2900, stock: 30, min_stock: 15, is_favorite: true, exp: '2027-04-10' },
        { name: 'Le Minerale Botol 600ml', category: 'Minuman Kemasan & Botol', unit: 'botol', sell_price: 4000, buy_price: 3000, stock: 24, min_stock: 10, is_favorite: true, exp: '2027-08-20' },
        { name: 'Mie Sedaap Goreng 90g', category: 'Mie & Makanan Instan', unit: 'pcs', sell_price: 3500, buy_price: 2900, stock: 25, min_stock: 15, is_favorite: false, exp: '2027-03-25' },
        { name: 'Teh Pucuk Harum 350ml', category: 'Minuman Kemasan & Botol', unit: 'botol', sell_price: 4000, buy_price: 3100, stock: 24, min_stock: 12, is_favorite: true, exp: '2027-07-01' },
        { name: 'Ultra Milk UHT Cokelat 200ml', category: 'Minuman Kemasan & Botol', unit: 'pcs', sell_price: 6500, buy_price: 5500, stock: 18, min_stock: 10, is_favorite: false, exp: '2027-06-10' },
      ];

      for (const item of sampleProducts) {
        const { rows } = await client.query(
          `INSERT INTO products (name, category, unit, sell_price, stock, min_stock, is_favorite)
           VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
          [item.name, item.category, item.unit, item.sell_price, item.stock, item.min_stock, item.is_favorite]
        );
        const productId = rows[0].id;

        const { rows: batchRows } = await client.query(
          `INSERT INTO product_batches (product_id, quantity_in, remaining_qty, buy_price, expired_date)
           VALUES ($1, $2, $2, $3, $4) RETURNING id`,
          [productId, item.stock, item.buy_price, item.exp]
        );

        await client.query(
          `INSERT INTO stock_mutations (product_id, batch_id, type, qty_change, stock_after, reference_note)
           VALUES ($1, $2, 'IN', $3, $3, 'Stok awal katalog')`,
          [productId, batchRows[0].id, item.stock]
        );
      }
    }

    await client.query('COMMIT');
    console.log('Schema & seed data berhasil dijalankan.');
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('Gagal menjalankan seed:', err);
    process.exitCode = 1;
  } finally {
    client.release();
    await pool.end();
  }
}

seed();