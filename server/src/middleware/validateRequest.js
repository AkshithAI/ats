const { AppError } = require('./errorHandler');

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Validate that all required fields are present and non-empty in the request body.
 */
function validateRequired(body, fields) {
  for (const field of fields) {
    if (body[field] === undefined || body[field] === null || body[field] === '') {
      throw new AppError(`Missing required field: ${field}`, 400);
    }
  }
}

/**
 * Validate that a string is a valid UUID v4.
 */
function validateUUID(value, fieldName = 'id') {
  if (!value || !UUID_REGEX.test(value)) {
    throw new AppError(`Invalid UUID for ${fieldName}: ${value}`, 400);
  }
}

/**
 * Validate that a string is a valid email address.
 */
function validateEmail(value) {
  if (!value || !EMAIL_REGEX.test(value)) {
    throw new AppError(`Invalid email address: ${value}`, 400);
  }
}

/**
 * Validate that a value is a positive integer.
 */
function validatePositiveInt(value, fieldName) {
  const num = Number(value);
  if (!Number.isInteger(num) || num <= 0) {
    throw new AppError(`${fieldName} must be a positive integer`, 400);
  }
  return num;
}

module.exports = { validateRequired, validateUUID, validateEmail, validatePositiveInt };
