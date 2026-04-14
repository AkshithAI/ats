/**
 * ═══════════════════════════════════════════════════════════════════════════════
 * ATS Pipeline — Comprehensive Core Component Test Suite
 * ═══════════════════════════════════════════════════════════════════════════════
 *
 * Tests cover:
 *  1. Health check
 *  2. Company CRUD + validation
 *  3. Job opening CRUD + validation
 *  4. Application capacity logic (active vs waitlisted)
 *  5. Duplicate application prevention
 *  6. Pipeline view correctness
 *  7. Waitlist rank computation
 *  8. Email + Job ID lookup
 *  9. Auto-promotion on hire (exit from active)
 * 10. Acknowledge promotion
 * 11. Auto-promotion on reject
 * 12. Auto-promotion on withdraw from pending_response
 * 13. Terminal status guards
 * 14. Audit trail — application level
 * 15. Audit trail — job level
 * 16. Paused job blocks applications
 * 17. Input validation (email, UUID, missing fields)
 */

const BASE = 'http://localhost:3000/api';

let pass = 0;
let fail = 0;
let total = 0;

// ─── Helpers ──────────────────────────────────────────────────────────────────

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

function assertGte(label, value, min) {
  total++;
  if (value >= min) {
    console.log(`  \x1b[32m✓\x1b[0m ${label} (${value} >= ${min})`);
    pass++;
  } else {
    console.log(`  \x1b[31m✗\x1b[0m ${label} (${value} < ${min})`);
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
  try {
    data = await res.json();
  } catch {
    data = null;
  }
  return { status: res.status, data };
}

const GET = (path) => req('GET', path);
const POST = (path, body) => req('POST', path, body);
const PATCH = (path, body) => req('PATCH', path, body);

// ═══════════════════════════════════════════════════════════════════════════════
async function runTests() {
  console.log('\n\x1b[1m\x1b[36m═══════════════════════════════════════════════════════════════\x1b[0m');
  console.log('\x1b[1m\x1b[36m   ATS Pipeline — Comprehensive Core Component Tests\x1b[0m');
  console.log('\x1b[1m\x1b[36m═══════════════════════════════════════════════════════════════\x1b[0m');

  // ─── 1. Health Check ──────────────────────────────────────────────────────
  section(1, 'Health Check');
  {
    const r = await GET('/health');
    assertEq('Health endpoint returns 200', 200, r.status);
    assertEq('Health status is ok', 'ok', r.data?.status);
  }

  // ─── 2. Company CRUD ──────────────────────────────────────────────────────
  section(2, 'Company CRUD');
  let COMPANY_ID;
  {
    const r = await POST('/companies', { name: 'Test Corp' });
    assertEq('Create company returns 201', 201, r.status);
    COMPANY_ID = r.data?.id;
    assert('Company has UUID id', !!COMPANY_ID);
    assertEq('Company name matches', 'Test Corp', r.data?.name);

    const r2 = await GET(`/companies/${COMPANY_ID}`);
    assertEq('Get company returns 200', 200, r2.status);
    assertEq('Retrieved company name matches', 'Test Corp', r2.data?.name);

    const r3 = await POST('/companies', {});
    assertEq('Create company without name returns 400', 400, r3.status);

    const r4 = await GET('/companies/00000000-0000-0000-0000-000000000000');
    assertEq('Get non-existent company returns 404', 404, r4.status);

    const r5 = await GET('/companies/not-a-uuid');
    assertEq('Invalid UUID returns 400', 400, r5.status);
  }

  // ─── 3. Job Opening CRUD ──────────────────────────────────────────────────
  section(3, 'Job Opening CRUD');
  let JOB_ID;
  {
    const r = await POST('/jobs', {
      company_id: COMPANY_ID,
      title: 'Backend Engineer',
      description: 'Node.js role',
      active_capacity: 2,
      decay_window_hours: 1,
      max_decay_count: 3,
    });
    assertEq('Create job returns 201', 201, r.status);
    JOB_ID = r.data?.id;
    assert('Job has UUID id', !!JOB_ID);
    assertEq('Job title matches', 'Backend Engineer', r.data?.title);
    assertEq('Job capacity is 2', 2, r.data?.active_capacity);
    assertEq('Job status defaults to open', 'open', r.data?.status);

    const r2 = await GET(`/jobs/${JOB_ID}`);
    assertEq('Get job returns 200', 200, r2.status);
    assertEq('Job has company name', 'Test Corp', r2.data?.company_name);

    const r3 = await POST('/jobs', { company_id: COMPANY_ID });
    assertEq('Create job without title returns 400', 400, r3.status);

    const r4 = await POST('/jobs', { company_id: COMPANY_ID, title: 'X', active_capacity: -1 });
    assertEq('Negative capacity returns 400', 400, r4.status);

    const r5 = await GET(`/companies/${COMPANY_ID}/jobs`);
    assertEq('Get company jobs returns 200', 200, r5.status);
    assert('Company has at least 1 job', Array.isArray(r5.data) && r5.data.length >= 1);

    const r6 = await PATCH(`/jobs/${JOB_ID}`, { title: 'Senior Backend Engineer' });
    assertEq('Update job returns 200', 200, r6.status);
    assertEq('Updated title matches', 'Senior Backend Engineer', r6.data?.title);

    // Restore title
    await PATCH(`/jobs/${JOB_ID}`, { title: 'Backend Engineer' });
  }

  // ─── 4. Application Submission — Capacity Logic ───────────────────────────
  section(4, 'Application Submission — Capacity Logic (capacity=2, 5 applicants)');
  let APP1, APP2, APP3, APP4, APP5;
  {
    const r1 = await POST(`/jobs/${JOB_ID}/apply`, { applicant_name: 'Alice', applicant_email: 'alice@test.com' });
    assertEq('Apply Alice returns 201', 201, r1.status);
    APP1 = r1.data?.id;
    assertEq('Alice is ACTIVE (slot 1/2)', 'active', r1.data?.status);
    assertEq('Alice has no waitlist position', null, r1.data?.waitlist_position);

    const r2 = await POST(`/jobs/${JOB_ID}/apply`, { applicant_name: 'Bob', applicant_email: 'bob@test.com' });
    assertEq('Apply Bob returns 201', 201, r2.status);
    APP2 = r2.data?.id;
    assertEq('Bob is ACTIVE (slot 2/2)', 'active', r2.data?.status);

    const r3 = await POST(`/jobs/${JOB_ID}/apply`, { applicant_name: 'Charlie', applicant_email: 'charlie@test.com' });
    assertEq('Apply Charlie returns 201', 201, r3.status);
    APP3 = r3.data?.id;
    assertEq('Charlie is WAITLISTED', 'waitlisted', r3.data?.status);
    assertEq('Charlie waitlist position is 1', 1, r3.data?.waitlist_position);

    const r4 = await POST(`/jobs/${JOB_ID}/apply`, { applicant_name: 'Diana', applicant_email: 'diana@test.com' });
    assertEq('Apply Diana returns 201', 201, r4.status);
    APP4 = r4.data?.id;
    assertEq('Diana is WAITLISTED', 'waitlisted', r4.data?.status);
    assertEq('Diana waitlist position is 2', 2, r4.data?.waitlist_position);

    const r5 = await POST(`/jobs/${JOB_ID}/apply`, { applicant_name: 'Eve', applicant_email: 'eve@test.com' });
    assertEq('Apply Eve returns 201', 201, r5.status);
    APP5 = r5.data?.id;
    assertEq('Eve is WAITLISTED', 'waitlisted', r5.data?.status);
    assertEq('Eve waitlist position is 3', 3, r5.data?.waitlist_position);
  }

  // ─── 5. Duplicate Application Prevention ──────────────────────────────────
  section(5, 'Duplicate Application Prevention');
  {
    const r = await POST(`/jobs/${JOB_ID}/apply`, { applicant_name: 'Alice Dup', applicant_email: 'alice@test.com' });
    assertEq('Duplicate email returns 409', 409, r.status);
  }

  // ─── 6. Pipeline View ────────────────────────────────────────────────────
  section(6, 'Pipeline View');
  {
    const r = await GET(`/jobs/${JOB_ID}/pipeline`);
    assertEq('Get pipeline returns 200', 200, r.status);
    assertEq('Pipeline shows 2 active', 2, r.data?.stats?.active_count);
    assertEq('Pipeline shows 3 waitlisted', 3, r.data?.stats?.waitlisted_count);
    assertEq('Pipeline total is 5', 5, r.data?.stats?.total);
    assert('Active list has 2 entries', r.data?.active?.length === 2);
    assert('Waitlisted list has 3 entries', r.data?.waitlisted?.length === 3);
  }

  // ─── 7. Application Status & Waitlist Rank ───────────────────────────────
  section(7, 'Application Status & Waitlist Rank');
  {
    const r1 = await GET(`/applications/${APP3}/status`);
    assertEq('Get Charlie status returns 200', 200, r1.status);
    assertEq('Charlie status is waitlisted', 'waitlisted', r1.data?.status);
    assertEq('Charlie queue rank is 1', 1, r1.data?.queue_rank);

    const r2 = await GET(`/applications/${APP4}/status`);
    assertEq('Diana queue rank is 2', 2, r2.data?.queue_rank);

    const r3 = await GET(`/applications/${APP5}/status`);
    assertEq('Eve queue rank is 3', 3, r3.data?.queue_rank);

    // Active applicant has no rank
    const r4 = await GET(`/applications/${APP1}/status`);
    assertEq('Alice (active) has no queue_rank', undefined, r4.data?.queue_rank);
  }

  // ─── 8. Email + Job Lookup ────────────────────────────────────────────────
  section(8, 'Email + Job Lookup');
  {
    const r1 = await GET(`/applications/lookup?email=alice@test.com&job_id=${JOB_ID}`);
    assertEq('Lookup by email returns 200', 200, r1.status);
    assertEq('Lookup returns correct name', 'Alice', r1.data?.applicant_name);

    const r2 = await GET('/applications/lookup?email=alice@test.com');
    assertEq('Lookup without job_id returns 400', 400, r2.status);

    const r3 = await GET(`/applications/lookup?email=doesnt@exist.com&job_id=${JOB_ID}`);
    assertEq('Lookup non-existent email returns 404', 404, r3.status);
  }

  // ─── 9. Promotion on Exit — Hire Alice ────────────────────────────────────
  section(9, 'Promotion on Exit — Hire Alice (Active → Hired)');
  console.log('  \x1b[36mCharlie (waitlist #1) should auto-promote to pending_response\x1b[0m');
  {
    const r = await POST(`/applications/${APP1}/hire`);
    assertEq('Hire Alice returns 200', 200, r.status);
    assertEq('Alice previous status was active', 'active', r.data?.previousStatus);
    assertEq('Alice new status is hired', 'hired', r.data?.newStatus);

    // Charlie should be auto-promoted
    const r2 = await GET(`/applications/${APP3}/status`);
    assertEq('Charlie auto-promoted to pending_response', 'pending_response', r2.data?.status);
    assert('Charlie has acknowledge deadline', !!r2.data?.acknowledge_deadline);

    // Pipeline counts
    const r3 = await GET(`/jobs/${JOB_ID}/pipeline`);
    assertEq('Pipeline: 2 active (Bob + Charlie pending)', 2, r3.data?.stats?.active_count);
    assertEq('Pipeline: 2 waitlisted (Diana + Eve)', 2, r3.data?.stats?.waitlisted_count);
    assertEq('Pipeline: 1 terminal (Alice hired)', 1, r3.data?.stats?.terminal_count);
  }

  // ─── 10. Acknowledge Promotion ────────────────────────────────────────────
  section(10, 'Acknowledge Promotion — Charlie Acknowledges');
  {
    const r = await POST(`/applications/${APP3}/acknowledge`);
    assertEq('Acknowledge returns 200', 200, r.status);
    assertEq('Charlie is now active', 'active', r.data?.status);

    const r2 = await GET(`/applications/${APP3}/status`);
    assertEq('Charlie status confirmed active', 'active', r2.data?.status);
    assertEq('Charlie acknowledge_deadline cleared', null, r2.data?.acknowledge_deadline);
  }

  // ─── 11. Promotion on Reject ──────────────────────────────────────────────
  section(11, 'Promotion on Reject — Reject Bob (Active → Rejected)');
  console.log('  \x1b[36mDiana (now waitlist #1) should auto-promote\x1b[0m');
  {
    const r = await POST(`/applications/${APP2}/reject`);
    assertEq('Reject Bob returns 200', 200, r.status);
    assertEq('Bob new status is rejected', 'rejected', r.data?.newStatus);

    const r2 = await GET(`/applications/${APP4}/status`);
    assertEq('Diana auto-promoted to pending_response', 'pending_response', r2.data?.status);
    assert('Diana has acknowledge deadline', !!r2.data?.acknowledge_deadline);
  }

  // ─── 12. Withdraw from Pending ────────────────────────────────────────────
  section(12, 'Withdraw from Pending — Diana Withdraws');
  console.log('  \x1b[36mEve (waitlist) should auto-promote\x1b[0m');
  {
    const r = await POST(`/applications/${APP4}/withdraw`);
    assertEq('Withdraw Diana returns 200', 200, r.status);
    assertEq('Diana new status is withdrawn', 'withdrawn', r.data?.newStatus);

    const r2 = await GET(`/applications/${APP5}/status`);
    assertEq('Eve auto-promoted to pending_response', 'pending_response', r2.data?.status);
    assert('Eve has acknowledge deadline', !!r2.data?.acknowledge_deadline);
  }

  // ─── 13. Terminal Status Guards ───────────────────────────────────────────
  section(13, 'Terminal Status Guards');
  {
    const r1 = await POST(`/applications/${APP1}/hire`);
    assertEq('Cannot hire already-hired returns 400', 400, r1.status);

    const r2 = await POST(`/applications/${APP2}/reject`);
    assertEq('Cannot reject already-rejected returns 400', 400, r2.status);

    const r3 = await POST(`/applications/${APP1}/acknowledge`);
    assertEq('Cannot ack non-pending returns 400', 400, r3.status);

    const r4 = await POST(`/applications/${APP4}/withdraw`);
    assertEq('Cannot withdraw already-withdrawn returns 400', 400, r4.status);

    // Edge: try to reject a waitlisted applicant (should it work? it exits pipeline)
    // Eve is pending_response, try double ack won't work after she acks
  }

  // ─── 14. Audit Trail — Application Level ──────────────────────────────────
  section(14, 'Audit Trail — Application Level');
  {
    // Alice: application_received → hired = 2 entries
    const r1 = await GET(`/applications/${APP1}/audit-log`);
    assertEq('Get Alice audit log returns 200', 200, r1.status);
    assertEq('Alice has 2 audit entries', 2, r1.data?.length);
    assertEq('Alice first event is application_received', 'application_received', r1.data?.[0]?.event_type);
    assertEq('Alice second event is hired', 'hired', r1.data?.[1]?.event_type);

    // Charlie: application_received → promoted → acknowledged = 3 entries
    const r2 = await GET(`/applications/${APP3}/audit-log`);
    assertEq('Charlie has 3 audit entries', 3, r2.data?.length);
    assertEq('Charlie first event is application_received', 'application_received', r2.data?.[0]?.event_type);
    assertEq('Charlie second event is promoted', 'promoted', r2.data?.[1]?.event_type);
    assertEq('Charlie third event is acknowledged', 'acknowledged', r2.data?.[2]?.event_type);

    // Diana: application_received → promoted → withdrawn = 3 entries
    const r3 = await GET(`/applications/${APP4}/audit-log`);
    assertEq('Diana has 3 audit entries', 3, r3.data?.length);
    assertEq('Diana last event is withdrawn', 'withdrawn', r3.data?.[2]?.event_type);

    // Verify audit metadata contains promotion details
    const charliePromoted = r2.data?.[1];
    assertEq('Charlie promoted old_status is waitlisted', 'waitlisted', charliePromoted?.old_status);
    assertEq('Charlie promoted new_status is pending_response', 'pending_response', charliePromoted?.new_status);
    assert('Charlie promoted metadata has deadline', !!charliePromoted?.metadata?.acknowledge_deadline);
  }

  // ─── 15. Audit Trail — Job Level ──────────────────────────────────────────
  section(15, 'Audit Trail — Job Level');
  {
    const r = await GET(`/jobs/${JOB_ID}/audit-log`);
    assertEq('Get job audit log returns 200', 200, r.status);
    // 5 received + 1 hired + 1 promote(Charlie) + 1 ack(Charlie) + 1 rejected(Bob) + 1 promote(Diana) + 1 withdrawn(Diana) + 1 promote(Eve) = 12
    assertGte('Job audit log has >= 10 entries', r.data?.length, 10);
    console.log(`  \x1b[36mJob audit log has ${r.data?.length} entries\x1b[0m`);
  }

  // ─── 16. Paused Job Blocks Applications ───────────────────────────────────
  section(16, 'Job Status Management — Paused/Closed Job Blocks Applications');
  {
    const rCreate = await POST('/jobs', {
      company_id: COMPANY_ID,
      title: 'Paused Role',
      active_capacity: 5,
    });
    const pausedJobId = rCreate.data?.id;

    const rPause = await PATCH(`/jobs/${pausedJobId}`, { status: 'paused' });
    assertEq('Job status updated to paused', 'paused', rPause.data?.status);

    const rApply = await POST(`/jobs/${pausedJobId}/apply`, { applicant_name: 'Frank', applicant_email: 'frank@test.com' });
    assertEq('Cannot apply to paused job returns 400', 400, rApply.status);

    const rClose = await PATCH(`/jobs/${pausedJobId}`, { status: 'closed' });
    assertEq('Job status updated to closed', 'closed', rClose.data?.status);

    const rApply2 = await POST(`/jobs/${pausedJobId}/apply`, { applicant_name: 'Frank', applicant_email: 'frank@test.com' });
    assertEq('Cannot apply to closed job returns 400', 400, rApply2.status);
  }

  // ─── 17. Input Validation ─────────────────────────────────────────────────
  section(17, 'Input Validation');
  {
    const r1 = await POST(`/jobs/${JOB_ID}/apply`, { applicant_name: 'Bad', applicant_email: 'not-an-email' });
    assertEq('Invalid email returns 400', 400, r1.status);

    const r2 = await POST(`/jobs/${JOB_ID}/apply`, { applicant_email: 'ok@test.com' });
    assertEq('Missing name returns 400', 400, r2.status);

    const r3 = await POST('/jobs/00000000-0000-0000-0000-000000000000/apply', { applicant_name: 'Ghost', applicant_email: 'ghost@test.com' });
    assertEq('Apply to non-existent job returns 404', 404, r3.status);

    const r4 = await GET('/applications/00000000-0000-0000-0000-000000000000/status');
    assertEq('Get non-existent application returns 404', 404, r4.status);

    const r5 = await GET('/applications/not-a-uuid/status');
    assertEq('Invalid application UUID returns 400', 400, r5.status);

    const r6 = await PATCH(`/jobs/${JOB_ID}`, {});
    assertEq('Update job with no fields returns 400', 400, r6.status);

    const r7 = await PATCH(`/jobs/${JOB_ID}`, { status: 'invalid_status' });
    assertEq('Invalid job status returns 400', 400, r7.status);
  }

  // ─── 18. Capacity Edge — Promote fills exact capacity ─────────────────────
  section(18, 'Pipeline Final State Verification');
  {
    const r = await GET(`/jobs/${JOB_ID}/pipeline`);
    // Charlie=active, Eve=pending_response → active_count=2 (capacity=2)
    // Alice=hired, Bob=rejected, Diana=withdrawn → terminal_count=3
    // Waitlist should be empty (all promoted)
    assertEq('Final active count is 2', 2, r.data?.stats?.active_count);
    assertEq('Final waitlisted count is 0', 0, r.data?.stats?.waitlisted_count);
    assertEq('Final terminal count is 3', 3, r.data?.stats?.terminal_count);
    assertEq('Total is 5', 5, r.data?.stats?.total);
  }

  // ═══════════════════════════════════════════════════════════════════════════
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
  process.exit(2);
});
