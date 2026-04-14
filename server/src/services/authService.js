/**
 * Auth Service — handles user registration, login, and JWT token management.
 * Uses bcryptjs for password hashing (10 salt rounds) and jsonwebtoken for tokens.
 */

const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { query } = require('../config/db');
const { AppError } = require('../middleware/errorHandler');

const SALT_ROUNDS = 10;
const TOKEN_EXPIRY = '24h';

/**
 * Get the JWT secret from environment, with validation.
 */
function getSecret() {
  const secret = process.env.JWT_SECRET;
  if (!secret) {
    throw new Error('JWT_SECRET environment variable is not set');
  }
  return secret;
}

/**
 * Register a new user.
 * @param {string} email
 * @param {string} password - plaintext, will be hashed
 * @param {string} name
 * @param {string} role - 'admin' or 'user'
 * @param {string|null} companyId - required for admin, null for user
 * @returns {{ token: string, user: object }}
 */
async function register(email, password, name, role = 'user', companyId = null) {
  // Check for existing user
  const existing = await query('SELECT id FROM users WHERE email = $1', [email]);
  if (existing.rows.length > 0) {
    throw new AppError('An account with this email already exists', 409);
  }

  // If admin, validate company exists
  if (role === 'admin' && companyId) {
    const company = await query('SELECT id FROM companies WHERE id = $1', [companyId]);
    if (company.rows.length === 0) {
      throw new AppError('Company not found', 404);
    }
  }

  // Hash password with bcrypt + salt
  const passwordHash = await bcrypt.hash(password, SALT_ROUNDS);

  const result = await query(
    `INSERT INTO users (email, password_hash, name, role, company_id)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING id, email, name, role, company_id, created_at`,
    [email, passwordHash, name, role, companyId]
  );

  const user = result.rows[0];
  const token = generateToken(user);

  return { token, user };
}

/**
 * Login with email and password.
 * @param {string} email
 * @param {string} password - plaintext
 * @returns {{ token: string, user: object }}
 */
async function login(email, password) {
  const result = await query(
    `SELECT id, email, password_hash, name, role, company_id, created_at
     FROM users WHERE email = $1`,
    [email]
  );

  if (result.rows.length === 0) {
    throw new AppError('Invalid email or password', 401);
  }

  const user = result.rows[0];

  // Compare provided password with stored hash
  const isValid = await bcrypt.compare(password, user.password_hash);
  if (!isValid) {
    throw new AppError('Invalid email or password', 401);
  }

  // Remove password_hash from returned user object
  const { password_hash, ...safeUser } = user;
  const token = generateToken(safeUser);

  return { token, user: safeUser };
}

/**
 * Generate a signed JWT token for a user.
 */
function generateToken(user) {
  const payload = {
    userId: user.id,
    email: user.email,
    role: user.role,
    companyId: user.company_id || null,
  };

  return jwt.sign(payload, getSecret(), { expiresIn: TOKEN_EXPIRY });
}

/**
 * Verify and decode a JWT token.
 * @param {string} token
 * @returns {object} decoded payload
 */
function verifyToken(token) {
  try {
    return jwt.verify(token, getSecret());
  } catch (err) {
    if (err.name === 'TokenExpiredError') {
      throw new AppError('Token has expired', 401);
    }
    throw new AppError('Invalid token', 401);
  }
}

/**
 * Get user profile by ID.
 */
async function getUserById(userId) {
  const result = await query(
    `SELECT id, email, name, role, company_id, created_at FROM users WHERE id = $1`,
    [userId]
  );
  if (result.rows.length === 0) {
    throw new AppError('User not found', 404);
  }
  return result.rows[0];
}

module.exports = { register, login, generateToken, verifyToken, getUserById };
