import type { Request, Response, NextFunction } from 'express';
import type { AppError } from '../types/index.js';

export function requestTimeout(timeoutMs = 14000) {
  return (_req: Request, res: Response, next: NextFunction) => {
    const timer = setTimeout(() => {
      if (!res.headersSent) {
        res.status(504).json({
          success: false,
          error_code: 'SERVER_TIMEOUT',
          message:
            'Server membutuhkan waktu terlalu lama untuk merespons (cold start). Silakan kembali lagi dalam 15 menit.',
          retry_after_minutes: 15,
        });
      }
    }, timeoutMs);

    res.on('finish', () => clearTimeout(timer));
    res.on('close', () => clearTimeout(timer));
    next();
  };
}

export function notFoundHandler(req: Request, res: Response) {
  res.status(404).json({
    success: false,
    error_code: 'NOT_FOUND',
    message: `Endpoint ${req.method} ${req.originalUrl} tidak ditemukan`,
  });
}

export function errorHandler(
  err: AppError,
  _req: Request,
  res: Response,
  _next: NextFunction
) {
  if (res.headersSent) return;

  const isTimeoutError =
    err.code === 'ETIMEDOUT' ||
    err.code === 'ECONNABORTED' ||
    err.code === '57014' ||
    (typeof err.message === 'string' &&
      err.message.toLowerCase().includes('timeout'));

  if (isTimeoutError) {
    return res.status(504).json({
      success: false,
      error_code: 'SERVER_TIMEOUT',
      message:
        'Server membutuhkan waktu terlalu lama untuk merespons (cold start). Silakan kembali lagi dalam 15 menit.',
      retry_after_minutes: 15,
    });
  }

  console.error('[Server Error]:', err);

  const statusCode = err.statusCode || 500;
  return res.status(statusCode).json({
    success: false,
    error_code: err.errorCode || 'INTERNAL_SERVER_ERROR',
    message:
      statusCode === 500
        ? 'Terjadi kesalahan pada server, silakan coba beberapa saat lagi'
        : err.message,
  });
}