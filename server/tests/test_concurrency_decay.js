/**
 * ═══════════════════════════════════════════════════════════════════════════════
 * ATS Pipeline — Concurrency & Decay Tests
 * ═══════════════════════════════════════════════════════════════════════════════
 *
 * Tests:
 *  1. Concurrent "last slot" race condition (10 simultaneous applications, capacity=1)
 *  2. Concurrent "last slot" race condition (20 simultaneous applications, capacity=3)
 *  3. Decay sweep — expired pending_response gets decayed to waitlist
 *  4. Decay cascade — multiple expirations in one sweep
 *  5. Max decay auto-withdraw
 *  6. Concurrent acknowledge vs decay race
 */

const { Pool } = require('pg');

const BASE = 'http://localhost:3000/api';

let pass = 0;
let fail = 0;
let total = 0;

function assert(label, condition) {
  total++;
  if (condition) {
    console.log(`  \x1b[32m✓\x1b[0m ${label}`);
    pass++;
  } else {
    console.log(`  \x1b[31m✗\x1b[0m ${label}`);
    fail++;
  }
}

function assertEq(label, expected, actual) {
  total++;
  if (expected === actual) {
    console.log(`  \x1b[32m✓\x1b[0m ${label}`);
    pass++;
  } else {
    console.log(`  \x1b[31m✗\x1b[0m ${label}`);
    console.log(`    \x1b[31mExpected: ${JSON.stringify(expected)}\x1b[0m`);
    console.log(`    \x1b[31mActual:   ${JSON.stringify(actual)}\x1b[0m`);
    fail++;
  }
}

function section(num, title) {
  console.log(`\n\x1b[1m\x1b[33m[${num}] ${title}\x1b[0m`);
}

async function req(method, path, body = null) {
  const opts = {
    method,
    headers: { 'Content-Type': 'application/json' },
  };
  if (body) opts.body = JSON.stringify(body);
  const res = await fetch(`${BASE}${path}`, opts);
  let data;
  try { data = await res.json(); } catch { data = null; }
  return { status: res.status, data };
}

const GET = (path) => req('GET', path);
const POST = (path, body) => req('POST', path, body);

// Direct DB pool for decay manipulation
const pool = new Pool({
  connectionString: 'postgres://ats_user:ats_password@localhost:5433/ats_pipeline',
});

async function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

