import { pool, query } from '../config/db.js';

async function buildTransactionResponse(dbClient, txRow) {
  const { rows: itemRows } = await dbClient.query(
    `SELECT
       product_id,
       product_name,
       unit,
       quantity,
       unit_price,
       subtotal
     FROM transaction_items
     WHERE transaction_id = $1
     ORDER BY id ASC`,
    [txRow.id]
  );

  return {
    id: txRow.id,
    invoice_code: txRow.invoice_code,
    total_amount: Number(txRow.total_amount),
    has_stock_correction: txRow.has_stock_correction,
    created_at:
      txRow.created_at instanceof Date
        ? txRow.created_at.toISOString()
        : txRow.created_at,
    items: itemRows.map((item) => ({
      product_id: item.product_id,
      product_name: item.product_name,
      unit: item.unit,
      quantity: Number(item.quantity),
      unit_price: Number(item.unit_price),
      subtotal: Number(item.subtotal),
    })),
  };
}

export async function createTransaction(req, res, next) {
  const { idempotency_key, allow_negative_stock, items } = req.body;

  // 1. Cek idempotency_key terlebih dahulu (pencegahan double submit / retry timeout)
  try {
    const { rows: existingTx } = await query(
      `SELECT id, invoice_code, total_amount, has_stock_correction, created_at
       FROM transactions
       WHERE idempotency_key = $1
       LIMIT 1`,
      [idempotency_key]
    );

    if (existingTx[0]) {
      const data = await buildTransactionResponse({ query }, existingTx[0]);
      return res.status(200).json({
        success: true,
        message: 'Transaksi sudah tercatat sebelumnya',
        data,
      });
    }
  } catch (err) {
    return next(err);
  }

  // Gabungkan item jika product_id yang sama dikirim lebih dari sekali dalam satu keranjang
  const mergedMap = new Map();
  for (const item of items) {
    const current = mergedMap.get(item.product_id) || 0;
    mergedMap.set(item.product_id, current + Number(item.quantity));
  }
  const normalizedItems = Array.from(mergedMap.entries())
    .map(([product_id, quantity]) => ({ product_id, quantity }))
    .sort((a, b) => a.product_id - b.product_id);

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const productIds = normalizedItems.map((i) => i.product_id);
    const { rows: productRows } = await client.query(
      `SELECT id, name, unit, sell_price, stock
       FROM products
       WHERE id = ANY($1::int[]) AND is_active = TRUE
       FOR UPDATE`,
      [productIds]
    );

    if (productRows.length !== normalizedItems.length) {
      await client.query('ROLLBACK');
      return res.status(404).json({
        success: false,
        error_code: 'NOT_FOUND',
        message: 'Salah satu produk dalam keranjang tidak ditemukan atau sudah dinonaktifkan',
      });
    }

    const productMap = new Map(productRows.map((p) => [p.id, p]));
    const insufficientItems = [];
    let hasStockCorrection = false;
    let totalAmount = 0;

    for (const item of normalizedItems) {
      const product = productMap.get(item.product_id);
      const recordedStock = Number(product.stock);

      if (item.quantity > recordedStock) {
        hasStockCorrection = true;
        insufficientItems.push({
          product_id: product.id,
          product_name: product.name,
          recorded_stock: recordedStock,
          requested_qty: item.quantity,
        });
      }

      totalAmount += Number(product.sell_price) * item.quantity;
    }

    // 2. Jika stok kurang dan belum dikonfirmasi pemilik, kembalikan 409 Conflict
    if (insufficientItems.length > 0 && !allow_negative_stock) {
      await client.query('ROLLBACK');
      return res.status(409).json({
        success: false,
        error_code: 'INSUFFICIENT_STOCK',
        message: 'Stok tercatat tidak mencukupi untuk beberapa barang',
        data: {
          insufficient_items: insufficientItems,
        },
      });
    }

    // 3. Simpan header transaksi & generate kode invoice harian (WIB)
    const wibDateCompact = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Jakarta',
    })
      .format(new Date())
      .replace(/-/g, '');

    const tempInvoice = `TMP-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
    const { rows: txRows } = await client.query(
      `INSERT INTO transactions (invoice_code, idempotency_key, total_amount, has_stock_correction)
       VALUES ($1, $2, $3, $4)
       RETURNING id, total_amount, has_stock_correction, created_at`,
      [tempInvoice, idempotency_key, totalAmount, hasStockCorrection]
    );

    const tx = txRows[0];
    const invoiceCode = `TRX-${wibDateCompact}-${String(tx.id).padStart(3, '0')}`;
    await client.query(
      'UPDATE transactions SET invoice_code = $1 WHERE id = $2',
      [invoiceCode, tx.id]
    );
    tx.invoice_code = invoiceCode;

    // 4. Simpan detail item, kurangi stok produk & batch aktif (FEFO), catat mutasi
    for (const item of normalizedItems) {
      const product = productMap.get(item.product_id);
      const unitPrice = Number(product.sell_price);
      const subtotal = unitPrice * item.quantity;
      const recordedStock = Number(product.stock);
      const newStock = recordedStock - item.quantity;

      await client.query(
        `INSERT INTO transaction_items
           (transaction_id, product_id, product_name, unit, quantity, unit_price, subtotal)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [
          tx.id,
          product.id,
          product.name,
          product.unit,
          item.quantity,
          unitPrice,
          subtotal,
        ]
      );

      await client.query(
        'UPDATE products SET stock = $1, updated_at = NOW() WHERE id = $2',
        [newStock, product.id]
      );

      // Kurangi remaining_qty dari batch aktif terdekat EXP-nya (jika ada)
      let qtyToDeductFromBatches = item.quantity;
      const { rows: activeBatches } = await client.query(
        `SELECT id, remaining_qty
         FROM product_batches
         WHERE product_id = $1 AND status = 'active' AND remaining_qty > 0
         ORDER BY expired_date ASC NULLS LAST, id ASC
         FOR UPDATE`,
        [product.id]
      );

      for (const batch of activeBatches) {
        if (qtyToDeductFromBatches <= 0) break;
        const batchRem = Number(batch.remaining_qty);
        const deduct = Math.min(batchRem, qtyToDeductFromBatches);
        const nextRem = batchRem - deduct;
        const nextStatus = nextRem === 0 ? 'depleted' : 'active';

        await client.query(
          'UPDATE product_batches SET remaining_qty = $1, status = $2 WHERE id = $3',
          [nextRem, nextStatus, batch.id]
        );
        qtyToDeductFromBatches -= deduct;
      }

      const mutationType = item.quantity > recordedStock ? 'CORRECTION' : 'SALE';
      await client.query(
        `INSERT INTO stock_mutations
           (product_id, type, qty_change, stock_after, reference_note)
         VALUES ($1, $2, $3, $4, $5)`,
        [product.id, mutationType, -item.quantity, newStock, invoiceCode]
      );
    }

    await client.query('COMMIT');

    const data = await buildTransactionResponse({ query }, tx);
    return res.status(201).json({
      success: true,
      message: 'Transaksi berhasil disimpan',
      data,
    });
  } catch (err) {
    await client.query('ROLLBACK');

    // Jika terjadi race condition pada idempotency_key yang sama persis
    if (err.code === '23505') {
      const { rows: existingTx } = await query(
        `SELECT id, invoice_code, total_amount, has_stock_correction, created_at
         FROM transactions
         WHERE idempotency_key = $1
         LIMIT 1`,
        [idempotency_key]
      );
      if (existingTx[0]) {
        const data = await buildTransactionResponse({ query }, existingTx[0]);
        return res.status(200).json({
          success: true,
          message: 'Transaksi sudah tercatat sebelumnya',
          data,
        });
      }
    }

    return next(err);
  } finally {
    client.release();
  }
}

