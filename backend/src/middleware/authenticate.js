import jwt from 'jsonwebtoken';
import { env } from '../config/environment.js';
import { ApiError } from '../utils/ApiError.js';
import { deviceSessionService, requestContext } from '../services/deviceSessionService.js';

/** Verifies a JWT string: signature, expiry, then the device session (revocation / token version). */
export async function verifyAccessToken(token, ctx = {}) {
  let decoded;
  try {
    decoded = jwt.verify(token, env.JWT_SECRET);
  } catch (error) {
    if (error.name === 'TokenExpiredError') {
      throw ApiError.unauthorized('Token has expired. Please log in again.');
    }
    throw ApiError.unauthorized('Invalid token.');
  }
  const problem = await deviceSessionService.check(decoded, ctx);
  if (problem) {
    throw ApiError.unauthorized('This device was signed out. Please log in again.');
  }
  return {
    id: decoded.id,
    email: decoded.email,
    role: decoded.role,
    sid: decoded.sid || null,
  };
}

/**
 * JWT authentication middleware.
 * Expects: Authorization: Bearer <token>
 */
export const authenticate = async (req, res, next) => {
  // Already verified earlier in this request (the evaluation gate authenticates before the route does).
  if (req.user) return next();
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    throw ApiError.unauthorized('Access denied. No token provided.');
  }

  req.user = await verifyAccessToken(authHeader.split(' ')[1], requestContext(req));
  next();
};