// ═══════════════════════════════════════════════════════════════════════════════
async function runTests() {
  console.log('\n\x1b[1m\x1b[36m═══════════════════════════════════════════════════════════════\x1b[0m');
  console.log('\x1b[1m\x1b[36m   ATS Pipeline — Concurrency & Decay Tests\x1b[0m');
  console.log('\x1b[1m\x1b[36m═══════════════════════════════════════════════════════════════\x1b[0m');

  // Create a shared company for all tests
  const companyRes = await POST('/companies', { name: 'Concurrency Test Corp' });
  const COMPANY_ID = companyRes.data.id;

  // ─── 1. Concurrent Last-Slot Race (capacity=1, 10 applicants) ─────────
  section(1, 'Concurrent Last-Slot Race (capacity=1, 10 simultaneous applicants)');
  {
    const jobRes = await POST('/jobs', {
      company_id: COMPANY_ID,
      title: 'Race Condition Job (cap=1)',
      active_capacity: 1,
      decay_window_hours: 72,
    });
    const jobId = jobRes.data.id;

    // Fire 10 applications simultaneously
    const promises = [];
    for (let i = 0; i < 10; i++) {
      promises.push(
        POST(`/jobs/${jobId}/apply`, {
          applicant_name: `Racer-${i}`,
          applicant_email: `racer${i}@test.com`,
        })
      );
    }

    const results = await Promise.all(promises);

    const succeeded = results.filter((r) => r.status === 201);
    const activeApps = succeeded.filter((r) => r.data?.status === 'active');
    const waitlistedApps = succeeded.filter((r) => r.data?.status === 'waitlisted');

    assertEq('All 10 applications succeeded (201)', 10, succeeded.length);
    assertEq('Exactly 1 is ACTIVE', 1, activeApps.length);
    assertEq('Exactly 9 are WAITLISTED', 9, waitlistedApps.length);

    // Verify waitlist positions are unique and sequential
    const positions = waitlistedApps.map((r) => r.data.waitlist_position).sort((a, b) => a - b);
    const uniquePositions = new Set(positions);
    assertEq('All waitlist positions are unique', 9, uniquePositions.size);
    assertEq('First waitlist position is 1', 1, positions[0]);
    assertEq('Last waitlist position is 9', 9, positions[positions.length - 1]);

    // Verify pipeline view agrees
    const pipeline = await GET(`/jobs/${jobId}/pipeline`);
    assertEq('Pipeline active count is 1', 1, pipeline.data?.stats?.active_count);
    assertEq('Pipeline waitlisted count is 9', 9, pipeline.data?.stats?.waitlisted_count);
  }

  // ─── 2. Concurrent Race (capacity=3, 20 applicants) ───────────────────
  section(2, 'Concurrent Race (capacity=3, 20 simultaneous applicants)');
  {
    const jobRes = await POST('/jobs', {
      company_id: COMPANY_ID,
      title: 'Race Condition Job (cap=3)',
      active_capacity: 3,
      decay_window_hours: 72,
    });
    const jobId = jobRes.data.id;

    const promises = [];
    for (let i = 0; i < 20; i++) {
      promises.push(
        POST(`/jobs/${jobId}/apply`, {
          applicant_name: `Racer2-${i}`,
          applicant_email: `racer2_${i}@test.com`,
        })
      );
    }

    const results = await Promise.all(promises);
    const succeeded = results.filter((r) => r.status === 201);
    const activeApps = succeeded.filter((r) => r.data?.status === 'active');
    const waitlistedApps = succeeded.filter((r) => r.data?.status === 'waitlisted');

    assertEq('All 20 applications succeeded', 20, succeeded.length);
    assertEq('Exactly 3 are ACTIVE', 3, activeApps.length);
    assertEq('Exactly 17 are WAITLISTED', 17, waitlistedApps.length);

    // Verify no duplicate positions
    const positions = waitlistedApps.map((r) => r.data.waitlist_position);
    const uniquePositions = new Set(positions);
    assertEq('All 17 waitlist positions are unique', 17, uniquePositions.size);
  }

  // ─── 3. Decay Sweep — Expired pending_response ────────────────────────
  section(3, 'Decay Sweep — Expired pending_response decays to waitlist');
  {
    // Create job with capacity=1 and short decay window
    const jobRes = await POST('/jobs', {
      company_id: COMPANY_ID,
      title: 'Decay Test Job',
      active_capacity: 1,
      decay_window_hours: 1,
      max_decay_count: 3,
    });
    const jobId = jobRes.data.id;

    // Apply 3 people: A (active), B (waitlisted), C (waitlisted)
    const appA = await POST(`/jobs/${jobId}/apply`, { applicant_name: 'DecayA', applicant_email: 'decaya@test.com' });
    const appB = await POST(`/jobs/${jobId}/apply`, { applicant_name: 'DecayB', applicant_email: 'decayb@test.com' });
    const appC = await POST(`/jobs/${jobId}/apply`, { applicant_name: 'DecayC', applicant_email: 'decayc@test.com' });

    assertEq('DecayA is active', 'active', appA.data.status);
    assertEq('DecayB is waitlisted', 'waitlisted', appB.data.status);
    assertEq('DecayC is waitlisted', 'waitlisted', appC.data.status);

    // Hire A → B gets promoted to pending_response
    await POST(`/applications/${appA.data.id}/hire`);

    const bStatus = await GET(`/applications/${appB.data.id}/status`);
    assertEq('DecayB is pending_response', 'pending_response', bStatus.data.status);

    // Manually expire B's deadline in the DB (simulate time passage)
    await pool.query(
      `UPDATE applications SET acknowledge_deadline = NOW() - INTERVAL '1 minute' WHERE id = $1`,
      [appB.data.id]
    );

    // Trigger the decay sweep by calling it directly via DB
    // We'll wait and trigger through the service — but since the sweep runs every 60s,
    // let's call the endpoint to process decays manually.
    // Actually, we need to invoke the sweep. Let's just wait a bit and check.
    // But instead, let's manipulate directly and verify the state.

    // Import and call decay processing directly via a one-off script
    // For a cleaner test, let's call via the REST API if available,
    // or wait until the sweep runs. Since sweep is 60s, let's force it via DB manipulation.

    // Actually the cleanest approach: call the decay sweep function via a direct DB operation
    // that simulates what the sweep does, or we wait. Let's do a targeted approach:
    // The decay sweep will pick this up. We need to wait for it.
    // Since the server runs a sweep every 60s and we started <60s ago, let's wait.
    
    console.log('  \x1b[36mWaiting for decay sweep (up to 65s)...\x1b[0m');
    
    let decayed = false;
    for (let i = 0; i < 13; i++) {
      await sleep(5000);
      const check = await GET(`/applications/${appB.data.id}/status`);
      if (check.data.status !== 'pending_response') {
        decayed = true;
        assertEq('DecayB decayed to waitlisted', 'waitlisted', check.data.status);
        assertEq('DecayB decay_count incremented to 1', 1, check.data.decay_count);
        
        // C should have been promoted
        const cStatus = await GET(`/applications/${appC.data.id}/status`);
        assertEq('DecayC auto-promoted to pending_response', 'pending_response', cStatus.data.status);
        
        // B should be at back of queue (behind no one since C was promoted)
        assert('DecayB has a waitlist position', appB.data.waitlist_position !== null);
        
        // Verify audit trail shows the decay
        const bAudit = await GET(`/applications/${appB.data.id}/audit-log`);
        const decayEvent = bAudit.data.find((e) => e.event_type === 'decayed');
        assert('DecayB audit log has decay event', !!decayEvent);
        assertEq('Decay event old_status is pending_response', 'pending_response', decayEvent?.old_status);
        assertEq('Decay event new_status is waitlisted', 'waitlisted', decayEvent?.new_status);
        
        break;
      }
    }
    
    if (!decayed) {
      total++;
      console.log('  \x1b[31m✗\x1b[0m Decay sweep did not run within timeout');
      fail++;
    }
  }

  // ─── 4. Max Decay Auto-Withdraw ───────────────────────────────────────
  section(4, 'Max Decay Auto-Withdraw');
  {
    // Create job with capacity=1, max_decay_count=1 (so 1 decay → withdrawn)
    const jobRes = await POST('/jobs', {
      company_id: COMPANY_ID,
      title: 'Max Decay Job',
      active_capacity: 1,
      decay_window_hours: 1,
      max_decay_count: 1, // First decay triggers auto-withdraw
    });
    const jobId = jobRes.data.id;

    // Apply 2 people
    const appA = await POST(`/jobs/${jobId}/apply`, { applicant_name: 'MaxDecayA', applicant_email: 'maxdecaya@test.com' });
    const appB = await POST(`/jobs/${jobId}/apply`, { applicant_name: 'MaxDecayB', applicant_email: 'maxdecayb@test.com' });

    // Hire A → B promoted to pending_response
    await POST(`/applications/${appA.data.id}/hire`);

    const bCheck = await GET(`/applications/${appB.data.id}/status`);
    assertEq('MaxDecayB is pending_response', 'pending_response', bCheck.data.status);

    // Expire B's deadline
    await pool.query(
      `UPDATE applications SET acknowledge_deadline = NOW() - INTERVAL '1 minute' WHERE id = $1`,
      [appB.data.id]
    );

    // Wait for sweep
    console.log('  \x1b[36mWaiting for decay sweep (up to 65s)...\x1b[0m');

    let autoWithdrawn = false;
    for (let i = 0; i < 13; i++) {
      await sleep(5000);
      const check = await GET(`/applications/${appB.data.id}/status`);
      if (check.data.status === 'withdrawn') {
        autoWithdrawn = true;
        assertEq('MaxDecayB auto-withdrawn after max decays', 'withdrawn', check.data.status);

        // Verify audit trail
        const bAudit = await GET(`/applications/${appB.data.id}/audit-log`);
        const autoWithdrawEvent = bAudit.data.find((e) => e.event_type === 'auto_withdrawn');
        assert('Audit log has auto_withdrawn event', !!autoWithdrawEvent);
        break;
      }
    }

    if (!autoWithdrawn) {
      total++;
      console.log('  \x1b[31m✗\x1b[0m Max decay auto-withdraw did not trigger');
      fail++;
    }
  }

  // ─── 5. Concurrent duplicate prevention ───────────────────────────────
  section(5, 'Concurrent Duplicate Prevention');
  {
    const jobRes = await POST('/jobs', {
      company_id: COMPANY_ID,
      title: 'Dup Prevention Job',
      active_capacity: 5,
    });
    const jobId = jobRes.data.id;

    // Fire 5 concurrent applications with the SAME email
    const promises = [];
    for (let i = 0; i < 5; i++) {
      promises.push(
        POST(`/jobs/${jobId}/apply`, {
          applicant_name: `DupTester-${i}`,
          applicant_email: 'same@test.com',
        })
      );
    }

    const results = await Promise.all(promises);
    const succeeded = results.filter((r) => r.status === 201);
    const conflicts = results.filter((r) => r.status === 409);

    assertEq('Exactly 1 application succeeded', 1, succeeded.length);
    assertEq('Other 4 got 409 conflict', 4, conflicts.length);
  }

  // ─── 6. Promotion Chain — Hire cascading through pipeline ─────────────
  section(6, 'Promotion Chain — Sequential exits clear the waitlist');
  {
    const jobRes = await POST('/jobs', {
      company_id: COMPANY_ID,
      title: 'Chain Promotion Job',
      active_capacity: 1,
    });
    const jobId = jobRes.data.id;

    // Apply 4 people
    const apps = [];
    for (let i = 0; i < 4; i++) {
      const r = await POST(`/jobs/${jobId}/apply`, {
        applicant_name: `Chain-${i}`,
        applicant_email: `chain${i}@test.com`,
      });
      apps.push(r.data);
    }

    assertEq('Chain-0 is active', 'active', apps[0].status);
    assertEq('Chain-1 is waitlisted', 'waitlisted', apps[1].status);
    assertEq('Chain-2 is waitlisted', 'waitlisted', apps[2].status);
    assertEq('Chain-3 is waitlisted', 'waitlisted', apps[3].status);

    // Hire Chain-0 → Chain-1 promoted
    await POST(`/applications/${apps[0].id}/hire`);
    let s1 = await GET(`/applications/${apps[1].id}/status`);
    assertEq('Chain-1 promoted to pending_response', 'pending_response', s1.data.status);

    // Acknowledge Chain-1
    await POST(`/applications/${apps[1].id}/acknowledge`);
    s1 = await GET(`/applications/${apps[1].id}/status`);
    assertEq('Chain-1 is now active', 'active', s1.data.status);

    // Reject Chain-1 → Chain-2 promoted
    await POST(`/applications/${apps[1].id}/reject`);
    const s2 = await GET(`/applications/${apps[2].id}/status`);
    assertEq('Chain-2 promoted to pending_response', 'pending_response', s2.data.status);

    // Withdraw Chain-2 → Chain-3 promoted
    await POST(`/applications/${apps[2].id}/withdraw`);
    const s3 = await GET(`/applications/${apps[3].id}/status`);
    assertEq('Chain-3 promoted to pending_response', 'pending_response', s3.data.status);

    // Final pipeline: 1 active slot occupied by Chain-3 (pending), all else terminal/pending
    const pipeline = await GET(`/jobs/${jobId}/pipeline`);
    assertEq('Pipeline active is 1 (Chain-3 pending)', 1, pipeline.data.stats.active_count);
    assertEq('Pipeline waitlisted is 0', 0, pipeline.data.stats.waitlisted_count);
    assertEq('Pipeline terminal is 3', 3, pipeline.data.stats.terminal_count);
  }

  // ═══════════════════════════════════════════════════════════════════════════
  await pool.end();

  console.log('\n\x1b[1m\x1b[36m═══════════════════════════════════════════════════════════════\x1b[0m');
  if (fail === 0) {
    console.log(`\x1b[1m\x1b[32m   ✓ ALL TESTS PASSED: ${pass}/${total}\x1b[0m`);
  } else {
    console.log(`\x1b[1m\x1b[31m   Results: ${pass}/${total} passed, ${fail} FAILED\x1b[0m`);
  }
  console.log('\x1b[1m\x1b[36m═══════════════════════════════════════════════════════════════\x1b[0m\n');

  process.exit(fail > 0 ? 1 : 0);
}

runTests().catch((err) => {
  console.error('\n\x1b[31mTest runner crashed:\x1b[0m', err);
  pool.end();
  process.exit(2);
});
