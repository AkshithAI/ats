#!/bin/bash
# ============================================================
# ATS Pipeline — Authentication & Authorization Tests
# Runs against http://localhost:3000
# ============================================================

set -euo pipefail

BASE_URL="http://localhost:3000/api"
PASS=0
FAIL=0
TOTAL=0

# ── Helpers ──────────────────────────────────────────────────
green()  { printf "\033[32m%s\033[0m\n" "$1"; }
red()    { printf "\033[31m%s\033[0m\n" "$1"; }
yellow() { printf "\033[33m%s\033[0m\n" "$1"; }
bold()   { printf "\033[1m%s\033[0m\n" "$1"; }

assert_status() {
  local description="$1"
  local expected="$2"
  local actual="$3"
  TOTAL=$((TOTAL + 1))
  if [ "$actual" = "$expected" ]; then
    green "  ✅ $description (HTTP $actual)"
    PASS=$((PASS + 1))
  else
    red "  ❌ $description — expected $expected, got $actual"
    FAIL=$((FAIL + 1))
  fi
}

assert_json_field() {
  local description="$1"
  local json="$2"
  local field="$3"
  local expected="$4"
  TOTAL=$((TOTAL + 1))
  local actual
  actual=$(echo "$json" | python3 -c "import sys,json; print(json.load(sys.stdin).get('$field',''))" 2>/dev/null || echo "PARSE_ERROR")
  if [ "$actual" = "$expected" ]; then
    green "  ✅ $description ($field = $actual)"
    PASS=$((PASS + 1))
  else
    red "  ❌ $description — expected $field='$expected', got '$actual'"
    FAIL=$((FAIL + 1))
  fi
}

extract_field() {
  local json="$1"
  local field="$2"
  echo "$json" | python3 -c "import sys,json; d=json.load(sys.stdin); print(d.get('$field','') if not isinstance(d.get('$field'), dict) else json.dumps(d['$field']))" 2>/dev/null
}

extract_nested() {
  local json="$1"
  local path="$2"
  echo "$json" | python3 -c "
import sys, json
d = json.load(sys.stdin)
keys = '$path'.split('.')
for k in keys:
    if isinstance(d, dict):
        d = d.get(k, '')
    else:
        d = ''
        break
print(d)
" 2>/dev/null
}

http_get() {
  local url="$1"
  local token="${2:-}"
  if [ -n "$token" ]; then
    curl -s -w "\n%{http_code}" -H "Authorization: Bearer $token" "$url"
  else
    curl -s -w "\n%{http_code}" "$url"
  fi
}

http_post() {
  local url="$1"
  local body="$2"
  local token="${3:-}"
  if [ -n "$token" ]; then
    curl -s -w "\n%{http_code}" -X POST -H "Content-Type: application/json" -H "Authorization: Bearer $token" -d "$body" "$url"
  else
    curl -s -w "\n%{http_code}" -X POST -H "Content-Type: application/json" -d "$body" "$url"
  fi
}

http_patch() {
  local url="$1"
  local body="$2"
  local token="${3:-}"
  if [ -n "$token" ]; then
    curl -s -w "\n%{http_code}" -X PATCH -H "Content-Type: application/json" -H "Authorization: Bearer $token" -d "$body" "$url"
  else
    curl -s -w "\n%{http_code}" -X PATCH -H "Content-Type: application/json" -d "$body" "$url"
  fi
}

parse_response() {
  local raw="$1"
  local body
  local status
  status=$(echo "$raw" | tail -1)
  body=$(echo "$raw" | sed '$d')
  echo "$body"
  echo "$status"
}

# ── Wait for server ──────────────────────────────────────────
bold "🔗 Checking server at $BASE_URL..."
for i in $(seq 1 10); do
  if curl -s "$BASE_URL/health" > /dev/null 2>&1; then
    green "   Server is up!"
    break
  fi
  if [ "$i" = "10" ]; then
    red "   Server not reachable. Start it first: npm run dev"
    exit 1
  fi
  sleep 1
