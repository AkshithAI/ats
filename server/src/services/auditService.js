/**
 * Audit Service — immutable event logging for the pipeline.
 * Every state transition produces an audit log entry.
 * Always called within an existing transaction (client is passed in).
 */

/**
 * Log a pipeline event.
 * @param {import('pg').PoolClient} client - DB client (inside a transaction)
 * @param {Object} params
 * @param {string} params.applicationId
 * @param {string} params.jobId
 * @param {string} params.eventType
 * @param {string|null} params.oldStatus
 * @param {string|null} params.newStatus
 * @param {number|null} params.oldPosition
 * @param {number|null} params.newPosition
 * @param {Object} params.metadata - Arbitrary JSON metadata
 */
async function logEvent(client, {
  applicationId,
  jobId,
  eventType,
  oldStatus = null,
  newStatus = null,
  oldPosition = null,
  newPosition = null,
  metadata = {},
}) {
  const result = await client.query(
    `INSERT INTO audit_logs
       (application_id, job_id, event_type, old_status, new_status, old_position, new_position, metadata)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
     RETURNING *`,
    [applicationId, jobId, eventType, oldStatus, newStatus, oldPosition, newPosition, JSON.stringify(metadata)]
  );
  return result.rows[0];
}

/**
 * Get audit trail for a specific application, ordered chronologically.
 */
async function getApplicationAuditLog(queryFn, applicationId) {
  const result = await queryFn(
    `SELECT id, application_id, job_id, event_type, old_status, new_status,
            old_position, new_position, metadata, created_at
     FROM audit_logs
     WHERE application_id = $1
     ORDER BY created_at ASC`,
    [applicationId]
  );
  return result.rows;
}

/**
 * Get audit trail for a specific job, ordered chronologically (most recent first).
 */
async function getJobAuditLog(queryFn, jobId, limit = 100) {
  const result = await queryFn(
    `SELECT al.id, al.application_id, al.job_id, al.event_type,
            al.old_status, al.new_status, al.old_position, al.new_position,
            al.metadata, al.created_at, a.applicant_name, a.applicant_email
     FROM audit_logs al
     JOIN applications a ON a.id = al.application_id
     WHERE al.job_id = $1
     ORDER BY al.created_at DESC
     LIMIT $2`,
    [jobId, limit]
  );
  return result.rows;
}

module.exports = { logEvent, getApplicationAuditLog, getJobAuditLog };
