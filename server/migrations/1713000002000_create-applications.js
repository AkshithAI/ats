/* eslint-disable camelcase */

exports.shorthands = undefined;

exports.up = (pgm) => {
  pgm.createTable('applications', {
    id: {
      type: 'uuid',
      primaryKey: true,
      default: pgm.func('gen_random_uuid()'),
    },
    job_id: {
      type: 'uuid',
      notNull: true,
      references: '"job_openings"',
      onDelete: 'CASCADE',
    },
    applicant_name: {
      type: 'varchar(255)',
      notNull: true,
    },
    applicant_email: {
      type: 'varchar(255)',
      notNull: true,
    },
    status: {
      type: 'varchar(30)',
      notNull: true,
      default: pgm.func("'applied'"),
      check: "status IN ('applied','active','waitlisted','pending_response','hired','rejected','withdrawn')",
    },
    waitlist_position: {
      type: 'integer',
    },
    decay_count: {
      type: 'integer',
      notNull: true,
      default: 0,
    },
    promoted_at: {
      type: 'timestamptz',
    },
    acknowledge_deadline: {
      type: 'timestamptz',
    },
    applied_at: {
      type: 'timestamptz',
      notNull: true,
      default: pgm.func('NOW()'),
    },
    updated_at: {
      type: 'timestamptz',
      notNull: true,
      default: pgm.func('NOW()'),
    },
  });

  // Unique constraint: one application per email per job
  pgm.addConstraint('applications', 'unique_job_email', {
    unique: ['job_id', 'applicant_email'],
  });

  pgm.createIndex('applications', ['job_id', 'status'], {
    name: 'idx_applications_job_status',
  });

  // Partial index for the decay sweep — only indexes pending_response rows
  pgm.createIndex('applications', ['status', 'acknowledge_deadline'], {
    name: 'idx_applications_pending_deadline',
    where: "status = 'pending_response'",
  });
};

exports.down = (pgm) => {
  pgm.dropTable('applications');
};
