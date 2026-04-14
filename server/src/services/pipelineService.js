/**
 * Pipeline Service — the critical core module.
 * All pipeline business logic (apply, promote, decay, exit) lives here.
 * Handles concurrency via SELECT FOR UPDATE row-level locking.
 */

const { withTransaction } = require('../config/db');
const { STATUS, EVENT_TYPE } = require('../utils/constants');
const auditService = require('./auditService');
const { AppError } = require('../middleware/errorHandler');

// ─── Apply to Job ────────────────────────────────────────────────────────────
/**
 * Submit an application to a job opening.
 * Uses SELECT FOR UPDATE on job_openings to serialize concurrent "last slot" races.
 *
 * If active count < capacity → status = 'active'
 * Else → status = 'waitlisted' with position = MAX(waitlist_position) + 1
 */
async function applyToJob(jobId, applicantName, applicantEmail) {
  return withTransaction(async (client) => {
    // 1. Lock the job row to serialize capacity checks
    const jobResult = await client.query(
      `SELECT id, active_capacity, status FROM job_openings WHERE id = $1 FOR UPDATE`,
      [jobId]
    );

    if (jobResult.rows.length === 0) {
      throw new AppError('Job opening not found', 404);
    }

    const job = jobResult.rows[0];
    if (job.status !== 'open') {
      throw new AppError(`Job is currently ${job.status} and not accepting applications`, 400);
    }

    // 2. Check for duplicate application
    const dupCheck = await client.query(
      `SELECT id FROM applications WHERE job_id = $1 AND applicant_email = $2`,
      [jobId, applicantEmail]
    );
    if (dupCheck.rows.length > 0) {
      throw new AppError('An application with this email already exists for this job', 409);
    }

    // 3. Count current active (including pending_response) applicants
    const countResult = await client.query(
      `SELECT COUNT(*) AS active_count FROM applications
       WHERE job_id = $1 AND status IN ('active', 'pending_response')`,
      [jobId]
    );
    const activeCount = parseInt(countResult.rows[0].active_count, 10);

    let status;
    let waitlistPosition = null;

    if (activeCount < job.active_capacity) {
      // Slot available → active
      status = STATUS.ACTIVE;
    } else {
      // No slot → waitlisted at end of queue
      status = STATUS.WAITLISTED;
      const posResult = await client.query(
        `SELECT COALESCE(MAX(waitlist_position), 0) + 1 AS next_pos
         FROM applications WHERE job_id = $1 AND status = 'waitlisted'`,
        [jobId]
      );
      waitlistPosition = posResult.rows[0].next_pos;
    }

    // 4. Insert the application
    const appResult = await client.query(
      `INSERT INTO applications (job_id, applicant_name, applicant_email, status, waitlist_position)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING *`,
      [jobId, applicantName, applicantEmail, status, waitlistPosition]
    );

    const application = appResult.rows[0];

    // 5. Log audit event
    await auditService.logEvent(client, {
      applicationId: application.id,
      jobId,
      eventType: EVENT_TYPE.APPLICATION_RECEIVED,
      oldStatus: null,
      newStatus: status,
      oldPosition: null,
      newPosition: waitlistPosition,
      metadata: { applicant_name: applicantName, applicant_email: applicantEmail },
    });

    return application;
  });
}

// ─── Promote Next ────────────────────────────────────────────────────────────
/**
 * Promote the next waitlisted applicant to pending_response.
 * Uses SKIP LOCKED to avoid blocking concurrent operations.
 * Can be called within an existing transaction (pass client) or standalone.
 */
