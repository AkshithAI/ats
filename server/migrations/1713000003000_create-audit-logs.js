/* eslint-disable camelcase */

exports.shorthands = undefined;

exports.up = (pgm) => {
  pgm.createTable('audit_logs', {
    id: {
      type: 'uuid',
      primaryKey: true,
      default: pgm.func('gen_random_uuid()'),
    },
    application_id: {
      type: 'uuid',
      notNull: true,
      references: '"applications"',
      onDelete: 'CASCADE',
    },
    job_id: {
      type: 'uuid',
      notNull: true,
      references: '"job_openings"',
      onDelete: 'CASCADE',
    },
    event_type: {
      type: 'varchar(50)',
      notNull: true,
    },
    old_status: {
      type: 'varchar(30)',
    },
    new_status: {
      type: 'varchar(30)',
    },
    old_position: {
      type: 'integer',
    },
    new_position: {
      type: 'integer',
    },
    metadata: {
      type: 'jsonb',
      default: pgm.func("'{}'::jsonb"),
    },
    created_at: {
      type: 'timestamptz',
      notNull: true,
      default: pgm.func('NOW()'),
    },
  });

  pgm.createIndex('audit_logs', 'application_id', { name: 'idx_audit_logs_application' });
  pgm.createIndex('audit_logs', 'job_id', { name: 'idx_audit_logs_job' });
  pgm.createIndex('audit_logs', 'created_at', { name: 'idx_audit_logs_created' });
};

exports.down = (pgm) => {
  pgm.dropTable('audit_logs');
};