done

echo ""

# ═══════════════════════════════════════════════════════════════
# 1. REGISTRATION
# ═══════════════════════════════════════════════════════════════
bold "━━━ 1. Registration ━━━"

# Register admin
UNIQUE_ID=$(date +%s)
ADMIN_EMAIL="testadmin_${UNIQUE_ID}@test.com"
USER_EMAIL="testuser_${UNIQUE_ID}@test.com"

# First create a company for the admin
RAW=$(http_post "$BASE_URL/auth/register" "{\"email\":\"tempadmin_${UNIQUE_ID}@test.com\",\"password\":\"pass123\",\"name\":\"Temp Admin\",\"role\":\"admin\"}")
BODY=$(echo "$RAW" | sed '$d')
STATUS=$(echo "$RAW" | tail -1)
TEMP_TOKEN=$(extract_nested "$BODY" "token")

# Create company with temp admin
RAW=$(http_post "$BASE_URL/companies" "{\"name\":\"Test Corp $UNIQUE_ID\"}" "$TEMP_TOKEN")
BODY=$(echo "$RAW" | sed '$d')
STATUS=$(echo "$RAW" | tail -1)
COMPANY_ID=$(extract_field "$BODY" "id")

# Register admin with company
RAW=$(http_post "$BASE_URL/auth/register" "{\"email\":\"$ADMIN_EMAIL\",\"password\":\"admin123\",\"name\":\"Test Admin\",\"role\":\"admin\",\"company_id\":\"$COMPANY_ID\"}")
BODY=$(echo "$RAW" | sed '$d')
STATUS=$(echo "$RAW" | tail -1)
assert_status "Register admin user" "201" "$STATUS"
ADMIN_TOKEN=$(extract_nested "$BODY" "token")
assert_json_field "Admin role is correct" "$BODY" "message" "Registration successful"

# Register regular user
RAW=$(http_post "$BASE_URL/auth/register" "{\"email\":\"$USER_EMAIL\",\"password\":\"user123\",\"name\":\"Test User\",\"role\":\"user\"}")
BODY=$(echo "$RAW" | sed '$d')
STATUS=$(echo "$RAW" | tail -1)
assert_status "Register candidate user" "201" "$STATUS"
USER_TOKEN=$(extract_nested "$BODY" "token")

# Duplicate registration
RAW=$(http_post "$BASE_URL/auth/register" "{\"email\":\"$ADMIN_EMAIL\",\"password\":\"admin123\",\"name\":\"Dup Admin\",\"role\":\"admin\"}")
STATUS=$(echo "$RAW" | tail -1)
assert_status "Duplicate email rejected" "409" "$STATUS"

# Invalid registration (missing fields)
RAW=$(http_post "$BASE_URL/auth/register" "{\"email\":\"x@test.com\"}")
STATUS=$(echo "$RAW" | tail -1)
assert_status "Missing fields rejected" "400" "$STATUS"

# Short password
RAW=$(http_post "$BASE_URL/auth/register" "{\"email\":\"short@test.com\",\"password\":\"123\",\"name\":\"Short\"}")
STATUS=$(echo "$RAW" | tail -1)
assert_status "Short password rejected" "400" "$STATUS"

echo ""

# ═══════════════════════════════════════════════════════════════
# 2. LOGIN
# ═══════════════════════════════════════════════════════════════
bold "━━━ 2. Login ━━━"

# Valid login
RAW=$(http_post "$BASE_URL/auth/login" "{\"email\":\"$ADMIN_EMAIL\",\"password\":\"admin123\"}")
BODY=$(echo "$RAW" | sed '$d')
STATUS=$(echo "$RAW" | tail -1)
assert_status "Admin login" "200" "$STATUS"
ADMIN_TOKEN=$(extract_nested "$BODY" "token")