async function promoteNext(jobId, existingClient = null) {
  const doPromote = async (client) => {
    // Check if there's capacity
    const jobResult = await client.query(
      `SELECT active_capacity, decay_window_hours FROM job_openings WHERE id = $1 FOR UPDATE`,
      [jobId]
    );
    if (jobResult.rows.length === 0) return null;

    const job = jobResult.rows[0];

    const countResult = await client.query(
      `SELECT COUNT(*) AS active_count FROM applications
       WHERE job_id = $1 AND status IN ('active', 'pending_response')`,
      [jobId]
    );
    const activeCount = parseInt(countResult.rows[0].active_count, 10);

    if (activeCount >= job.active_capacity) return null;

    // Find next waitlisted applicant (lowest position)
    const nextResult = await client.query(
      `SELECT id, applicant_name, waitlist_position, decay_count
       FROM applications
       WHERE job_id = $1 AND status = 'waitlisted'
       ORDER BY waitlist_position ASC
       LIMIT 1
       FOR UPDATE SKIP LOCKED`,
      [jobId]
    );

    if (nextResult.rows.length === 0) return null;

    const next = nextResult.rows[0];
    const deadline = new Date(Date.now() + job.decay_window_hours * 60 * 60 * 1000);

    // Promote: waitlisted → pending_response
    await client.query(
      `UPDATE applications SET
         status = 'pending_response',
         waitlist_position = NULL,
         promoted_at = NOW(),
         acknowledge_deadline = $2,
         updated_at = NOW()
       WHERE id = $1`,
      [next.id, deadline.toISOString()]
    );

    // Log the promotion
    await auditService.logEvent(client, {
      applicationId: next.id,
      jobId,
      eventType: EVENT_TYPE.PROMOTED,
      oldStatus: STATUS.WAITLISTED,
      newStatus: STATUS.PENDING_RESPONSE,
      oldPosition: next.waitlist_position,
      newPosition: null,
      metadata: {
        triggered_by: 'auto_promote',
        decay_count: next.decay_count,
        acknowledge_deadline: deadline.toISOString(),
      },
    });

    return next;
  };

  // If we have an existing client (inside a transaction), use it directly.
  // Otherwise, create our own transaction.
  if (existingClient) {
    return doPromote(existingClient);
  }
  return withTransaction(doPromote);
}

// ─── Exit Pipeline ───────────────────────────────────────────────────────────
/**
 * Transition an application to a terminal status (hired/rejected/withdrawn).
 * If the applicant was active or pending_response, promotes the next waitlisted.
 */
async function exitPipeline(applicationId, exitStatus) {
  if (![STATUS.HIRED, STATUS.REJECTED, STATUS.WITHDRAWN].includes(exitStatus)) {
    throw new AppError(`Invalid exit status: ${exitStatus}`, 400);
  }

  return withTransaction(async (client) => {
    // Lock the application row
    const appResult = await client.query(
      `SELECT id, job_id, status, waitlist_position FROM applications WHERE id = $1 FOR UPDATE`,
      [applicationId]
    );

    if (appResult.rows.length === 0) {
      throw new AppError('Application not found', 404);
    }

    const app = appResult.rows[0];

    if ([STATUS.HIRED, STATUS.REJECTED, STATUS.WITHDRAWN].includes(app.status)) {
      throw new AppError(`Application is already in terminal status: ${app.status}`, 400);
    }

    const previousStatus = app.status;
    const wasOccupyingSlot = previousStatus === STATUS.ACTIVE || previousStatus === STATUS.PENDING_RESPONSE;

    // Map exit status to event type
    const eventTypeMap = {
      [STATUS.HIRED]: EVENT_TYPE.HIRED,
      [STATUS.REJECTED]: EVENT_TYPE.REJECTED,
      [STATUS.WITHDRAWN]: EVENT_TYPE.WITHDRAWN,
    };

    // Update the application
    await client.query(
      `UPDATE applications SET
         status = $2,
         waitlist_position = NULL,
         acknowledge_deadline = NULL,
         updated_at = NOW()
       WHERE id = $1`,
      [applicationId, exitStatus]
    );

    // Log the event
    await auditService.logEvent(client, {
      applicationId: app.id,
      jobId: app.job_id,
      eventType: eventTypeMap[exitStatus],
      oldStatus: previousStatus,
      newStatus: exitStatus,
      oldPosition: app.waitlist_position,
      newPosition: null,
      metadata: {},
    });

    // If the applicant was occupying an active slot, promote next
    if (wasOccupyingSlot) {
      await promoteNext(app.job_id, client);
    }

    return { id: applicationId, previousStatus, newStatus: exitStatus };
  });
}

