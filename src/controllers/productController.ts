import type { Request, Response, NextFunction } from 'express';
import { query } from '../config/db.js';
import {
  PRODUCT_CATEGORIES,
  PRODUCT_UNITS,
  type ProductCategory,
  type ProductUnit,
} from '../config/constants.js';
import { calculateExpInfo } from '../utils/expHelper.js';
import type { ProductRow } from '../types/index.js';

interface AiPredictResponse {
  category?: string;
  unit?: string;
  confidence?: number;
  is_confident?: boolean;
}

interface ProductListQuery {
  search?: string;
  category?: ProductCategory;
  is_favorite?: boolean;
  low_stock?: boolean;
}

interface CreateProductBody {
  name: string;
  category: ProductCategory;
  unit: ProductUnit;
  sell_price: number;
  min_stock: number;
  is_favorite: boolean;
  ai_log_id?: number | null;
}

type UpdateProductBody = Partial<Omit<CreateProductBody, 'ai_log_id'>>;

interface ProductBatchDetailRow {
  id: number;
  remaining_qty: string | number;
  buy_price: string | number;
  expired_date: string | null;
  status: string;
}

function formatProductRow(row: ProductRow) {
  const nearestExpDate = row.nearest_exp_date || null;
  const { exp_status } = calculateExpInfo(nearestExpDate, 30);

  return {
    id: row.id,
    name: row.name,
    category: row.category,
    unit: row.unit,
    sell_price: Number(row.sell_price),
    stock: Number(row.stock),
    min_stock: Number(row.min_stock),
    is_favorite: row.is_favorite,
    nearest_exp_date: nearestExpDate,
    nearest_exp_status: exp_status,
  };
}

export async function suggestProductMeta(
  req: Request,
  res: Response,
  next: NextFunction
) {
  try {
    const { name } = req.body as { name: string };
    const aiServiceUrl = process.env.AI_SERVICE_URL;

    let suggestedCategory: ProductCategory | null = null;
    let suggestedUnit: ProductUnit | null = null;
    let confidence = 0;
    let isFallback = true;

    if (aiServiceUrl) {
      try {
        const response = await fetch(`${aiServiceUrl}/predict`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Internal-API-Key': process.env.AI_API_KEY || '',
          },
          body: JSON.stringify({ product_name: name }),
          signal: AbortSignal.timeout(5000),
        });

        if (response.ok) {
          const result = (await response.json()) as AiPredictResponse;
          const validCategory =
            typeof result.category === 'string' &&
            (PRODUCT_CATEGORIES as readonly string[]).includes(result.category);
          const validUnit =
            typeof result.unit === 'string' &&
            (PRODUCT_UNITS as readonly string[]).includes(result.unit);

          if (result.is_confident && validCategory && validUnit) {
            suggestedCategory = result.category as ProductCategory;
            suggestedUnit = result.unit as ProductUnit;
            confidence = Number(result.confidence || 0);
            isFallback = false;
          } else {
            confidence = Number(result.confidence || 0);
          }
        }
      } catch {
        isFallback = true;
      }
    }

    const { rows } = await query<{ id: number }>(
      `INSERT INTO ai_logs (input_name, suggested_category, suggested_unit, confidence, is_fallback)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id`,
      [name, suggestedCategory, suggestedUnit, confidence, isFallback]
    );

    const aiLogId = rows[0].id;

    if (isFallback) {
      return res.status(200).json({
        success: true,
        message:
          'Layanan saran AI sedang bersiap (timeout). Silakan pilih kategori dan satuan secara manual, atau coba lagi dalam 15 menit.',
        data: {
          ai_log_id: aiLogId,
          suggested_category: null,
          suggested_unit: null,
          confidence,
          fallback: true,
        },
      });
    }

    return res.status(200).json({
      success: true,
      message: 'Saran kategori dan satuan ditemukan',
      data: {
        ai_log_id: aiLogId,
        suggested_category: suggestedCategory,
        suggested_unit: suggestedUnit,
        confidence,
        fallback: false,
      },
    });
  } catch (err) {
    return next(err);
  }
}

export async function getProducts(
  req: Request,
  res: Response,
  next: NextFunction
) {
  try {
    const { search, category, is_favorite, low_stock } =
      req.query as unknown as ProductListQuery;

    const conditions = ['p.is_active = TRUE'];
    const params: unknown[] = [];

    if (search) {
      params.push(`%${search}%`);
      conditions.push(`p.name ILIKE $${params.length}`);
    }

    if (category) {
      params.push(category);
      conditions.push(`p.category = $${params.length}`);
    }

    if (typeof is_favorite === 'boolean') {
      params.push(is_favorite);
      conditions.push(`p.is_favorite = $${params.length}`);
    }

    if (low_stock === true) {
      conditions.push('p.stock <= p.min_stock');
    }

    const sql = `
      SELECT
        p.id,
        p.name,
        p.category,
        p.unit,
        p.sell_price,
        p.stock,
        p.min_stock,
        p.is_favorite,
        (
          SELECT TO_CHAR(MIN(b.expired_date), 'YYYY-MM-DD')
          FROM product_batches b
          WHERE b.product_id = p.id
            AND b.status = 'active'
            AND b.remaining_qty > 0
            AND b.expired_date IS NOT NULL
        ) AS nearest_exp_date
      FROM products p
      WHERE ${conditions.join(' AND ')}
      ORDER BY p.is_favorite DESC, p.name ASC
    `;

    const { rows } = await query<ProductRow>(sql, params);

    return res.status(200).json({
      success: true,
      message: 'Daftar produk berhasil dimuat',
      data: rows.map(formatProductRow),
    });
  } catch (err) {
    return next(err);
  }
}

