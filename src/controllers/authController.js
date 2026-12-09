import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { query } from '../config/db.js';

export async function login(req, res, next) {
  try {
    const { username, password } = req.body;

    const { rows } = await query(
      'SELECT id, name, username, password_hash FROM users WHERE username = $1 LIMIT 1',
      [username]
    );

    const user = rows[0];
    if (!user) {
      return res.status(401).json({
        success: false,
        error_code: 'UNAUTHORIZED',
        message: 'Username atau password salah',
      });
    }

    const isPasswordValid = await bcrypt.compare(password, user.password_hash);
    if (!isPasswordValid) {
      return res.status(401).json({
        success: false,
        error_code: 'UNAUTHORIZED',
        message: 'Username atau password salah',
      });
    }

    const token = jwt.sign(
      { id: user.id, username: user.username },
      process.env.JWT_SECRET,
      { expiresIn: '7d' }
    );

    return res.status(200).json({
      success: true,
      message: 'Login berhasil',
      data: {
        token,
        user: {
          id: user.id,
          name: user.name,
          username: user.username,
        },
      },
    });
  } catch (err) {
    return next(err);
  }
}

export async function getMe(req, res, next) {
  try {
    const { rows } = await query(
      'SELECT id, name, username FROM users WHERE id = $1 LIMIT 1',
      [req.user.id]
    );

    const user = rows[0];
    if (!user) {
      return res.status(401).json({
        success: false,
        error_code: 'UNAUTHORIZED',
        message: 'Akun pengguna tidak ditemukan',
      });
    }

    return res.status(200).json({
      success: true,
      message: 'Sesi valid',
      data: user,
    });
  } catch (err) {
    return next(err);
  }
}