// ─── Acknowledge Promotion ───────────────────────────────────────────────────
/**
 * Applicant acknowledges a promotion from pending_response → active.
 * Must be called before the acknowledge_deadline expires.
 */
async function acknowledgePromotion(applicationId) {
  return withTransaction(async (client) => {
    const appResult = await client.query(
      `SELECT id, job_id, status, acknowledge_deadline, waitlist_position
       FROM applications WHERE id = $1 FOR UPDATE`,
      [applicationId]
    );

    if (appResult.rows.length === 0) {
      throw new AppError('Application not found', 404);
    }

    const app = appResult.rows[0];

    if (app.status !== STATUS.PENDING_RESPONSE) {
      throw new AppError(`Cannot acknowledge: application status is "${app.status}", expected "pending_response"`, 400);
    }

    if (new Date(app.acknowledge_deadline) < new Date()) {
      throw new AppError('Acknowledgment deadline has passed', 400);
    }

    // Transition: pending_response → active
    await client.query(
      `UPDATE applications SET
         status = 'active',
         acknowledge_deadline = NULL,
         updated_at = NOW()
       WHERE id = $1`,
      [applicationId]
    );

    await auditService.logEvent(client, {
      applicationId,
      jobId: app.job_id,
      eventType: EVENT_TYPE.ACKNOWLEDGED,
      oldStatus: STATUS.PENDING_RESPONSE,
      newStatus: STATUS.ACTIVE,
      oldPosition: null,
      newPosition: null,
      metadata: {},
    });

    return { id: applicationId, status: STATUS.ACTIVE };
  });
}

// ─── Decay to Waitlist ───────────────────────────────────────────────────────
/**
 * Called by the decay sweep. Moves a pending_response applicant back to waitlisted
 * at a penalized position (back of queue).
 */
async function decayToWaitlist(client, applicationId, jobId, newDecayCount) {
  // Get new position at back of queue
  const posResult = await client.query(
    `SELECT COALESCE(MAX(waitlist_position), 0) + 1 AS next_pos
     FROM applications WHERE job_id = $1 AND status = 'waitlisted'`,
    [jobId]
  );
  const newPosition = posResult.rows[0].next_pos;

  await client.query(
    `UPDATE applications SET
       status = 'waitlisted',
       waitlist_position = $2,
       decay_count = $3,
       acknowledge_deadline = NULL,
       promoted_at = NULL,
       updated_at = NOW()
     WHERE id = $1`,
    [applicationId, newPosition, newDecayCount]
  );

  await auditService.logEvent(client, {
    applicationId,
    jobId,
    eventType: EVENT_TYPE.DECAYED,
    oldStatus: STATUS.PENDING_RESPONSE,
    newStatus: STATUS.WAITLISTED,
    oldPosition: null,
    newPosition,
    metadata: { decay_count: newDecayCount, reason: 'acknowledgment_timeout' },
  });

  return { id: applicationId, newPosition, decayCount: newDecayCount };
}

// ─── Auto-Withdraw (max decay exceeded) ──────────────────────────────────────
async function autoWithdraw(client, applicationId, jobId) {
  await client.query(
    `UPDATE applications SET
       status = 'withdrawn',
       waitlist_position = NULL,
       acknowledge_deadline = NULL,
       promoted_at = NULL,
       updated_at = NOW()
     WHERE id = $1`,
    [applicationId]
  );

  await auditService.logEvent(client, {
    applicationId,
    jobId,
    eventType: EVENT_TYPE.AUTO_WITHDRAWN,
    oldStatus: STATUS.PENDING_RESPONSE,
    newStatus: STATUS.WITHDRAWN,
    oldPosition: null,
    newPosition: null,
    metadata: { reason: 'max_decay_exceeded' },
  });
}

// ─── Get Application Status ─────────────────────────────────────────────────
/**
 * Returns the current status of an application.
 * If waitlisted, includes the derived rank (not raw position).
 */
