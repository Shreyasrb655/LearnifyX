import { ApiError } from '../utils/ApiError.js';

/**
 * Role-based authorization middleware.
 * Must be used AFTER authenticate middleware.
 * @param  {...string} roles - Allowed roles (e.g., 'ADMIN', 'STUDENT')
 */
export const authorize = (...roles) => {
  return (req, res, next) => {
    if (!req.user) {
      throw ApiError.unauthorized('Authentication required.');
    }

    if (!roles.includes(req.user.role)) {
      throw ApiError.forbidden('You do not have permission to access this resource.');
    }

    next();
  };
};
