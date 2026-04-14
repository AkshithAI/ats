/**
 * Auth Controller — handles registration, login, and profile retrieval.
 */

const authService = require('../services/authService');
const { AppError } = require('../middleware/errorHandler');
const { validateRequired, validateEmail } = require('../middleware/validateRequest');

/**
 * POST /api/auth/register — Register a new user
 */
async function register(req, res) {
  validateRequired(req.body, ['email', 'password', 'name']);
  validateEmail(req.body.email);

  const { email, password, name, role, company_id } = req.body;

  // Validate role if provided
  if (role && !['admin', 'user'].includes(role)) {
    throw new AppError('Invalid role. Must be "admin" or "user"', 400);
  }

  // Validate password length
  if (password.length < 6) {
    throw new AppError('Password must be at least 6 characters long', 400);
  }

  const result = await authService.register(
    email,
    password,
    name,
    role || 'user',
    company_id || null
  );

  res.status(201).json({
    message: 'Registration successful',
    token: result.token,
    user: result.user,
  });
}

/**
 * POST /api/auth/login — Login with email and password
 */
async function login(req, res) {
  validateRequired(req.body, ['email', 'password']);

  const { email, password } = req.body;
  const result = await authService.login(email, password);

  res.json({
    message: 'Login successful',
    token: result.token,
    user: result.user,
  });
}

/**
 * GET /api/auth/me — Get current user profile
 */
async function getProfile(req, res) {
  const user = await authService.getUserById(req.user.userId);
  res.json(user);
}

module.exports = { register, login, getProfile };