export async function getProductById(
  req: Request,
  res: Response,
  next: NextFunction
) {
  try {
    const { id } = req.params;

    const { rows } = await query<Omit<ProductRow, 'nearest_exp_date'>>(
      `SELECT id, name, category, unit, sell_price, stock, min_stock, is_favorite
       FROM products
       WHERE id = $1 AND is_active = TRUE
       LIMIT 1`,
      [id]
    );

    const product = rows[0];
    if (!product) {
      return res.status(404).json({
        success: false,
        error_code: 'NOT_FOUND',
        message: 'Produk tidak ditemukan',
      });
    }

    const { rows: batchRows } = await query<ProductBatchDetailRow>(
      `SELECT
         id,
         remaining_qty,
         buy_price,
         TO_CHAR(expired_date, 'YYYY-MM-DD') AS expired_date,
         status
       FROM product_batches
       WHERE product_id = $1 AND remaining_qty > 0
       ORDER BY expired_date ASC NULLS LAST, id ASC`,
      [id]
    );

    const batches = batchRows.map((b) => {
      const { exp_status } = calculateExpInfo(b.expired_date, 30);
      return {
        id: b.id,
        remaining_qty: Number(b.remaining_qty),
        buy_price: Number(b.buy_price),
        expired_date: b.expired_date || null,
        exp_status,
        status: b.status,
      };
    });

    return res.status(200).json({
      success: true,
      message: 'Detail produk ditemukan',
      data: {
        id: product.id,
        name: product.name,
        category: product.category,
        unit: product.unit,
        sell_price: Number(product.sell_price),
        stock: Number(product.stock),
        min_stock: Number(product.min_stock),
        is_favorite: product.is_favorite,
        batches,
      },
    });
  } catch (err) {
    return next(err);
  }
}

export async function createProduct(
  req: Request,
  res: Response,
  next: NextFunction
) {
  try {
    const {
      name,
      category,
      unit,
      sell_price,
      min_stock,
      is_favorite,
      ai_log_id,
    } = req.body as CreateProductBody;

    const { rows } = await query<Omit<ProductRow, 'nearest_exp_date'>>(
      `INSERT INTO products (name, category, unit, sell_price, min_stock, is_favorite)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING id, name, category, unit, sell_price, stock, min_stock, is_favorite`,
      [name, category, unit, sell_price, min_stock, is_favorite]
    );

    if (ai_log_id) {
      await query(
        `UPDATE ai_logs
         SET accepted = (suggested_category = $1 AND suggested_unit = $2)
         WHERE id = $3`,
        [category, unit, ai_log_id]
      );
    }

    return res.status(201).json({
      success: true,
      message: 'Produk berhasil ditambahkan',
      data: formatProductRow({ ...rows[0], nearest_exp_date: null }),
    });
  } catch (err) {
    return next(err);
  }
}

export async function updateProduct(
  req: Request,
  res: Response,
  next: NextFunction
) {
  try {
    const { id } = req.params;
    const updates = req.body as UpdateProductBody;

    const fields: string[] = [];
    const values: unknown[] = [];

    for (const [key, value] of Object.entries(updates)) {
      values.push(value);
      fields.push(`${key} = $${values.length}`);
    }

    values.push(id);
    const { rows } = await query<ProductRow>(
      `UPDATE products
       SET ${fields.join(', ')}, updated_at = NOW()
       WHERE id = $${values.length} AND is_active = TRUE
       RETURNING
         id, name, category, unit, sell_price, stock, min_stock, is_favorite,
         (
           SELECT TO_CHAR(MIN(b.expired_date), 'YYYY-MM-DD')
           FROM product_batches b
           WHERE b.product_id = products.id
             AND b.status = 'active'
             AND b.remaining_qty > 0
             AND b.expired_date IS NOT NULL
         ) AS nearest_exp_date`,
      values
    );

    if (!rows[0]) {
      return res.status(404).json({
        success: false,
        error_code: 'NOT_FOUND',
        message: 'Produk tidak ditemukan',
      });
    }

    return res.status(200).json({
      success: true,
      message: 'Detail produk berhasil diperbarui',
      data: formatProductRow(rows[0]),
    });
  } catch (err) {
    return next(err);
  }
}

export async function deleteProduct(
  req: Request,
  res: Response,
  next: NextFunction
) {
  try {
    const { id } = req.params;

    const { rows } = await query<{ id: number }>(
      `UPDATE products
       SET is_active = FALSE, updated_at = NOW()
       WHERE id = $1 AND is_active = TRUE
       RETURNING id`,
      [id]
    );

    if (!rows[0]) {
      return res.status(404).json({
        success: false,
        error_code: 'NOT_FOUND',
        message: 'Produk tidak ditemukan',
      });
    }

    return res.status(200).json({
      success: true,
      message: 'Produk berhasil dihapus dari katalog',
      data: { id: rows[0].id },
    });
  } catch (err) {
    return next(err);
  }
}