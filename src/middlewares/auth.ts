import type { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import type { JwtUserPayload } from '../types/index.js';

export function authenticate(req: Request, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({
      success: false,
      error_code: 'UNAUTHORIZED',
      message: 'Token autentikasi tidak ditemukan atau format tidak valid',
    });
  }

  const token = authHeader.split(' ')[1];
  const jwtSecret = process.env.JWT_SECRET;

  if (!jwtSecret) {
    return next(new Error('JWT_SECRET belum dikonfigurasi pada server'));
  }

  try {
    const decoded = jwt.verify(token, jwtSecret) as JwtUserPayload;
    req.user = decoded;
    return next();
  } catch {
    return res.status(401).json({
      success: false,
      error_code: 'INVALID_TOKEN',
      message: 'Sesi telah berakhir atau token tidak valid, silakan login kembali',
    });
  }
}