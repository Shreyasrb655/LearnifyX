import { env } from '../config/environment.js';
import { ApiError } from '../utils/ApiError.js';

/**
 * Centralized error handler middleware.
 * Catches all errors thrown in routes/controllers/services.
 * Express 5 auto-forwards async errors here.
 */
// eslint-disable-next-line no-unused-vars
export const errorHandler = (err, req, res, next) => {
  // Log error in development
  if (env.NODE_ENV === 'development') {
    console.error('❌ Error:', err);
  }

  // Handle known operational errors
  if (err instanceof ApiError) {
    return res.status(err.statusCode).json({
      success: false,
      message: err.message,
      ...(err.errors.length > 0 && { errors: err.errors }),
    });
  }

  // Handle MySQL duplicate entry
  if (err.code === 'ER_DUP_ENTRY') {
    console.error('ER_DUP_ENTRY details:', err.message);
    return res.status(409).json({
      success: false,
      message: 'A record with this information already exists.',
    });
  }

  // Handle MySQL foreign key constraint
  if (err.code === 'ER_ROW_IS_REFERENCED_2') {
    return res.status(409).json({
      success: false,
      message: 'Cannot delete this record because it is referenced by other records.',
    });
  }

  // Handle MySQL no referenced row
  if (err.code === 'ER_NO_REFERENCED_ROW_2') {
    return res.status(400).json({
      success: false,
      message: 'Referenced record does not exist.',
    });
  }

  // Handle JWT errors
  if (err.name === 'JsonWebTokenError') {
    return res.status(401).json({
      success: false,
      message: 'Invalid token.',
    });
  }

  if (err.name === 'TokenExpiredError') {
    return res.status(401).json({
      success: false,
      message: 'Token has expired.',
    });
  }

  // Generic fallback — never expose stack trace
  return res.status(500).json({
    success: false,
    message: env.NODE_ENV === 'development'
      ? err.message
      : 'Internal server error. Please try again later.',
  });
};
