import { Router } from 'express';
import authRoutes from './authRoutes.js';
import productRoutes from './productRoutes.js';
import batchRoutes from './batchRoutes.js';
import transactionRoutes from './transactionRoutes.js';
import recapRoutes from './recapRoutes.js';

const router = Router();

router.get('/health', (_req, res) => {
  res.status(200).json({
    success: true,
    message: 'Server aktif',
    data: {
      status: 'ok',
      timestamp: new Date().toISOString(),
    },
  });
});

router.use('/auth', authRoutes);
router.use('/products', productRoutes);
router.use('/batches', batchRoutes);
router.use('/transactions', transactionRoutes);
router.use('/recap', recapRoutes);

export default router;