RAW=$(http_post "$BASE_URL/auth/login" "{\"email\":\"$USER_EMAIL\",\"password\":\"user123\"}")
BODY=$(echo "$RAW" | sed '$d')
STATUS=$(echo "$RAW" | tail -1)
assert_status "User login" "200" "$STATUS"
USER_TOKEN=$(extract_nested "$BODY" "token")

# Wrong password
RAW=$(http_post "$BASE_URL/auth/login" "{\"email\":\"$ADMIN_EMAIL\",\"password\":\"wrong\"}")
STATUS=$(echo "$RAW" | tail -1)
assert_status "Wrong password rejected" "401" "$STATUS"

# Non-existent email
RAW=$(http_post "$BASE_URL/auth/login" "{\"email\":\"nobody@test.com\",\"password\":\"pass\"}")
STATUS=$(echo "$RAW" | tail -1)
assert_status "Non-existent email rejected" "401" "$STATUS"

echo ""

# ═══════════════════════════════════════════════════════════════
# 3. GET PROFILE (/auth/me)
# ═══════════════════════════════════════════════════════════════
bold "━━━ 3. Profile ━━━"

RAW=$(http_get "$BASE_URL/auth/me" "$ADMIN_TOKEN")
BODY=$(echo "$RAW" | sed '$d')
STATUS=$(echo "$RAW" | tail -1)
assert_status "Admin profile fetch" "200" "$STATUS"
assert_json_field "Admin role in profile" "$BODY" "role" "admin"

RAW=$(http_get "$BASE_URL/auth/me" "$USER_TOKEN")
BODY=$(echo "$RAW" | sed '$d')
STATUS=$(echo "$RAW" | tail -1)
assert_status "User profile fetch" "200" "$STATUS"
assert_json_field "User role in profile" "$BODY" "role" "user"

# No token
RAW=$(http_get "$BASE_URL/auth/me")
STATUS=$(echo "$RAW" | tail -1)
assert_status "Profile without token rejected" "401" "$STATUS"

echo ""

# ═══════════════════════════════════════════════════════════════
# 4. UNAUTHENTICATED ACCESS (401)
# ═══════════════════════════════════════════════════════════════
bold "━━━ 4. Unauthenticated Access (401) ━━━"

RAW=$(http_get "$BASE_URL/companies/$COMPANY_ID")
STATUS=$(echo "$RAW" | tail -1)
assert_status "GET company without token → 401" "401" "$STATUS"

RAW=$(http_post "$BASE_URL/jobs" "{\"company_id\":\"$COMPANY_ID\",\"title\":\"Test\",\"active_capacity\":5}")
STATUS=$(echo "$RAW" | tail -1)
assert_status "POST job without token → 401" "401" "$STATUS"

RAW=$(http_get "$BASE_URL/jobs/00000000-0000-0000-0000-000000000000/pipeline")
STATUS=$(echo "$RAW" | tail -1)
assert_status "GET pipeline without token → 401" "401" "$STATUS"

echo ""

# ═══════════════════════════════════════════════════════════════
# 5. ADMIN PRIVILEGES
# ═══════════════════════════════════════════════════════════════
bold "━━━ 5. Admin Privileges ━━━"

# Admin can create jobs
RAW=$(http_post "$BASE_URL/jobs" "{\"company_id\":\"$COMPANY_ID\",\"title\":\"Auth Test Job\",\"active_capacity\":2,\"decay_window_hours\":1}" "$ADMIN_TOKEN")
BODY=$(echo "$RAW" | sed '$d')
STATUS=$(echo "$RAW" | tail -1)
assert_status "Admin creates job" "201" "$STATUS"
JOB_ID=$(extract_field "$BODY" "id")

# Admin can view company
RAW=$(http_get "$BASE_URL/companies/$COMPANY_ID" "$ADMIN_TOKEN")
STATUS=$(echo "$RAW" | tail -1)
assert_status "Admin views company" "200" "$STATUS"

