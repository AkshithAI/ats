// Application status enum — mirrors the CHECK constraint in the database
const STATUS = {
  APPLIED: 'applied',
  ACTIVE: 'active',
  WAITLISTED: 'waitlisted',
  PENDING_RESPONSE: 'pending_response',
  HIRED: 'hired',
  REJECTED: 'rejected',
  WITHDRAWN: 'withdrawn',
};

// Terminal statuses — no further transitions allowed
const TERMINAL_STATUSES = new Set([STATUS.HIRED, STATUS.REJECTED, STATUS.WITHDRAWN]);

// Statuses that count toward active capacity
const ACTIVE_STATUSES = new Set([STATUS.ACTIVE, STATUS.PENDING_RESPONSE]);

// Audit event types
const EVENT_TYPE = {
  APPLICATION_RECEIVED: 'application_received',
  STATUS_CHANGE: 'status_change',
  PROMOTED: 'promoted',
  ACKNOWLEDGED: 'acknowledged',
  DECAYED: 'decayed',
  AUTO_WITHDRAWN: 'auto_withdrawn',
  HIRED: 'hired',
  REJECTED: 'rejected',
  WITHDRAWN: 'withdrawn',
};

// Job opening statuses
const JOB_STATUS = {
  OPEN: 'open',
  CLOSED: 'closed',
  PAUSED: 'paused',
};

// Defaults
const DEFAULTS = {
  DECAY_WINDOW_HOURS: 72,
  MAX_DECAY_COUNT: 3,
  DECAY_SWEEP_INTERVAL_MS: 60000,
  DASHBOARD_POLL_MS: 10000,
  APPLICANT_POLL_MS: 30000,
};

module.exports = { STATUS, TERMINAL_STATUSES, ACTIVE_STATUSES, EVENT_TYPE, JOB_STATUS, DEFAULTS };
