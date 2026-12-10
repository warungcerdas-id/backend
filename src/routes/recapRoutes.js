import { Router } from 'express';
import Joi from 'joi';
import {
  getRecapSummary,
  getRecapMutations,
  exportRecapData,
} from '../controllers/recapController.js';
import { authenticate } from '../middlewares/auth.js';
import { validate } from '../middlewares/validate.js';
import { MUTATION_TYPES } from '../config/constants.js';

const router = Router();

const summaryQuerySchema = Joi.object({
  date_from: Joi.string()
    .pattern(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  date_to: Joi.string()
    .pattern(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  exp_days: Joi.number().integer().min(1).max(365).default(30),
});

const mutationsQuerySchema = Joi.object({
  product_id: Joi.number().integer().positive().optional(),
  type: Joi.string()
    .valid(...MUTATION_TYPES)
    .optional(),
  date_from: Joi.string()
    .pattern(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  date_to: Joi.string()
    .pattern(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
});

const exportQuerySchema = Joi.object({
  dataset: Joi.string()
    .valid('transactions', 'products', 'batches', 'mutations')
    .default('transactions'),
  format: Joi.string().valid('json', 'csv').default('json'),
});

router.use(authenticate);

router.get('/summary', validate(summaryQuerySchema, 'query'), getRecapSummary);
router.get(
  '/mutations',
  validate(mutationsQuerySchema, 'query'),
  getRecapMutations
);
router.get('/export', validate(exportQuerySchema, 'query'), exportRecapData);

export default router;