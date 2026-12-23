import type { Request, Response, NextFunction } from 'express';
import { query } from '../config/db.js';
import { calculateExpInfo } from '../utils/expHelper.js';
import type { MutationType } from '../config/constants.js';

interface SummaryQuery {
  date_from?: string;
  date_to?: string;
  exp_days?: number;
}

interface MutationsQuery {
  product_id?: number;
  type?: MutationType;
  date_from?: string;
  date_to?: string;
}

interface ExportQuery {
  dataset?: 'transactions' | 'products' | 'batches' | 'mutations';
  format?: 'json' | 'csv';
}

interface TopProductRow {
  product_id: number;
  product_name: string;
  unit: string;
  total_qty_sold: string | number;
  total_revenue: string | number;
}

interface MutationRow {
  id: number;
  product_id: number;
  batch_id: number | null;
  product_name: string;
  unit: string;
  type: MutationType;
  qty_change: string | number;
  stock_after: string | number;
  reference_note: string | null;
  created_at: Date | string;
}

function convertToCsv(rows: Record<string, unknown>[]): string {
  if (!rows || rows.length === 0) return '';
  const headers = Object.keys(rows[0]);
  const escapeCell = (val: unknown): string => {
    if (val === null || val === undefined) return '';
    const str = val instanceof Date ? val.toISOString() : String(val);
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const lines = [headers.join(',')];
  for (const row of rows) {
    lines.push(headers.map((h) => escapeCell(row[h])).join(','));
  }
  return lines.join('\n');
}

export async function getRecapSummary(
  req: Request,
  res: Response,
  next: NextFunction
) {
  try {
    const {
      date_from,
      date_to,
      exp_days = 30,
    } = req.query as unknown as SummaryQuery;

    const txConditions: string[] = [];
    const txParams: unknown[] = [];

    if (date_from) {
      txParams.push(date_from);
      txConditions.push(
        `(t.created_at AT TIME ZONE 'Asia/Jakarta')::date >= $${txParams.length}::date`
      );
    }

    if (date_to) {
      txParams.push(date_to);
      txConditions.push(
        `(t.created_at AT TIME ZONE 'Asia/Jakarta')::date <= $${txParams.length}::date`
      );
    }

    const txWhere =
      txConditions.length > 0 ? `WHERE ${txConditions.join(' AND ')}` : '';

    // 1. Ringkasan transaksi penjualan
    const { rows: salesRows } = await query<{
      total_revenue: string | number;
      total_transactions: number;
    }>(
      `SELECT
         COALESCE(SUM(t.total_amount), 0) AS total_revenue,
         COUNT(t.id)::int AS total_transactions
       FROM transactions t
       ${txWhere}`,
      txParams
    );

    const { rows: itemsSoldRows } = await query<{
      total_items_sold: string | number;
    }>(
      `SELECT COALESCE(SUM(ti.quantity), 0) AS total_items_sold
       FROM transaction_items ti
       JOIN transactions t ON t.id = ti.transaction_id
       ${txWhere}`,
      txParams
    );

    // 2. Peringatan stok menipis & status EXP batch aktif
    const { rows: lowStockRows } = await query<{ count: number }>(
      `SELECT COUNT(*)::int AS count
       FROM products
       WHERE is_active = TRUE AND stock <= min_stock`
    );

    const { rows: activeBatches } = await query<{
      expired_date: string | null;
    }>(
      `SELECT TO_CHAR(b.expired_date, 'YYYY-MM-DD') AS expired_date
       FROM product_batches b
       JOIN products p ON p.id = b.product_id
       WHERE b.status = 'active'
         AND b.remaining_qty > 0
         AND p.is_active = TRUE
         AND b.expired_date IS NOT NULL`
    );

    let nearExpCount = 0;
    let expiredCount = 0;
    for (const batch of activeBatches) {
      const { exp_status } = calculateExpInfo(
        batch.expired_date,
        Number(exp_days)
      );
      if (exp_status === 'near_exp') nearExpCount += 1;
      if (exp_status === 'expired') expiredCount += 1;
    }

    // 3. Top 5 produk terlaris
    const { rows: topProductRows } = await query<TopProductRow>(
      `SELECT
         ti.product_id,
         MAX(ti.product_name) AS product_name,
         MAX(ti.unit) AS unit,
         SUM(ti.quantity) AS total_qty_sold,
         SUM(ti.subtotal) AS total_revenue
       FROM transaction_items ti
       JOIN transactions t ON t.id = ti.transaction_id
       ${txWhere}
       GROUP BY ti.product_id
       ORDER BY total_qty_sold DESC, total_revenue DESC
       LIMIT 5`,
      txParams
    );

    return res.status(200).json({
      success: true,
      message: 'Rekap berhasil dimuat',
      data: {
        sales_summary: {
          total_revenue: Number(salesRows[0].total_revenue),
          total_transactions: salesRows[0].total_transactions,
          total_items_sold: Number(itemsSoldRows[0].total_items_sold),
        },
        alerts: {
          low_stock_count: lowStockRows[0].count,
          near_exp_count: nearExpCount,
          expired_count: expiredCount,
        },
        top_products: topProductRows.map((p) => ({
          product_id: p.product_id,
          product_name: p.product_name,
          unit: p.unit,
          total_qty_sold: Number(p.total_qty_sold),
          total_revenue: Number(p.total_revenue),
        })),
      },
    });
  } catch (err) {
    return next(err);
  }
}

export async function getRecapMutations(
  req: Request,
  res: Response,
  next: NextFunction
) {
  try {
    const { product_id, type, date_from, date_to } =
      req.query as unknown as MutationsQuery;

    const conditions: string[] = [];
    const params: unknown[] = [];

    if (product_id) {
      params.push(product_id);
      conditions.push(`sm.product_id = $${params.length}`);
    }

    if (type) {
      params.push(type);
      conditions.push(`sm.type = $${params.length}`);
    }

    if (date_from) {
      params.push(date_from);
      conditions.push(
        `(sm.created_at AT TIME ZONE 'Asia/Jakarta')::date >= $${params.length}::date`
      );
    }

    if (date_to) {
      params.push(date_to);
      conditions.push(
        `(sm.created_at AT TIME ZONE 'Asia/Jakarta')::date <= $${params.length}::date`
      );
    }

    const whereClause =
      conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    const { rows } = await query<MutationRow>(
      `SELECT
         sm.id,
         sm.product_id,
         sm.batch_id,
         p.name AS product_name,
         p.unit,
         sm.type,
         sm.qty_change,
         sm.stock_after,
         sm.reference_note,
         sm.created_at
       FROM stock_mutations sm
       JOIN products p ON p.id = sm.product_id
       ${whereClause}
       ORDER BY sm.created_at DESC, sm.id DESC`,
      params
    );

    const data = rows.map((row) => ({
      id: row.id,
      product_id: row.product_id,
      batch_id: row.batch_id,
      product_name: row.product_name,
      unit: row.unit,
      type: row.type,
      qty_change: Number(row.qty_change),
      stock_after: Number(row.stock_after),
      reference_note: row.reference_note,
      created_at:
        row.created_at instanceof Date
          ? row.created_at.toISOString()
          : row.created_at,
    }));

    return res.status(200).json({
      success: true,
      message: 'Log mutasi stok berhasil dimuat',
      data,
    });
  } catch (err) {
    return next(err);
  }
}

export async function exportRecapData(
  req: Request,
  res: Response,
  next: NextFunction
) {
  try {
    const { dataset = 'transactions', format = 'json' } =
      req.query as unknown as ExportQuery;

    let sql = '';
    if (dataset === 'transactions') {
      sql = `
        SELECT
          t.id AS transaction_id,
          t.invoice_code,
          t.created_at,
          t.has_stock_correction,
          ti.product_id,
          ti.product_name,
          ti.unit,
          ti.quantity,
          ti.unit_price,
          ti.subtotal
        FROM transactions t
        JOIN transaction_items ti ON ti.transaction_id = t.id
        ORDER BY t.created_at DESC, ti.id ASC
      `;
    } else if (dataset === 'products') {
      sql = `
        SELECT id, name, category, unit, sell_price, stock, min_stock, is_favorite, is_active, created_at
        FROM products
        ORDER BY id ASC
      `;
    } else if (dataset === 'batches') {
      sql = `
        SELECT
          b.id AS batch_id,
          b.product_id,
          p.name AS product_name,
          p.unit,
          b.quantity_in,
          b.remaining_qty,
          b.buy_price,
          TO_CHAR(b.expired_date, 'YYYY-MM-DD') AS expired_date,
          b.status,
          b.created_at
        FROM product_batches b
        JOIN products p ON p.id = b.product_id
        ORDER BY b.id ASC
      `;
    } else {
      sql = `
        SELECT
          sm.id AS mutation_id,
          sm.product_id,
          p.name AS product_name,
          sm.type,
          sm.qty_change,
          sm.stock_after,
          sm.reference_note,
          sm.created_at
        FROM stock_mutations sm
        JOIN products p ON p.id = sm.product_id
        ORDER BY sm.created_at DESC
      `;
    }

    const { rows } = await query<Record<string, unknown>>(sql);

    if (format === 'csv') {
      const csvString = convertToCsv(rows);
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="warungcerdas-${dataset}.csv"`
      );
      return res.status(200).send(csvString);
    }

    return res.status(200).json({
      success: true,
      message: `Data ekspor ${dataset} berhasil dimuat`,
      data: rows,
    });
  } catch (err) {
    return next(err);
  }
}