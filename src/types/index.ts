import type {
  ProductCategory,
  ProductUnit,
  MutationType,
} from '../config/constants.js';

export interface JwtUserPayload {
  id: number;
  username: string;
  iat?: number;
  exp?: number;
}

export type ExpStatus = 'safe' | 'near_exp' | 'expired' | 'unrecorded';

export interface ExpInfo {
  days_until_exp: number | null;
  exp_status: ExpStatus;
}

export type BatchStatus = 'active' | 'depleted' | 'disposed';

export interface UserRow {
  id: number;
  name: string;
  username: string;
  password_hash: string;
}

export interface ProductRow {
  id: number;
  name: string;
  category: ProductCategory;
  unit: ProductUnit;
  sell_price: string | number;
  stock: string | number;
  min_stock: string | number;
  is_favorite: boolean;
  nearest_exp_date?: string | null;
}

export interface AppError extends Error {
  statusCode?: number;
  errorCode?: string;
  code?: string;
}