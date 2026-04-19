// Application status enum — mirrors the CHECK constraint in the database
const STATUS = {
  ACTIVE: 'active',
  WAITLISTED: 'waitlisted',
  PENDING_RESPONSE: 'pending_response',
  HIRED: 'hired',
  REJECTED: 'rejected',
  WITHDRAWN: 'withdrawn',
};

// Audit event types
const EVENT_TYPE = {
  APPLICATION_RECEIVED: 'application_received',
  PROMOTED: 'promoted',
  ACKNOWLEDGED: 'acknowledged',
  DECAYED: 'decayed',
  AUTO_WITHDRAWN: 'auto_withdrawn',
  HIRED: 'hired',
  REJECTED: 'rejected',
  WITHDRAWN: 'withdrawn',
};

module.exports = { STATUS, EVENT_TYPE };