export async function getTransactions(req, res, next) {
  try {
    const { date_from, date_to } = req.query;
    const conditions = [];
    const params = [];

    if (date_from) {
      params.push(date_from);
      conditions.push(
        `(t.created_at AT TIME ZONE 'Asia/Jakarta')::date >= $${params.length}::date`
      );
    }

    if (date_to) {
      params.push(date_to);
      conditions.push(
        `(t.created_at AT TIME ZONE 'Asia/Jakarta')::date <= $${params.length}::date`
      );
    }

    const whereClause =
      conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    const { rows } = await query(
      `SELECT
         t.id,
         t.invoice_code,
         t.total_amount,
         t.has_stock_correction,
         t.created_at,
         COUNT(ti.id)::int AS item_count
       FROM transactions t
       LEFT JOIN transaction_items ti ON ti.transaction_id = t.id
       ${whereClause}
       GROUP BY t.id
       ORDER BY t.created_at DESC, t.id DESC`,
      params
    );

    const data = rows.map((row) => ({
      id: row.id,
      invoice_code: row.invoice_code,
      total_amount: Number(row.total_amount),
      item_count: row.item_count,
      has_stock_correction: row.has_stock_correction,
      created_at:
        row.created_at instanceof Date
          ? row.created_at.toISOString()
          : row.created_at,
    }));

    return res.status(200).json({
      success: true,
      message: 'Riwayat transaksi berhasil dimuat',
      data,
    });
  } catch (err) {
    return next(err);
  }
}

export async function getTransactionById(req, res, next) {
  try {
    const { id } = req.params;

    const { rows } = await query(
      `SELECT id, invoice_code, total_amount, has_stock_correction, created_at
       FROM transactions
       WHERE id = $1
       LIMIT 1`,
      [id]
    );

    if (!rows[0]) {
      return res.status(404).json({
        success: false,
        error_code: 'NOT_FOUND',
        message: 'Transaksi tidak ditemukan',
      });
    }

    const data = await buildTransactionResponse({ query }, rows[0]);
    return res.status(200).json({
      success: true,
      message: 'Detail transaksi ditemukan',
      data,
    });
  } catch (err) {
    return next(err);
  }
}