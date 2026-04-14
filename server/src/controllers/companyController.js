const { query } = require('../config/db');
const { AppError } = require('../middleware/errorHandler');
const { validateRequired, validateUUID } = require('../middleware/validateRequest');

/**
 * POST /api/companies — Create a new company
 */
async function createCompany(req, res) {
  validateRequired(req.body, ['name']);

  const result = await query(
    `INSERT INTO companies (name) VALUES ($1) RETURNING *`,
    [req.body.name]
  );

  // Link the creating admin to this company so they keep
  // the association after logout/login
  if (req.user && req.user.userId) {
    await query(
      `UPDATE users SET company_id = $1 WHERE id = $2`,
      [result.rows[0].id, req.user.userId]
    );
  }

  res.status(201).json(result.rows[0]);
}

/**
 * GET /api/companies/:id — Get company details
 */
async function getCompany(req, res) {
  validateUUID(req.params.id, 'company id');
  const result = await query(
    `SELECT * FROM companies WHERE id = $1`,
    [req.params.id]
  );

  if (result.rows.length === 0) {
    throw new AppError('Company not found', 404);
  }

  res.json(result.rows[0]);
}

/**
 * GET /api/companies/:id/jobs — Get all jobs for a company
 */
async function getCompanyJobs(req, res) {
  validateUUID(req.params.id, 'company id');
  const result = await query(
    `SELECT jo.*,
       (SELECT COUNT(*) FROM applications a WHERE a.job_id = jo.id AND a.status IN ('active', 'pending_response')) AS active_count,
       (SELECT COUNT(*) FROM applications a WHERE a.job_id = jo.id AND a.status = 'waitlisted') AS waitlisted_count,
       (SELECT COUNT(*) FROM applications a WHERE a.job_id = jo.id) AS total_applications
     FROM job_openings jo
     WHERE jo.company_id = $1
     ORDER BY jo.created_at DESC`,
    [req.params.id]
  );

  res.json(result.rows);
}

module.exports = { createCompany, getCompany, getCompanyJobs };