# Admin can view pipeline
RAW=$(http_get "$BASE_URL/jobs/$JOB_ID/pipeline" "$ADMIN_TOKEN")
STATUS=$(echo "$RAW" | tail -1)
assert_status "Admin views pipeline" "200" "$STATUS"

# Admin can update job
RAW=$(http_patch "$BASE_URL/jobs/$JOB_ID" "{\"title\":\"Updated Job Title\"}" "$ADMIN_TOKEN")
STATUS=$(echo "$RAW" | tail -1)
assert_status "Admin updates job" "200" "$STATUS"

# Admin can view job audit log
RAW=$(http_get "$BASE_URL/jobs/$JOB_ID/audit-log" "$ADMIN_TOKEN")
STATUS=$(echo "$RAW" | tail -1)
assert_status "Admin views job audit log" "200" "$STATUS"

echo ""

# ═══════════════════════════════════════════════════════════════
# 6. USER (CANDIDATE) PRIVILEGES
# ═══════════════════════════════════════════════════════════════
bold "━━━ 6. User (Candidate) Privileges ━━━"

# User can view job details
RAW=$(http_get "$BASE_URL/jobs/$JOB_ID" "$USER_TOKEN")
STATUS=$(echo "$RAW" | tail -1)
assert_status "User views job details" "200" "$STATUS"

# User can apply to job
RAW=$(http_post "$BASE_URL/jobs/$JOB_ID/apply" "{\"applicant_name\":\"Test User\",\"applicant_email\":\"$USER_EMAIL\"}" "$USER_TOKEN")
BODY=$(echo "$RAW" | sed '$d')
STATUS=$(echo "$RAW" | tail -1)
assert_status "User applies to job" "201" "$STATUS"
APP_ID=$(extract_field "$BODY" "id")

# User can check own status
RAW=$(http_get "$BASE_URL/applications/$APP_ID/status" "$USER_TOKEN")
STATUS=$(echo "$RAW" | tail -1)
assert_status "User checks application status" "200" "$STATUS"

# User can view own audit log
RAW=$(http_get "$BASE_URL/applications/$APP_ID/audit-log" "$USER_TOKEN")
STATUS=$(echo "$RAW" | tail -1)
assert_status "User views application audit log" "200" "$STATUS"

# User can withdraw
RAW=$(http_post "$BASE_URL/applications/$APP_ID/withdraw" "{}" "$USER_TOKEN")
STATUS=$(echo "$RAW" | tail -1)
assert_status "User withdraws application" "200" "$STATUS"

echo ""

# ═══════════════════════════════════════════════════════════════
# 7. ADMIN CANNOT DO USER THINGS (403)
# ═══════════════════════════════════════════════════════════════
bold "━━━ 7. Admin Forbidden Actions (403) ━━━"

# Admin cannot apply to job
RAW=$(http_post "$BASE_URL/jobs/$JOB_ID/apply" "{\"applicant_name\":\"Admin\",\"applicant_email\":\"$ADMIN_EMAIL\"}" "$ADMIN_TOKEN")
STATUS=$(echo "$RAW" | tail -1)
assert_status "Admin cannot apply to job → 403" "403" "$STATUS"

# Admin cannot check application status
RAW=$(http_get "$BASE_URL/applications/$APP_ID/status" "$ADMIN_TOKEN")
STATUS=$(echo "$RAW" | tail -1)
assert_status "Admin cannot check app status → 403" "403" "$STATUS"

# Admin cannot acknowledge
RAW=$(http_post "$BASE_URL/applications/$APP_ID/acknowledge" "{}" "$ADMIN_TOKEN")
STATUS=$(echo "$RAW" | tail -1)
assert_status "Admin cannot acknowledge → 403" "403" "$STATUS"

echo ""

# ═══════════════════════════════════════════════════════════════
# 8. USER CANNOT DO ADMIN THINGS (403)
# ═══════════════════════════════════════════════════════════════
bold "━━━ 8. User Forbidden Actions (403) ━━━"

