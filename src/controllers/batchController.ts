import type { Request, Response, NextFunction } from 'express';
import { pool, query } from '../config/db.js';
import { calculateExpInfo } from '../utils/expHelper.js';
import type { BatchStatus, ExpStatus } from '../types/index.js';

interface CreateBatchBody {
  product_id: number;
  quantity: number;
  buy_price: number;
  expired_date: string | null;
}

interface CreatedBatchRow {
  id: number;
  product_id: number;
  quantity_in: string | number;
  remaining_qty: string | number;
  buy_price: string | number;
  expired_date: string | null;
  status: BatchStatus;
}

interface BatchListQuery {
  exp_status?: ExpStatus;
  exp_days?: number;
  product_id?: number;
}

interface BatchListRow {
  id: number;
  product_id: number;
  product_name: string;
  unit: string;
  remaining_qty: string | number;
  expired_date: string | null;
  status: BatchStatus;
}

interface DisposeBatchBody {
  action: 'SEPARATE' | 'RETURN';
  quantity: number;
  notes?: string | null;
}

interface LockedBatchRow {
  id: number;
  product_id: number;
  remaining_qty: string | number;
  status: BatchStatus;
  product_stock: string | number;
}

export async function createBatch(
  req: Request,
  res: Response,
  next: NextFunction
) {
  const client = await pool.connect();
  try {
    const { product_id, quantity, buy_price, expired_date } =
      req.body as CreateBatchBody;

    await client.query('BEGIN');

    const { rows: productRows } = await client.query<{
      id: number;
      stock: string | number;
    }>(
      'SELECT id, stock FROM products WHERE id = $1 AND is_active = TRUE FOR UPDATE',
      [product_id]
    );

    const product = productRows[0];
    if (!product) {
      await client.query('ROLLBACK');
      return res.status(404).json({
        success: false,
        error_code: 'NOT_FOUND',
        message: 'Produk tidak ditemukan',
      });
    }

    const { rows: batchRows } = await client.query<CreatedBatchRow>(
      `INSERT INTO product_batches (product_id, quantity_in, remaining_qty, buy_price, expired_date)
       VALUES ($1, $2, $2, $3, $4)
       RETURNING
         id,
         product_id,
         quantity_in,
         remaining_qty,
         buy_price,
         TO_CHAR(expired_date, 'YYYY-MM-DD') AS expired_date,
         status`,
      [product_id, quantity, buy_price, expired_date]
    );

    const newStock = Number(product.stock) + Number(quantity);
    await client.query(
      'UPDATE products SET stock = $1, updated_at = NOW() WHERE id = $2',
      [newStock, product_id]
    );

    const batch = batchRows[0];
    await client.query(
      `INSERT INTO stock_mutations (product_id, batch_id, type, qty_change, stock_after, reference_note)
       VALUES ($1, $2, 'IN', $3, $4, $5)`,
      [
        product_id,
        batch.id,
        quantity,
        newStock,
        expired_date ? `Barang masuk (EXP: ${expired_date})` : 'Barang masuk',
      ]
    );

    await client.query('COMMIT');

    const { exp_status } = calculateExpInfo(batch.expired_date, 30);

    return res.status(201).json({
      success: true,
      message: 'Barang masuk berhasil dicatat',
      data: {
        id: batch.id,
        product_id: batch.product_id,
        quantity_in: Number(batch.quantity_in),
        remaining_qty: Number(batch.remaining_qty),
        buy_price: Number(batch.buy_price),
        expired_date: batch.expired_date || null,
        exp_status,
        status: batch.status,
      },
    });
  } catch (err) {
    await client.query('ROLLBACK');
    return next(err);
  } finally {
    client.release();
  }
}

