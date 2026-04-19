/**
 * Test helpers — shared auth, HTTP, and assertion utilities.
 */
const { Pool } = require('pg');

const BASE = 'http://localhost:3000/api';
const DB_URL = 'postgres://ats_user:ats_password@localhost:5433/ats_pipeline';

let pass = 0, fail = 0, total = 0;

function assert(label, condition) {
  total++;
  if (condition) { console.log(`  \x1b[32m✓\x1b[0m ${label}`); pass++; }
  else { console.log(`  \x1b[31m✗\x1b[0m ${label}`); fail++; }
}

function assertEq(label, expected, actual) {
  total++;
  if (expected === actual) { console.log(`  \x1b[32m✓\x1b[0m ${label}`); pass++; }
  else {
    console.log(`  \x1b[31m✗\x1b[0m ${label}`);
    console.log(`    \x1b[31mExpected: ${JSON.stringify(expected)}\x1b[0m`);
    console.log(`    \x1b[31mActual:   ${JSON.stringify(actual)}\x1b[0m`);
    fail++;
  }
}

function assertGte(label, value, min) {
  total++;
  if (value >= min) { console.log(`  \x1b[32m✓\x1b[0m ${label} (${value} >= ${min})`); pass++; }
  else { console.log(`  \x1b[31m✗\x1b[0m ${label} (${value} < ${min})`); fail++; }
}

function section(num, title) {
  console.log(`\n\x1b[1m\x1b[33m[${num}] ${title}\x1b[0m`);
}

function getResults() { return { pass, fail, total }; }
function resetResults() { pass = 0; fail = 0; total = 0; }

async function req(method, path, body = null, token = null) {
  const opts = { method, headers: { 'Content-Type': 'application/json' } };
  if (token) opts.headers['Authorization'] = `Bearer ${token}`;
  if (body) opts.body = JSON.stringify(body);
  const res = await fetch(`${BASE}${path}`, opts);
  let data;
  try { data = await res.json(); } catch { data = null; }
  return { status: res.status, data };
}

const GET = (path, token) => req('GET', path, null, token);
const POST = (path, body, token) => req('POST', path, body, token);
const PATCH = (path, body, token) => req('PATCH', path, body, token);

/** Register a user and return { token, user } */
async function registerUser(email, password, name, role = 'user', companyId = null) {
  const body = { email, password, name, role };
  if (companyId) body.company_id = companyId;
  const r = await POST('/auth/register', body);
  return { token: r.data?.token, user: r.data?.user, status: r.status, data: r.data };
}

/** Login and return token */
async function loginUser(email, password) {
  const r = await POST('/auth/login', { email, password });
  return { token: r.data?.token, user: r.data?.user, status: r.status, data: r.data };
}

function createPool() {
  return new Pool({ connectionString: DB_URL });
}

function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

function printResults(suiteName) {
  const { pass, fail, total } = getResults();
  console.log('\n\x1b[1m\x1b[36m═══════════════════════════════════════════════════════════════\x1b[0m');
  if (fail === 0) {
    console.log(`\x1b[1m\x1b[32m   ✓ ${suiteName}: ALL PASSED ${pass}/${total}\x1b[0m`);
  } else {
    console.log(`\x1b[1m\x1b[31m   ${suiteName}: ${pass}/${total} passed, ${fail} FAILED\x1b[0m`);
  }
  console.log('\x1b[1m\x1b[36m═══════════════════════════════════════════════════════════════\x1b[0m\n');
  return fail;
}

module.exports = {
  assert, assertEq, assertGte, section, getResults, resetResults,
  GET, POST, PATCH, req, registerUser, loginUser,
  createPool, sleep, printResults, BASE, DB_URL,
};
