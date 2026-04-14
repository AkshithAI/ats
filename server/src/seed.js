/**
 * Seed script — creates demo data for immediate testing.
 * Includes demo admin and user accounts for auth testing.
 * Run with: npm run seed
 */

require('dotenv').config();
const bcrypt = require('bcryptjs');
const { pool, query } = require('./config/db');

const SALT_ROUNDS = 10;

async function seed() {
  console.log('🌱 Seeding database...\n');

  try {
    // 1. Create a demo company
    const companyResult = await query(
      `INSERT INTO companies (name) VALUES ($1)
       ON CONFLICT DO NOTHING
       RETURNING *`,
      ['Acme Engineering']
    );

    let companyId;
    if (companyResult.rows.length > 0) {
      companyId = companyResult.rows[0].id;
      console.log(`✅ Company created: ${companyResult.rows[0].name} (${companyId})`);
    } else {
      const existing = await query(`SELECT id FROM companies WHERE name = $1`, ['Acme Engineering']);
      companyId = existing.rows[0].id;
      console.log(`ℹ️  Company already exists (${companyId})`);
    }

    // 2. Create demo admin user
    const adminPassword = await bcrypt.hash('admin123', SALT_ROUNDS);
    const adminResult = await query(
      `INSERT INTO users (email, password_hash, name, role, company_id)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (email) DO NOTHING
       RETURNING *`,
      ['admin@acme.com', adminPassword, 'Admin User', 'admin', companyId]
    );
    if (adminResult.rows.length > 0) {
      console.log(`✅ Admin user created: admin@acme.com (${adminResult.rows[0].id})`);
    } else {
      console.log(`ℹ️  Admin user already exists (admin@acme.com)`);
    }

    // 3. Create demo candidate user
    const userPassword = await bcrypt.hash('user123', SALT_ROUNDS);
    const userResult = await query(
      `INSERT INTO users (email, password_hash, name, role)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (email) DO NOTHING
       RETURNING *`,
      ['alice@example.com', userPassword, 'Alice Johnson', 'user']
    );
    if (userResult.rows.length > 0) {
      console.log(`✅ User created: alice@example.com (${userResult.rows[0].id})`);
    } else {
      console.log(`ℹ️  User already exists (alice@example.com)`);
    }

    // 4. Create a demo job opening (capacity 3, short decay window for testing)
    const jobResult = await query(
      `INSERT INTO job_openings (company_id, title, description, active_capacity, decay_window_hours, max_decay_count)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING *`,
      [
        companyId,
        'Senior Backend Engineer',
        'We are looking for an experienced backend engineer to help build our core platform. You will work on distributed systems, API design, and database optimization.',
        3,
        72,
        3,
      ]
    );

    const jobId = jobResult.rows[0].id;
    console.log(`✅ Job created: ${jobResult.rows[0].title} (${jobId})`);
    console.log(`   Capacity: ${jobResult.rows[0].active_capacity}, Decay window: ${jobResult.rows[0].decay_window_hours}h`);

    // 5. Create a second job opening
    const job2Result = await query(
      `INSERT INTO job_openings (company_id, title, description, active_capacity, decay_window_hours, max_decay_count)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING *`,
      [
        companyId,
        'Frontend Engineer',
        'Join our team to build beautiful, performant React applications. Experience with TypeScript and modern CSS is a plus.',
        2,
        48,
        3,
      ]
    );

    console.log(`✅ Job created: ${job2Result.rows[0].title} (${job2Result.rows[0].id})`);

    console.log('\n────────────────────────────────────────');
    console.log('🎉 Seed complete!');
    console.log('\n🔐 Demo Accounts:');
    console.log('   Admin:  admin@acme.com / admin123');
    console.log('   User:   alice@example.com / user123');
    console.log(`\n📋 Quick start URLs:`);
    console.log(`   App:       http://localhost:5173`);
    console.log(`   API:       http://localhost:3000/api/health`);
    console.log(`   Company:   ${companyId}`);
    console.log('────────────────────────────────────────\n');
  } catch (err) {
    console.error('❌ Seed error:', err.message);
    throw err;
  } finally {
    await pool.end();
  }
}

seed().catch(() => process.exit(1));
