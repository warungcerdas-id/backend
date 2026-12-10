import { Router } from 'express';
import Joi from 'joi';
import {
  createTransaction,
  getTransactions,
  getTransactionById,
} from '../controllers/transactionController.js';
import { authenticate } from '../middlewares/auth.js';
import { validate } from '../middlewares/validate.js';

const router = Router();

const idParamSchema = Joi.object({
  id: Joi.number().integer().positive().required(),
});

const createTransactionSchema = Joi.object({
  idempotency_key: Joi.string().trim().min(8).max(100).required().messages({
    'string.empty': 'idempotency_key wajib diisi',
    'any.required': 'idempotency_key wajib diisi',
  }),
  allow_negative_stock: Joi.boolean().default(false),
  items: Joi.array()
    .items(
      Joi.object({
        product_id: Joi.number().integer().positive().required(),
        quantity: Joi.number().positive().required(),
      })
    )
    .min(1)
    .required()
    .messages({
      'array.min': 'Minimal harus ada 1 barang dalam transaksi',
      'any.required': 'Daftar barang wajib diisi',
    }),
});

const listTransactionQuerySchema = Joi.object({
  date_from: Joi.string()
    .pattern(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  date_to: Joi.string()
    .pattern(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
});

router.use(authenticate);

router.post('/', validate(createTransactionSchema), createTransaction);
router.get('/', validate(listTransactionQuerySchema, 'query'), getTransactions);
router.get('/:id', validate(idParamSchema, 'params'), getTransactionById);

export default router;