async function getApplicationStatus(queryFn, applicationId) {
  const result = await queryFn(
    `SELECT a.id, a.job_id, a.applicant_name, a.applicant_email,
            a.status, a.waitlist_position, a.decay_count,
            a.promoted_at, a.acknowledge_deadline, a.applied_at, a.updated_at,
            jo.title AS job_title, jo.active_capacity, jo.decay_window_hours
     FROM applications a
     JOIN job_openings jo ON jo.id = a.job_id
     WHERE a.id = $1`,
    [applicationId]
  );

  if (result.rows.length === 0) {
    throw new AppError('Application not found', 404);
  }

  const app = result.rows[0];

  // If waitlisted, compute the derived rank
  if (app.status === STATUS.WAITLISTED && app.waitlist_position != null) {
    const rankResult = await queryFn(
      `SELECT COUNT(*) + 1 AS queue_rank
       FROM applications
       WHERE job_id = $1
         AND status = 'waitlisted'
         AND waitlist_position < $2`,
      [app.job_id, app.waitlist_position]
    );
    app.queue_rank = parseInt(rankResult.rows[0].queue_rank, 10);
  }

  return app;
}

// ─── Get Application by Email + Job ──────────────────────────────────────────
async function getApplicationByEmail(queryFn, jobId, email) {
  const result = await queryFn(
    `SELECT id FROM applications WHERE job_id = $1 AND applicant_email = $2`,
    [jobId, email]
  );
  if (result.rows.length === 0) {
    throw new AppError('Application not found', 404);
  }
  return getApplicationStatus(queryFn, result.rows[0].id);
}

// ─── Get Pipeline View ──────────────────────────────────────────────────────
/**
 * Get the full pipeline view for a job: active applicants + waitlisted (with rank).
 */
async function getPipeline(queryFn, jobId) {
  // Active applicants (active + pending_response)
  const activeResult = await queryFn(
    `SELECT id, applicant_name, applicant_email, status, promoted_at,
            acknowledge_deadline, decay_count, applied_at
     FROM applications
     WHERE job_id = $1 AND status IN ('active', 'pending_response')
     ORDER BY applied_at ASC`,
    [jobId]
  );

  // Waitlisted applicants with derived rank
  const waitlistResult = await queryFn(
    `SELECT
       id, applicant_name, applicant_email, waitlist_position, decay_count, applied_at,
       ROW_NUMBER() OVER (ORDER BY waitlist_position ASC) AS queue_rank
     FROM applications
     WHERE job_id = $1 AND status = 'waitlisted'
     ORDER BY waitlist_position ASC`,
    [jobId]
  );

  // Terminal applicants (hired, rejected, withdrawn)
  const terminalResult = await queryFn(
    `SELECT id, applicant_name, applicant_email, status, applied_at, updated_at
     FROM applications
     WHERE job_id = $1 AND status IN ('hired', 'rejected', 'withdrawn')
     ORDER BY updated_at DESC`,
    [jobId]
  );

  // Job info
  const jobResult = await queryFn(
    `SELECT id, company_id, title, description, active_capacity,
            decay_window_hours, max_decay_count, status, created_at
     FROM job_openings WHERE id = $1`,
    [jobId]
  );

  if (jobResult.rows.length === 0) {
    throw new AppError('Job opening not found', 404);
  }

  return {
    job: jobResult.rows[0],
    active: activeResult.rows,
    waitlisted: waitlistResult.rows,
    terminal: terminalResult.rows,
    stats: {
      active_count: activeResult.rows.length,
      waitlisted_count: waitlistResult.rows.length,
      terminal_count: terminalResult.rows.length,
      total: activeResult.rows.length + waitlistResult.rows.length + terminalResult.rows.length,
    },
  };
}

module.exports = {
  applyToJob,
  promoteNext,
  exitPipeline,
  acknowledgePromotion,
  decayToWaitlist,
  autoWithdraw,
  getApplicationStatus,
  getApplicationByEmail,
  getPipeline,
};
