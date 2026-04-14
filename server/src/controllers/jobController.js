const { query } = require('../config/db');
const { AppError } = require('../middleware/errorHandler');
const { validateRequired, validateUUID, validatePositiveInt } = require('../middleware/validateRequest');
const pipelineService = require('../services/pipelineService');
const auditService = require('../services/auditService');
const { validateEmail } = require('../middleware/validateRequest');

/**
 * POST /api/jobs — Create a new job opening
 */
async function createJob(req, res) {
  validateRequired(req.body, ['company_id', 'title', 'active_capacity']);
  validateUUID(req.body.company_id, 'company_id');
  const capacity = validatePositiveInt(req.body.active_capacity, 'active_capacity');

  // Verify company exists
  const companyCheck = await query('SELECT id FROM companies WHERE id = $1', [req.body.company_id]);
  if (companyCheck.rows.length === 0) {
    throw new AppError('Company not found', 404);
  }

  const decayWindowHours = req.body.decay_window_hours
    ? validatePositiveInt(req.body.decay_window_hours, 'decay_window_hours')
    : 72;

  const maxDecayCount = req.body.max_decay_count
    ? validatePositiveInt(req.body.max_decay_count, 'max_decay_count')
    : 3;

  const result = await query(
    `INSERT INTO job_openings (company_id, title, description, active_capacity, decay_window_hours, max_decay_count)
     VALUES ($1, $2, $3, $4, $5, $6)
     RETURNING *`,
    [req.body.company_id, req.body.title, req.body.description || null, capacity, decayWindowHours, maxDecayCount]
  );

  res.status(201).json(result.rows[0]);
}

/**
 * GET /api/jobs/:id — Get job details with pipeline stats
 */
async function getJob(req, res) {
  validateUUID(req.params.id, 'job id');

  const result = await query(
    `SELECT jo.*,
       c.name AS company_name,
       (SELECT COUNT(*) FROM applications a WHERE a.job_id = jo.id AND a.status IN ('active', 'pending_response')) AS active_count,
       (SELECT COUNT(*) FROM applications a WHERE a.job_id = jo.id AND a.status = 'waitlisted') AS waitlisted_count,
       (SELECT COUNT(*) FROM applications a WHERE a.job_id = jo.id) AS total_applications
     FROM job_openings jo
     JOIN companies c ON c.id = jo.company_id
     WHERE jo.id = $1`,
    [req.params.id]
  );

  if (result.rows.length === 0) {
    throw new AppError('Job opening not found', 404);
  }

  res.json(result.rows[0]);
}

/**
 * GET /api/jobs/:id/pipeline — Get full pipeline (active + waitlist + terminal)
 */
async function getPipeline(req, res) {
  validateUUID(req.params.id, 'job id');
  const pipeline = await pipelineService.getPipeline(query, req.params.id);
  res.json(pipeline);
}

/**
 * PATCH /api/jobs/:id — Update job (capacity, status, etc.)
 */
async function updateJob(req, res) {
  validateUUID(req.params.id, 'job id');

  const fields = [];
  const values = [];
  let idx = 1;

  if (req.body.title) {
    fields.push(`title = $${idx++}`);
    values.push(req.body.title);
  }
  if (req.body.description !== undefined) {
    fields.push(`description = $${idx++}`);
    values.push(req.body.description);
  }
  if (req.body.active_capacity) {
    const cap = validatePositiveInt(req.body.active_capacity, 'active_capacity');
    fields.push(`active_capacity = $${idx++}`);
    values.push(cap);
  }
  if (req.body.status) {
    if (!['open', 'closed', 'paused'].includes(req.body.status)) {
      throw new AppError('Invalid job status. Must be: open, closed, or paused', 400);
    }
    fields.push(`status = $${idx++}`);
    values.push(req.body.status);
  }
  if (req.body.decay_window_hours) {
    fields.push(`decay_window_hours = $${idx++}`);
    values.push(validatePositiveInt(req.body.decay_window_hours, 'decay_window_hours'));
  }

  if (fields.length === 0) {
    throw new AppError('No fields to update', 400);
  }

  fields.push(`updated_at = NOW()`);
  values.push(req.params.id);

  const result = await query(
    `UPDATE job_openings SET ${fields.join(', ')} WHERE id = $${idx} RETURNING *`,
    values
  );

  if (result.rows.length === 0) {
    throw new AppError('Job opening not found', 404);
  }

  res.json(result.rows[0]);
}

/**
 * POST /api/jobs/:id/apply — Submit an application
 * For 'user' role: auto-fills applicant_email from JWT token for reliable account linking.
 * For 'admin' role (Quick Apply): uses the name/email from the request body.
 */
async function applyToJob(req, res) {
  validateUUID(req.params.id, 'job id');
  validateRequired(req.body, ['applicant_name']);

  let applicantEmail = req.body.applicant_email;
  const applicantName = req.body.applicant_name;

  // For candidates, force-use their authenticated email for reliable ownership
  if (req.user.role === 'user') {
    applicantEmail = req.user.email;
  } else {
    // Admin Quick Apply — require email in body
    if (!applicantEmail) {
      throw new AppError('applicant_email is required', 400);
    }
  }

  validateEmail(applicantEmail);

  const application = await pipelineService.applyToJob(
    req.params.id,
    applicantName,
    applicantEmail
  );

  res.status(201).json(application);
}

/**
 * GET /api/jobs/:id/audit-log — Full audit trail for a job
 */
async function getJobAuditLog(req, res) {
  validateUUID(req.params.id, 'job id');
  const logs = await auditService.getJobAuditLog(query, req.params.id);
  res.json(logs);
}

module.exports = { createJob, getJob, getPipeline, updateJob, applyToJob, getJobAuditLog };
