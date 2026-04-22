const { query } = require('../config/db');
const { AppError } = require('../middleware/errorHandler');
const { validateUUID } = require('../middleware/validateRequest');
const pipelineService = require('../services/pipelineService');
const auditService = require('../services/auditService');

/**
 * Verify that the currently logged-in user owns the application.
 * Matches req.user.email against the application's applicant_email.
 */
async function verifyOwnership(applicationId, userEmail) {
  const result = await query(
    `SELECT applicant_email FROM applications WHERE id = $1`,
    [applicationId]
  );
  if (result.rows.length === 0) {
    throw new AppError('Application not found', 404);
  }
  if (result.rows[0].applicant_email !== userEmail) {
    throw new AppError('You can only manage your own applications', 403);
  }
}

/**
 * GET /api/applications/:id/status — Get application status
 */
async function getStatus(req, res) {
  validateUUID(req.params.id, 'application id');

  // Users can only view their own applications
  if (req.user.role === 'user') {
    await verifyOwnership(req.params.id, req.user.email);
  }

  const status = await pipelineService.getApplicationStatus(query, req.params.id);
  res.json(status);
}

/**
 * POST /api/applications/:id/acknowledge — Acknowledge a promotion
 */
async function acknowledge(req, res) {
  validateUUID(req.params.id, 'application id');

  // Users can only acknowledge their own promotions
  await verifyOwnership(req.params.id, req.user.email);

  const result = await pipelineService.acknowledgePromotion(req.params.id);
  res.json({ message: 'Promotion acknowledged successfully', ...result });
}

/**
 * POST /api/applications/:id/withdraw — Applicant withdraws
 */
async function withdraw(req, res) {
  validateUUID(req.params.id, 'application id');

  // Users can only withdraw their own applications
  await verifyOwnership(req.params.id, req.user.email);

  const result = await pipelineService.exitPipeline(req.params.id, 'withdrawn');
  res.json({ message: 'Application withdrawn', ...result });
}

/**
 * POST /api/applications/:id/reject — Company rejects applicant
 */
async function reject(req, res) {
  validateUUID(req.params.id, 'application id');
  const result = await pipelineService.exitPipeline(req.params.id, 'rejected');
  res.json({ message: 'Applicant rejected', ...result });
}

/**
 * POST /api/applications/:id/hire — Company hires applicant
 */
async function hire(req, res) {
  validateUUID(req.params.id, 'application id');
  const result = await pipelineService.exitPipeline(req.params.id, 'hired');
  res.json({ message: 'Applicant hired', ...result });
}

/**
 * GET /api/applications/:id/audit-log — Audit trail for an application
 */
async function getApplicationAuditLog(req, res) {
  validateUUID(req.params.id, 'application id');
  const logs = await auditService.getApplicationAuditLog(query, req.params.id);
  res.json(logs);
}

/**
 * GET /api/applications/lookup?email=...&job_id=... — Lookup by email + job
 */
async function lookupByEmail(req, res) {
  const { email, job_id } = req.query;
  if (!email || !job_id) {
    throw new AppError('Both email and job_id query parameters are required', 400);
  }
  validateUUID(job_id, 'job_id');
  const status = await pipelineService.getApplicationByEmail(query, job_id, email);
  res.json(status);
}
/**
 * GET /api/applications/my — Get all applications for the logged-in user's email
 */
async function getMyApplications(req, res) {
  const email = req.user.email;
  if (!email) {
    throw new AppError('User email not found in token', 400);
  }

  // Single query with a subquery to derive queue_rank for waitlisted apps,
  // eliminating the previous N+1 loop that ran a separate COUNT(*) per row.
  const result = await query(
    `SELECT a.id, a.job_id, a.applicant_name, a.applicant_email,
            a.status, a.waitlist_position, a.decay_count,
            a.promoted_at, a.acknowledge_deadline, a.applied_at, a.updated_at,
            jo.title AS job_title, jo.active_capacity, jo.decay_window_hours,
            c.name AS company_name,
            CASE
              WHEN a.status = 'waitlisted' AND a.waitlist_position IS NOT NULL THEN (
                SELECT COUNT(*) + 1
                FROM applications a2
                WHERE a2.job_id = a.job_id
                  AND a2.status = 'waitlisted'
                  AND a2.waitlist_position < a.waitlist_position
              )
              ELSE NULL
            END AS queue_rank
     FROM applications a
     JOIN job_openings jo ON jo.id = a.job_id
     JOIN companies c ON c.id = jo.company_id
     WHERE a.applicant_email = $1
     ORDER BY a.applied_at DESC`,
    [email]
  );

  res.json(result.rows);
}

module.exports = { getStatus, acknowledge, withdraw, reject, hire, getApplicationAuditLog, lookupByEmail, getMyApplications };