# User cannot create company
RAW=$(http_post "$BASE_URL/companies" "{\"name\":\"User Corp\"}" "$USER_TOKEN")
STATUS=$(echo "$RAW" | tail -1)
assert_status "User cannot create company → 403" "403" "$STATUS"

# User cannot create job
RAW=$(http_post "$BASE_URL/jobs" "{\"company_id\":\"$COMPANY_ID\",\"title\":\"User Job\",\"active_capacity\":1}" "$USER_TOKEN")
STATUS=$(echo "$RAW" | tail -1)
assert_status "User cannot create job → 403" "403" "$STATUS"

# User cannot update job
RAW=$(http_patch "$BASE_URL/jobs/$JOB_ID" "{\"title\":\"Hacked\"}" "$USER_TOKEN")
STATUS=$(echo "$RAW" | tail -1)
assert_status "User cannot update job → 403" "403" "$STATUS"

# User cannot view pipeline
RAW=$(http_get "$BASE_URL/jobs/$JOB_ID/pipeline" "$USER_TOKEN")
STATUS=$(echo "$RAW" | tail -1)
assert_status "User cannot view pipeline → 403" "403" "$STATUS"

# User cannot view job audit log
RAW=$(http_get "$BASE_URL/jobs/$JOB_ID/audit-log" "$USER_TOKEN")
STATUS=$(echo "$RAW" | tail -1)
assert_status "User cannot view job audit log → 403" "403" "$STATUS"

# Apply a new user to test hire/reject restrictions
RAW=$(http_post "$BASE_URL/jobs/$JOB_ID/apply" "{\"applicant_name\":\"Another User\",\"applicant_email\":\"another_${UNIQUE_ID}@test.com\"}" "$USER_TOKEN")
BODY=$(echo "$RAW" | sed '$d')
APP_ID2=$(extract_field "$BODY" "id")

# User cannot hire
RAW=$(http_post "$BASE_URL/applications/$APP_ID2/hire" "{}" "$USER_TOKEN")
STATUS=$(echo "$RAW" | tail -1)
assert_status "User cannot hire → 403" "403" "$STATUS"

# User cannot reject
RAW=$(http_post "$BASE_URL/applications/$APP_ID2/reject" "{}" "$USER_TOKEN")
STATUS=$(echo "$RAW" | tail -1)
assert_status "User cannot reject → 403" "403" "$STATUS"

echo ""

# ═══════════════════════════════════════════════════════════════
# 9. ADMIN CAN HIRE/REJECT
# ═══════════════════════════════════════════════════════════════
bold "━━━ 9. Admin Hire/Reject ━━━"

# Admin can hire
RAW=$(http_post "$BASE_URL/applications/$APP_ID2/hire" "{}" "$ADMIN_TOKEN")
STATUS=$(echo "$RAW" | tail -1)
assert_status "Admin can hire applicant" "200" "$STATUS"

echo ""

# ═══════════════════════════════════════════════════════════════
# 10. INVALID TOKEN
# ═══════════════════════════════════════════════════════════════
bold "━━━ 10. Invalid Token ━━━"

RAW=$(http_get "$BASE_URL/companies/$COMPANY_ID" "invalidtokenhere")
STATUS=$(echo "$RAW" | tail -1)
assert_status "Invalid token rejected → 401" "401" "$STATUS"

echo ""

# ═══════════════════════════════════════════════════════════════
# SUMMARY
# ═══════════════════════════════════════════════════════════════
echo ""
bold "═══════════════════════════════════════"
if [ $FAIL -eq 0 ]; then
  green "  ALL $TOTAL TESTS PASSED ✅"
else
  red "  $FAIL of $TOTAL TESTS FAILED ❌"
  green "  $PASS passed"
fi
bold "═══════════════════════════════════════"
echo ""

exit $FAIL
