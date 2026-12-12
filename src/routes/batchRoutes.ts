import { Router } from 'express';
import Joi from 'joi';
import {
  createBatch,
  getBatches,
  disposeBatch,
} from '../controllers/batchController.js';
import { authenticate } from '../middlewares/auth.js';
import { validate } from '../middlewares/validate.js';

const router = Router();

const idParamSchema = Joi.object({
  id: Joi.number().integer().positive().required(),
});

const createBatchSchema = Joi.object({
  product_id: Joi.number().integer().positive().required(),
  quantity: Joi.number().positive().required(),
  buy_price: Joi.number().min(0).default(0),
  expired_date: Joi.string()
    .pattern(/^\d{4}-\d{2}-\d{2}$/)
    .allow(null)
    .default(null)
    .messages({
      'string.pattern.base': 'Format tanggal EXP harus YYYY-MM-DD',
    }),
});

const listBatchQuerySchema = Joi.object({
  exp_status: Joi.string()
    .valid('safe', 'near_exp', 'expired', 'unrecorded')
    .optional(),
  exp_days: Joi.number().integer().min(1).max(365).default(30),
  product_id: Joi.number().integer().positive().optional(),
});

const disposeBatchSchema = Joi.object({
  action: Joi.string().valid('SEPARATE', 'RETURN').required(),
  quantity: Joi.number().positive().required(),
  notes: Joi.string().trim().max(255).allow('', null).optional(),
});

router.use(authenticate);

router.post('/', validate(createBatchSchema), createBatch);
router.get('/', validate(listBatchQuerySchema, 'query'), getBatches);
router.patch(
  '/:id/dispose',
  validate(idParamSchema, 'params'),
  validate(disposeBatchSchema),
  disposeBatch
);

export default router;