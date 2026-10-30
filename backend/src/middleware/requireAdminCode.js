import { createHash, timingSafeEqual } from 'crypto';
import { env } from '../config/environment.js';
import { ApiError } from '../utils/ApiError.js';

const digest = (value) => createHash('sha256').update(value).digest();

/**
 * Gate for admin self-signup. Fails closed: with no ADMIN_SIGNUP_CODE configured,
 * every admin sign-up is rejected.
 */
export const requireAdminCode = (req, res, next) => {
  if (req.body?.role !== 'ADMIN') return next();

  const code = req.body.admin_access_code;

  if (typeof code !== 'string' || !code.trim()) {
    throw ApiError.forbidden('Admin access code is required');
  }

  if (!env.ADMIN_SIGNUP_CODE || !timingSafeEqual(digest(code.trim()), digest(env.ADMIN_SIGNUP_CODE))) {
    throw ApiError.forbidden('Invalid admin access code');
  }

  next();
};
