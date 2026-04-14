/* eslint-disable camelcase */

exports.shorthands = undefined;

exports.up = (pgm) => {
  pgm.createTable('job_openings', {
    id: {
      type: 'uuid',
      primaryKey: true,
      default: pgm.func('gen_random_uuid()'),
    },
    company_id: {
      type: 'uuid',
      notNull: true,
      references: '"companies"',
      onDelete: 'CASCADE',
    },
    title: {
      type: 'varchar(255)',
      notNull: true,
    },
    description: {
      type: 'text',
    },
    active_capacity: {
      type: 'integer',
      notNull: true,
      check: 'active_capacity > 0',
    },
    decay_window_hours: {
      type: 'integer',
      notNull: true,
      default: 72,
    },
    max_decay_count: {
      type: 'integer',
      notNull: true,
      default: 3,
    },
    status: {
      type: 'varchar(20)',
      notNull: true,
      default: pgm.func("'open'"),
      check: "status IN ('open', 'closed', 'paused')",
    },
    created_at: {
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

  pgm.createIndex('job_openings', 'company_id', { name: 'idx_job_openings_company' });
};

exports.down = (pgm) => {
  pgm.dropTable('job_openings');
};
