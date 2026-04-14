const { Pool } = require('pg');

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
});

// Simple query helper for non-transactional queries
const query = (text, params) => pool.query(text, params);

// Get a client from the pool for transaction support
const getClient = () => pool.connect();

/**
 * Run a callback inside a database transaction.
 * Automatically handles BEGIN, COMMIT, and ROLLBACK.
 * The client is released back to the pool in all cases.
 */
async function withTransaction(callback) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await callback(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

module.exports = { pool, query, getClient, withTransaction };
