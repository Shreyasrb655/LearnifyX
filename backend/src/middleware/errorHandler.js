import { env } from '../config/environment.js';
import { ApiError } from '../utils/ApiError.js';

/**
 * Centralized error handler middleware.
 * Catches all errors thrown in routes/controllers/services.
 * Express 5 auto-forwards async errors here.
 */
// Phase 14: one line per 5xx outside development (Render logs): route, message, SQL error code
// and the failing SQL template. Never parameter values, query strings, bodies, headers or tokens.
function logServerError(err, req, status) {
  const entry = {
    level: 'error',
    status,
    route: `${req.method} ${(req.originalUrl || req.url || '').split('?')[0]}`, // path only, no query string
    ...(req.route?.path ? { handler: req.route.path } : {}),
    message: err?.message,
  };
  if (err?.code) entry.code = err.code;
  if (err?.errno) entry.errno = err.errno;
  if (err?.sqlState) entry.sqlState = err.sqlState;
  if (err?.sqlMessage && err.sqlMessage !== err.message) entry.sqlMessage = err.sqlMessage;
  if (err?.sqlTemplate) entry.sql = String(err.sqlTemplate).replace(/\s+/g, ' ').trim().slice(0, 4000);
  // First stack frame inside our own code, as "src/...:line:col"
  // (for SQL errors the query's call site, recorded in config/database.js, comes first)
  const frame = `${err?.callSite || ''}\n${err?.stack || ''}`.split('\n').find((l) => /[\\/]src[\\/]/.test(l) && !l.includes('node_modules') && !/config[\\/]database\.js/.test(l));
  if (frame) entry.at = frame.trim().replace(/^at /, '').replace(/^.*?[\\/](src[\\/])/, '$1').replace(/\)$/, '');
  console.error(`[5xx] ${JSON.stringify(entry)}`);
}

// eslint-disable-next-line no-unused-vars

export const errorHandler = (err, req, res, next) => {
  // Log error in development
  if (env.NODE_ENV === 'development') {
    console.error('❌ Error:', err);
  }

  const status = err instanceof ApiError ? err.statusCode : 500;
  if (status >= 500 && env.NODE_ENV !== 'development') logServerError(err, req, status);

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