export async function getBatches(
  req: Request,
  res: Response,
  next: NextFunction
) {
  try {
    const {
      exp_status,
      exp_days = 30,
      product_id,
    } = req.query as unknown as BatchListQuery;

    const conditions = [
      "b.status = 'active'",
      'b.remaining_qty > 0',
      'p.is_active = TRUE',
    ];
    const params: unknown[] = [];

    if (product_id) {
      params.push(product_id);
      conditions.push(`b.product_id = $${params.length}`);
    }

    const { rows } = await query<BatchListRow>(
      `SELECT
         b.id,
         b.product_id,
         p.name AS product_name,
         p.unit,
         b.remaining_qty,
         TO_CHAR(b.expired_date, 'YYYY-MM-DD') AS expired_date,
         b.status
       FROM product_batches b
       JOIN products p ON p.id = b.product_id
       WHERE ${conditions.join(' AND ')}
       ORDER BY b.expired_date ASC NULLS LAST, b.id ASC`,
      params
    );

    let formatted = rows.map((row) => {
      const { days_until_exp, exp_status: computedStatus } = calculateExpInfo(
        row.expired_date,
        Number(exp_days)
      );

      return {
        id: row.id,
        product_id: row.product_id,
        product_name: row.product_name,
        unit: row.unit,
        remaining_qty: Number(row.remaining_qty),
        expired_date: row.expired_date || null,
        days_until_exp,
        exp_status: computedStatus,
        status: row.status,
      };
    });

    if (exp_status) {
      formatted = formatted.filter((item) => item.exp_status === exp_status);
    }

    return res.status(200).json({
      success: true,
      message: 'Daftar batch berhasil dimuat',
      data: formatted,
    });
  } catch (err) {
    return next(err);
  }
}

export async function disposeBatch(
  req: Request,
  res: Response,
  next: NextFunction
) {
  const client = await pool.connect();
  try {
    const { id } = req.params;
    const { action, quantity, notes } = req.body as DisposeBatchBody;

    await client.query('BEGIN');

    const { rows } = await client.query<LockedBatchRow>(
      `SELECT
         b.id,
         b.product_id,
         b.remaining_qty,
         b.status,
         p.stock AS product_stock
       FROM product_batches b
       JOIN products p ON p.id = b.product_id
       WHERE b.id = $1 AND p.is_active = TRUE
       FOR UPDATE`,
      [id]
    );

    const batch = rows[0];
    if (!batch) {
      await client.query('ROLLBACK');
      return res.status(404).json({
        success: false,
        error_code: 'NOT_FOUND',
        message: 'Batch produk tidak ditemukan',
      });
    }

    const currentRemaining = Number(batch.remaining_qty);
    if (batch.status !== 'active' || quantity > currentRemaining) {
      await client.query('ROLLBACK');
      return res.status(400).json({
        success: false,
        error_code: 'INVALID_QUANTITY',
        message: `Jumlah melebihi sisa stok pada batch ini (sisa: ${currentRemaining})`,
      });
    }

    const newRemaining = currentRemaining - Number(quantity);
    const newBatchStatus: BatchStatus =
      newRemaining === 0 ? 'disposed' : 'active';

    await client.query(
      'UPDATE product_batches SET remaining_qty = $1, status = $2 WHERE id = $3',
      [newRemaining, newBatchStatus, id]
    );

    const newProductStock = Number(batch.product_stock) - Number(quantity);
    await client.query(
      'UPDATE products SET stock = $1, updated_at = NOW() WHERE id = $2',
      [newProductStock, batch.product_id]
    );

    const defaultNote =
      action === 'RETURN'
        ? 'Diretur ke sales'
        : 'Dipisahkan dari rak (EXP)';

    await client.query(
      `INSERT INTO stock_mutations (product_id, batch_id, type, qty_change, stock_after, reference_note)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [
        batch.product_id,
        batch.id,
        action,
        -Number(quantity),
        newProductStock,
        notes || defaultNote,
      ]
    );

    await client.query('COMMIT');

    return res.status(200).json({
      success: true,
      message: 'Tindakan pisah/retur berhasil dicatat',
      data: {
        batch_id: batch.id,
        remaining_qty: newRemaining,
        status: newBatchStatus,
        product_stock_after: newProductStock,
      },
    });
  } catch (err) {
    await client.query('ROLLBACK');
    return next(err);
  } finally {
    client.release();
  }
}