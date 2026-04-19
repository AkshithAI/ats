/**
 * ATS Pipeline — Complete Authenticated Test Suite
 * Tests all core functionalities with JWT auth.
 *
 * Run: node tests/test_suite.js
 * Requires: server running on port 3000, PostgreSQL on port 5433
 */
const h = require('./helpers');
const TS = Date.now();

async function run() {
  console.log('\n\x1b[1m\x1b[36m═══ ATS Pipeline — Full Test Suite ═══\x1b[0m\n');

  // ──── Setup: create admin + candidate accounts ────
  h.section(0, 'Auth Setup');
  const adminReg = await h.registerUser(`admin_${TS}@test.com`, 'password123', 'Admin', 'admin');
  h.assertEq('Admin register 201', 201, adminReg.status);
  const ADMIN = adminReg.token;

  const userReg = await h.registerUser(`user_${TS}@test.com`, 'password123', 'Candidate', 'user');
  h.assertEq('User register 201', 201, userReg.status);
  const USER = userReg.token;

  // ──── 1. Health ────
  h.section(1, 'Health Check');
  const hc = await h.GET('/health');
  h.assertEq('Health 200', 200, hc.status);
  h.assertEq('Status ok', 'ok', hc.data?.status);

  // ──── 2. Company CRUD ────
  h.section(2, 'Company CRUD');
  const cc = await h.POST('/companies', { name: 'TestCo' }, ADMIN);
  h.assertEq('Create company 201', 201, cc.status);
  const CID = cc.data?.id;
  h.assert('Company has id', !!CID);

  const gc = await h.GET(`/companies/${CID}`, ADMIN);
  h.assertEq('Get company 200', 200, gc.status);
  h.assertEq('Name matches', 'TestCo', gc.data?.name);

  const cc2 = await h.POST('/companies', {}, ADMIN);
  h.assertEq('No name 400', 400, cc2.status);

  const gc2 = await h.GET('/companies/00000000-0000-0000-0000-000000000000', ADMIN);
  h.assertEq('Not found 404', 404, gc2.status);

  const gc3 = await h.GET('/companies/bad-uuid', ADMIN);
  h.assertEq('Bad UUID 400', 400, gc3.status);

  // User cannot create company
  const cc3 = await h.POST('/companies', { name: 'X' }, USER);
  h.assertEq('User cant create company 403', 403, cc3.status);

  // ──── 3. Job CRUD ────
  h.section(3, 'Job Opening CRUD');
  const jc = await h.POST('/jobs', {
    company_id: CID, title: 'Backend Eng', description: 'Node role',
    active_capacity: 2, decay_window_hours: 1, max_decay_count: 3,
  }, ADMIN);
  h.assertEq('Create job 201', 201, jc.status);
  const JID = jc.data?.id;
  h.assert('Job has id', !!JID);
  h.assertEq('Capacity 2', 2, jc.data?.active_capacity);
  h.assertEq('Status open', 'open', jc.data?.status);

  const gj = await h.GET(`/jobs/${JID}`, ADMIN);
  h.assertEq('Get job 200', 200, gj.status);

  const jc2 = await h.POST('/jobs', { company_id: CID }, ADMIN);
  h.assertEq('No title 400', 400, jc2.status);

  const jc3 = await h.POST('/jobs', { company_id: CID, title: 'X', active_capacity: -1 }, ADMIN);
  h.assertEq('Neg capacity 400', 400, jc3.status);

  const ju = await h.PATCH(`/jobs/${JID}`, { title: 'Sr Backend' }, ADMIN);
  h.assertEq('Update job 200', 200, ju.status);
  h.assertEq('Title updated', 'Sr Backend', ju.data?.title);
  await h.PATCH(`/jobs/${JID}`, { title: 'Backend Eng' }, ADMIN);

  const ju2 = await h.PATCH(`/jobs/${JID}`, {}, ADMIN);
  h.assertEq('Empty update 400', 400, ju2.status);

  const ju3 = await h.PATCH(`/jobs/${JID}`, { status: 'invalid' }, ADMIN);
  h.assertEq('Invalid status 400', 400, ju3.status);

  // User cannot create/update jobs
  const jc4 = await h.POST('/jobs', { company_id: CID, title: 'X', active_capacity: 1 }, USER);
  h.assertEq('User cant create job 403', 403, jc4.status);

  // ──── 4. Application Capacity Logic ────
  h.section(4, 'Application Capacity (cap=2, 5 applicants via admin quick-apply)');
  // Using admin quick-apply to control emails
  const a1 = await h.POST(`/jobs/${JID}/apply`, { applicant_name: 'Alice', applicant_email: `alice_${TS}@test.com` }, ADMIN);
  h.assertEq('Alice 201', 201, a1.status);
  const APP1 = a1.data?.id;
  h.assertEq('Alice active', 'active', a1.data?.status);

  const a2 = await h.POST(`/jobs/${JID}/apply`, { applicant_name: 'Bob', applicant_email: `bob_${TS}@test.com` }, ADMIN);
  h.assertEq('Bob active', 'active', a2.data?.status);
  const APP2 = a2.data?.id;

  const a3 = await h.POST(`/jobs/${JID}/apply`, { applicant_name: 'Charlie', applicant_email: `charlie_${TS}@test.com` }, ADMIN);
  h.assertEq('Charlie waitlisted', 'waitlisted', a3.data?.status);
  h.assertEq('Charlie pos 1', 1, a3.data?.waitlist_position);
  const APP3 = a3.data?.id;

  const a4 = await h.POST(`/jobs/${JID}/apply`, { applicant_name: 'Diana', applicant_email: `diana_${TS}@test.com` }, ADMIN);
  h.assertEq('Diana waitlisted', 'waitlisted', a4.data?.status);
  h.assertEq('Diana pos 2', 2, a4.data?.waitlist_position);
  const APP4 = a4.data?.id;

  const a5 = await h.POST(`/jobs/${JID}/apply`, { applicant_name: 'Eve', applicant_email: `eve_${TS}@test.com` }, ADMIN);
  h.assertEq('Eve waitlisted', 'waitlisted', a5.data?.status);
  h.assertEq('Eve pos 3', 3, a5.data?.waitlist_position);
  const APP5 = a5.data?.id;

  // ──── 5. Duplicate Prevention ────
  h.section(5, 'Duplicate Application Prevention');
  const dup = await h.POST(`/jobs/${JID}/apply`, { applicant_name: 'Dup', applicant_email: `alice_${TS}@test.com` }, ADMIN);
  h.assertEq('Duplicate 409', 409, dup.status);

  // ──── 6. Pipeline View ────
  h.section(6, 'Pipeline View');
  const pv = await h.GET(`/jobs/${JID}/pipeline`, ADMIN);
  h.assertEq('Pipeline 200', 200, pv.status);
  h.assertEq('Active count 2', 2, pv.data?.stats?.active_count);
  h.assertEq('Waitlisted count 3', 3, pv.data?.stats?.waitlisted_count);
  h.assertEq('Total 5', 5, pv.data?.stats?.total);

  // ──── 7. Application Status & Rank ────
  h.section(7, 'Application Status & Waitlist Rank');
  // Register users matching applicant emails to check status (ownership check)
  const charlieAuth = await h.registerUser(`charlie_${TS}@test.com`, 'password123', 'Charlie', 'user');
  const dianaAuth = await h.registerUser(`diana_${TS}@test.com`, 'password123', 'Diana', 'user');
  const eveAuth = await h.registerUser(`eve_${TS}@test.com`, 'password123', 'Eve', 'user');
  const aliceAuth = await h.registerUser(`alice_${TS}@test.com`, 'password123', 'Alice', 'user');
  const bobAuth = await h.registerUser(`bob_${TS}@test.com`, 'password123', 'Bob', 'user');

  const cs = await h.GET(`/applications/${APP3}/status`, charlieAuth.token);
  h.assertEq('Charlie status waitlisted', 'waitlisted', cs.data?.status);
  h.assertEq('Charlie rank 1', 1, cs.data?.queue_rank);

  const ds = await h.GET(`/applications/${APP4}/status`, dianaAuth.token);
  h.assertEq('Diana rank 2', 2, ds.data?.queue_rank);

  const es = await h.GET(`/applications/${APP5}/status`, eveAuth.token);
  h.assertEq('Eve rank 3', 3, es.data?.queue_rank);

  // ──── 8. Unauthenticated Access Blocked ────
  h.section(8, 'Auth Guards');
  const noAuth = await h.GET(`/jobs/${JID}`);
  h.assertEq('No token 401', 401, noAuth.status);

  const badToken = await h.GET(`/jobs/${JID}`, 'invalid-token');
  h.assertEq('Bad token 401', 401, badToken.status);

  // ──── 9. Hire Alice → Auto-promote Charlie ────
  h.section(9, 'Hire Alice → Auto-promote Charlie');
  const hire1 = await h.POST(`/applications/${APP1}/hire`, {}, ADMIN);
  h.assertEq('Hire 200', 200, hire1.status);
  h.assertEq('Prev active', 'active', hire1.data?.previousStatus);
  h.assertEq('New hired', 'hired', hire1.data?.newStatus);

  const cs2 = await h.GET(`/applications/${APP3}/status`, charlieAuth.token);
  h.assertEq('Charlie pending_response', 'pending_response', cs2.data?.status);
  h.assert('Charlie has deadline', !!cs2.data?.acknowledge_deadline);

  // ──── 10. Acknowledge Promotion ────
  h.section(10, 'Charlie Acknowledges');
  const ack = await h.POST(`/applications/${APP3}/acknowledge`, {}, charlieAuth.token);
  h.assertEq('Ack 200', 200, ack.status);
  h.assertEq('Charlie active', 'active', ack.data?.status);

  // ──── 11. Reject Bob → Promote Diana ────
  h.section(11, 'Reject Bob → Promote Diana');
  const rej = await h.POST(`/applications/${APP2}/reject`, {}, ADMIN);
  h.assertEq('Reject 200', 200, rej.status);

  const ds2 = await h.GET(`/applications/${APP4}/status`, dianaAuth.token);
  h.assertEq('Diana pending_response', 'pending_response', ds2.data?.status);

  // ──── 12. Diana Withdraws → Promote Eve ────
  h.section(12, 'Diana Withdraws → Promote Eve');
  const wd = await h.POST(`/applications/${APP4}/withdraw`, {}, dianaAuth.token);
  h.assertEq('Withdraw 200', 200, wd.status);

  const es2 = await h.GET(`/applications/${APP5}/status`, eveAuth.token);
  h.assertEq('Eve pending_response', 'pending_response', es2.data?.status);

  // ──── 13. Terminal Status Guards ────
  h.section(13, 'Terminal Status Guards');
  const tg1 = await h.POST(`/applications/${APP1}/hire`, {}, ADMIN);
  h.assertEq('Re-hire 400', 400, tg1.status);

  const tg2 = await h.POST(`/applications/${APP2}/reject`, {}, ADMIN);
  h.assertEq('Re-reject 400', 400, tg2.status);

  const tg3 = await h.POST(`/applications/${APP1}/acknowledge`, {}, aliceAuth.token);
  h.assertEq('Ack non-pending 400', 400, tg3.status);

  const tg4 = await h.POST(`/applications/${APP4}/withdraw`, {}, dianaAuth.token);
  h.assertEq('Re-withdraw 400', 400, tg4.status);

  // ──── 14. Audit Trail — Application Level ────
  h.section(14, 'Audit Trail — Application');
  const al1 = await h.GET(`/applications/${APP1}/audit-log`, ADMIN);
  h.assertEq('Alice audit 200', 200, al1.status);
  h.assertEq('Alice 2 events', 2, al1.data?.length);
  h.assertEq('First: received', 'application_received', al1.data?.[0]?.event_type);
  h.assertEq('Second: hired', 'hired', al1.data?.[1]?.event_type);

  const al2 = await h.GET(`/applications/${APP3}/audit-log`, ADMIN);
  h.assertEq('Charlie 3 events', 3, al2.data?.length);
  h.assertEq('Charlie promoted', 'promoted', al2.data?.[1]?.event_type);
  h.assertEq('Charlie acknowledged', 'acknowledged', al2.data?.[2]?.event_type);

  // ──── 15. Audit Trail — Job Level ────
  h.section(15, 'Audit Trail — Job');
  const jal = await h.GET(`/jobs/${JID}/audit-log`, ADMIN);
  h.assertEq('Job audit 200', 200, jal.status);
  h.assertGte('Job audit >= 10', jal.data?.length, 10);

  // ──── 16. Paused/Closed Job Blocks ────
  h.section(16, 'Paused/Closed Job Blocks Applications');
  const pj = await h.POST('/jobs', { company_id: CID, title: 'Paused Role', active_capacity: 5 }, ADMIN);
  const PJI = pj.data?.id;

  await h.PATCH(`/jobs/${PJI}`, { status: 'paused' }, ADMIN);
  const pa = await h.POST(`/jobs/${PJI}/apply`, { applicant_name: 'F', applicant_email: `f_${TS}@t.com` }, ADMIN);
  h.assertEq('Paused blocks 400', 400, pa.status);

  await h.PATCH(`/jobs/${PJI}`, { status: 'closed' }, ADMIN);
  const ca = await h.POST(`/jobs/${PJI}/apply`, { applicant_name: 'F', applicant_email: `f_${TS}@t.com` }, ADMIN);
  h.assertEq('Closed blocks 400', 400, ca.status);

  // ──── 17. Input Validation ────
  h.section(17, 'Input Validation');
  const iv1 = await h.POST(`/jobs/${JID}/apply`, { applicant_name: 'X', applicant_email: 'bad' }, ADMIN);
  h.assertEq('Bad email 400', 400, iv1.status);

  const iv2 = await h.POST(`/jobs/${JID}/apply`, { applicant_email: 'ok@t.com' }, ADMIN);
  h.assertEq('No name 400', 400, iv2.status);

  const iv3 = await h.POST('/jobs/00000000-0000-0000-0000-000000000000/apply',
    { applicant_name: 'G', applicant_email: `g_${TS}@t.com` }, ADMIN);
  h.assertEq('Non-existent job 404', 404, iv3.status);

  // ──── 18. Final Pipeline State ────
  h.section(18, 'Final Pipeline State');
  const fp = await h.GET(`/jobs/${JID}/pipeline`, ADMIN);
  h.assertEq('Final active 2', 2, fp.data?.stats?.active_count);
  h.assertEq('Final waitlisted 0', 0, fp.data?.stats?.waitlisted_count);
  h.assertEq('Final terminal 3', 3, fp.data?.stats?.terminal_count);

  // ──── 19. Auth — Registration & Login ────
  h.section(19, 'Auth Registration & Login');
  const lr = await h.loginUser(`admin_${TS}@test.com`, 'password123');
  h.assertEq('Login 200', 200, lr.status);
  h.assert('Login returns token', !!lr.token);

  const badLogin = await h.loginUser(`admin_${TS}@test.com`, 'wrong');
  h.assertEq('Bad password 401', 401, badLogin.status);

  const noUser = await h.loginUser('nope@test.com', 'x');
  h.assertEq('Unknown user 401', 401, noUser.status);

  const dupReg = await h.registerUser(`admin_${TS}@test.com`, 'password123', 'Dup', 'admin');
  h.assertEq('Dup register 409', 409, dupReg.status);

  const shortPw = await h.registerUser(`short_${TS}@test.com`, '123', 'S', 'user');
  h.assertEq('Short password 400', 400, shortPw.status);

  const me = await h.GET('/auth/me', ADMIN);
  h.assertEq('Profile 200', 200, me.status);
  h.assertEq('Profile email', `admin_${TS}@test.com`, me.data?.email);

  // ──── 20. Ownership Enforcement ────
  h.section(20, 'Ownership Enforcement');
  // Eve tries to view Alice's status
  const own1 = await h.GET(`/applications/${APP1}/status`, eveAuth.token);
  h.assertEq('Cross-user status 403', 403, own1.status);

  // ──── 21. Company Jobs Listing ────
  h.section(21, 'Company Jobs');
  const cj = await h.GET(`/companies/${CID}/jobs`, ADMIN);
  h.assertEq('Company jobs 200', 200, cj.status);
  h.assert('Has jobs', Array.isArray(cj.data) && cj.data.length >= 1);

  // ──── 22. My Applications (candidate view) ────
  h.section(22, 'My Applications');
  const my = await h.GET('/applications/my', aliceAuth.token);
  h.assertEq('My apps 200', 200, my.status);
  h.assert('Alice has apps', Array.isArray(my.data) && my.data.length >= 1);

  // ──── Print Results ────
  const failures = h.printResults('Complete Test Suite');
  process.exit(failures > 0 ? 1 : 0);
}

run().catch(e => { console.error('\x1b[31mCrashed:\x1b[0m', e); process.exit(2); });
