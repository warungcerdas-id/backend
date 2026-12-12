import { Router } from 'express';
import Joi from 'joi';
import {
  suggestProductMeta,
  getProducts,
  getProductById,
  createProduct,
  updateProduct,
  deleteProduct,
} from '../controllers/productController.js';
import { authenticate } from '../middlewares/auth.js';
import { validate } from '../middlewares/validate.js';
import { PRODUCT_CATEGORIES, PRODUCT_UNITS } from '../config/constants.js';

const router = Router();

const idParamSchema = Joi.object({
  id: Joi.number().integer().positive().required(),
});

const suggestMetaSchema = Joi.object({
  name: Joi.string().trim().min(2).max(150).required().messages({
    'string.empty': 'Nama produk wajib diisi',
    'string.min': 'Nama produk minimal 2 karakter',
    'any.required': 'Nama produk wajib diisi',
  }),
});

const listQuerySchema = Joi.object({
  search: Joi.string().trim().allow('').optional(),
  category: Joi.string()
    .valid(...PRODUCT_CATEGORIES)
    .optional(),
  is_favorite: Joi.boolean().optional(),
  low_stock: Joi.boolean().optional(),
});

const createProductSchema = Joi.object({
  name: Joi.string().trim().min(2).max(150).required(),
  category: Joi.string()
    .valid(...PRODUCT_CATEGORIES)
    .required(),
  unit: Joi.string()
    .valid(...PRODUCT_UNITS)
    .required(),
  sell_price: Joi.number().positive().required(),
  min_stock: Joi.number().min(0).default(0),
  is_favorite: Joi.boolean().default(false),
  ai_log_id: Joi.number().integer().positive().allow(null).optional(),
});

const updateProductSchema = Joi.object({
  name: Joi.string().trim().min(2).max(150),
  category: Joi.string().valid(...PRODUCT_CATEGORIES),
  unit: Joi.string().valid(...PRODUCT_UNITS),
  sell_price: Joi.number().positive(),
  min_stock: Joi.number().min(0),
  is_favorite: Joi.boolean(),
}).min(1);

router.use(authenticate);

router.post('/suggest-meta', validate(suggestMetaSchema), suggestProductMeta);
router.get('/', validate(listQuerySchema, 'query'), getProducts);
router.post('/', validate(createProductSchema), createProduct);
router.get('/:id', validate(idParamSchema, 'params'), getProductById);
router.patch(
  '/:id',
  validate(idParamSchema, 'params'),
  validate(updateProductSchema),
  updateProduct
);
router.delete('/:id', validate(idParamSchema, 'params'), deleteProduct);

export default router;