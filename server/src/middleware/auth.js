/**
 * Authentication & Authorization middleware.
 *
 * authenticate — Extracts and verifies the JWT Bearer token from the Authorization header.
 *                Attaches req.user = { userId, email, role, companyId }.
 *
 * authorize(...roles) — Checks that req.user.role is in the allowed roles list.
 *                       Returns 403 Forbidden if not.
 */

const authService = require('../services/authService');
const { AppError } = require('./errorHandler');

/**
 * Authenticate the request by verifying the JWT token.
 * Attaches the decoded user payload to req.user.
 */
function authenticate(req, res, next) {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    throw new AppError('Authentication required. Please provide a valid Bearer token.', 401);
  }

  const token = authHeader.split(' ')[1];
  if (!token) {
    throw new AppError('Authentication required. Token is missing.', 401);
  }

  // verifyToken throws AppError on invalid/expired tokens
  const decoded = authService.verifyToken(token);
  req.user = decoded;

  next();
}

/**
 * Authorization middleware factory.
 * Returns middleware that checks if the authenticated user has one of the allowed roles.
 *
 * Usage: authorize('admin')  or  authorize('admin', 'user')
 */
function authorize(...roles) {
  return (req, res, next) => {
    if (!req.user) {
      throw new AppError('Authentication required', 401);
    }

    if (!roles.includes(req.user.role)) {
      throw new AppError(
        `Access denied. Required role: ${roles.join(' or ')}. Your role: ${req.user.role}`,
        403
      );
    }

    next();
  };
}

module.exports = { authenticate, authorize };
