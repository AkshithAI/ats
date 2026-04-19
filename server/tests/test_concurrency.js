/**
 * ATS Pipeline — Concurrency & Decay Tests (Authenticated)
 * Run: node tests/test_concurrency.js
 */
const h = require('./helpers');
const TS = Date.now();

async function run() {
  console.log('\n\x1b[1m\x1b[36m═══ Concurrency & Decay Tests ═══\x1b[0m\n');

  const pool = h.createPool();

  // Setup admin
  h.section(0, 'Setup');
  const admin = await h.registerUser(`cadmin_${TS}@test.com`, 'password123', 'CAdmin', 'admin');
  h.assertEq('Admin registered', 201, admin.status);
  const ADMIN = admin.token;

  const cc = await h.POST('/companies', { name: 'ConcurrCo' }, ADMIN);
  const CID = cc.data?.id;

  // ──── 1. Race Condition (cap=1, 10 simultaneous) ────
  h.section(1, 'Concurrent Last-Slot Race (cap=1, 10 applicants)');
  {
    const j = await h.POST('/jobs', { company_id: CID, title: 'Race1', active_capacity: 1, decay_window_hours: 72 }, ADMIN);
    const jid = j.data.id;

    const promises = [];
    for (let i = 0; i < 10; i++) {
      promises.push(h.POST(`/jobs/${jid}/apply`, {
        applicant_name: `R${i}`, applicant_email: `r${i}_${TS}@t.com`
      }, ADMIN));
    }
    const results = await Promise.all(promises);
    const ok = results.filter(r => r.status === 201);
    const active = ok.filter(r => r.data?.status === 'active');
    const wl = ok.filter(r => r.data?.status === 'waitlisted');

    h.assertEq('All 10 succeeded', 10, ok.length);
    h.assertEq('Exactly 1 active', 1, active.length);
    h.assertEq('Exactly 9 waitlisted', 9, wl.length);

    const positions = wl.map(r => r.data.waitlist_position).sort((a, b) => a - b);
    h.assertEq('Unique positions', 9, new Set(positions).size);
    h.assertEq('First pos 1', 1, positions[0]);
    h.assertEq('Last pos 9', 9, positions[8]);
  }

  // ──── 2. Race (cap=3, 20 simultaneous) ────
  h.section(2, 'Concurrent Race (cap=3, 20 applicants)');
  {
    const j = await h.POST('/jobs', { company_id: CID, title: 'Race2', active_capacity: 3, decay_window_hours: 72 }, ADMIN);
    const jid = j.data.id;

    const promises = [];
    for (let i = 0; i < 20; i++) {
      promises.push(h.POST(`/jobs/${jid}/apply`, {
        applicant_name: `S${i}`, applicant_email: `s${i}_${TS}@t.com`
      }, ADMIN));
    }
    const results = await Promise.all(promises);
    const ok = results.filter(r => r.status === 201);
    h.assertEq('All 20 succeeded', 20, ok.length);
    h.assertEq('3 active', 3, ok.filter(r => r.data?.status === 'active').length);
    h.assertEq('17 waitlisted', 17, ok.filter(r => r.data?.status === 'waitlisted').length);
  }

  // ──── 3. Decay Sweep ────
  h.section(3, 'Decay Sweep — pending_response decays to waitlist');
  {
    const j = await h.POST('/jobs', { company_id: CID, title: 'Decay', active_capacity: 1, decay_window_hours: 1, max_decay_count: 3 }, ADMIN);
    const jid = j.data.id;

    const appA = await h.POST(`/jobs/${jid}/apply`, { applicant_name: 'DA', applicant_email: `da_${TS}@t.com` }, ADMIN);
    const appB = await h.POST(`/jobs/${jid}/apply`, { applicant_name: 'DB', applicant_email: `db_${TS}@t.com` }, ADMIN);
    const appC = await h.POST(`/jobs/${jid}/apply`, { applicant_name: 'DC', applicant_email: `dc_${TS}@t.com` }, ADMIN);

    h.assertEq('DA active', 'active', appA.data.status);
    h.assertEq('DB waitlisted', 'waitlisted', appB.data.status);

    // Hire A → B promoted
    await h.POST(`/applications/${appA.data.id}/hire`, {}, ADMIN);

    // Register DB user to check status
    const dbUser = await h.registerUser(`db_${TS}@t.com`, 'password123', 'DB', 'user');
    const bSt = await h.GET(`/applications/${appB.data.id}/status`, dbUser.token);
    h.assertEq('DB pending_response', 'pending_response', bSt.data.status);

    // Expire B's deadline
    await pool.query(`UPDATE applications SET acknowledge_deadline = NOW() - INTERVAL '1 minute' WHERE id = $1`, [appB.data.id]);

    console.log('  \x1b[36mWaiting for decay sweep (up to 70s)...\x1b[0m');
    let decayed = false;
    for (let i = 0; i < 14; i++) {
      await h.sleep(5000);
      const check = await h.GET(`/applications/${appB.data.id}/status`, dbUser.token);
      if (check.data.status !== 'pending_response') {
        decayed = true;
        h.assertEq('DB decayed to waitlisted', 'waitlisted', check.data.status);
        h.assertEq('Decay count 1', 1, check.data.decay_count);

        // C should be promoted
        const dcUser = await h.registerUser(`dc_${TS}@t.com`, 'password123', 'DC', 'user');
        const cSt = await h.GET(`/applications/${appC.data.id}/status`, dcUser.token);
        h.assertEq('DC promoted', 'pending_response', cSt.data.status);

        // Verify decay audit
        const bAudit = await h.GET(`/applications/${appB.data.id}/audit-log`, ADMIN);
        const de = bAudit.data.find(e => e.event_type === 'decayed');
        h.assert('Decay audit exists', !!de);
        break;
      }
    }
    if (!decayed) { h.assert('Decay sweep ran', false); }
  }

  // ──── 4. Max Decay Auto-Withdraw ────
  h.section(4, 'Max Decay Auto-Withdraw');
  {
    const j = await h.POST('/jobs', { company_id: CID, title: 'MaxDecay', active_capacity: 1, decay_window_hours: 1, max_decay_count: 1 }, ADMIN);
    const jid = j.data.id;

    const appA = await h.POST(`/jobs/${jid}/apply`, { applicant_name: 'MA', applicant_email: `ma_${TS}@t.com` }, ADMIN);
    const appB = await h.POST(`/jobs/${jid}/apply`, { applicant_name: 'MB', applicant_email: `mb_${TS}@t.com` }, ADMIN);

    await h.POST(`/applications/${appA.data.id}/hire`, {}, ADMIN);

    const mbUser = await h.registerUser(`mb_${TS}@t.com`, 'password123', 'MB', 'user');
    await pool.query(`UPDATE applications SET acknowledge_deadline = NOW() - INTERVAL '1 minute' WHERE id = $1`, [appB.data.id]);

    console.log('  \x1b[36mWaiting for decay sweep (up to 70s)...\x1b[0m');
    let withdrawn = false;
    for (let i = 0; i < 14; i++) {
      await h.sleep(5000);
      const check = await h.GET(`/applications/${appB.data.id}/status`, mbUser.token);
      if (check.data.status === 'withdrawn') {
        withdrawn = true;
        h.assertEq('Auto-withdrawn', 'withdrawn', check.data.status);
        const audit = await h.GET(`/applications/${appB.data.id}/audit-log`, ADMIN);
        h.assert('Auto_withdrawn event', !!audit.data.find(e => e.event_type === 'auto_withdrawn'));
        break;
      }
    }
    if (!withdrawn) { h.assert('Auto-withdraw triggered', false); }
  }

  // ──── 5. Concurrent Duplicate Prevention ────
  h.section(5, 'Concurrent Duplicate Prevention');
  {
    const j = await h.POST('/jobs', { company_id: CID, title: 'DupTest', active_capacity: 5 }, ADMIN);
    const jid = j.data.id;

    const promises = [];
    for (let i = 0; i < 5; i++) {
      promises.push(h.POST(`/jobs/${jid}/apply`, {
        applicant_name: `Dup${i}`, applicant_email: `same_${TS}@t.com`
      }, ADMIN));
    }
    const results = await Promise.all(promises);
    h.assertEq('1 succeeded', 1, results.filter(r => r.status === 201).length);
    h.assertEq('4 conflicts', 4, results.filter(r => r.status === 409).length);
  }

  // ──── 6. Promotion Chain ────
  h.section(6, 'Promotion Chain');
  {
    const j = await h.POST('/jobs', { company_id: CID, title: 'Chain', active_capacity: 1 }, ADMIN);
    const jid = j.data.id;

    const apps = [];
    for (let i = 0; i < 4; i++) {
      const r = await h.POST(`/jobs/${jid}/apply`, { applicant_name: `C${i}`, applicant_email: `c${i}_${TS}@t.com` }, ADMIN);
      apps.push(r.data);
    }
    h.assertEq('C0 active', 'active', apps[0].status);

    // Register C1 user for acknowledge
    const c1User = await h.registerUser(`c1_${TS}@t.com`, 'password123', 'C1', 'user');
    const c2User = await h.registerUser(`c2_${TS}@t.com`, 'password123', 'C2', 'user');
    const c3User = await h.registerUser(`c3_${TS}@t.com`, 'password123', 'C3', 'user');

    // Hire C0 → C1 promoted
    await h.POST(`/applications/${apps[0].id}/hire`, {}, ADMIN);
    let s = await h.GET(`/applications/${apps[1].id}/status`, c1User.token);
    h.assertEq('C1 pending', 'pending_response', s.data.status);

    // Ack C1, then reject → C2 promoted
    await h.POST(`/applications/${apps[1].id}/acknowledge`, {}, c1User.token);
    await h.POST(`/applications/${apps[1].id}/reject`, {}, ADMIN);
    s = await h.GET(`/applications/${apps[2].id}/status`, c2User.token);
    h.assertEq('C2 pending', 'pending_response', s.data.status);

    // Withdraw C2 → C3 promoted
    await h.POST(`/applications/${apps[2].id}/withdraw`, {}, c2User.token);
    s = await h.GET(`/applications/${apps[3].id}/status`, c3User.token);
    h.assertEq('C3 pending', 'pending_response', s.data.status);

    const pl = await h.GET(`/jobs/${jid}/pipeline`, ADMIN);
    h.assertEq('Pipeline active 1', 1, pl.data.stats.active_count);
    h.assertEq('Pipeline wl 0', 0, pl.data.stats.waitlisted_count);
    h.assertEq('Pipeline terminal 3', 3, pl.data.stats.terminal_count);
  }

  await pool.end();
  const failures = h.printResults('Concurrency & Decay Tests');
  process.exit(failures > 0 ? 1 : 0);
}

run().catch(e => { console.error('\x1b[31mCrashed:\x1b[0m', e); process.exit(2); });
