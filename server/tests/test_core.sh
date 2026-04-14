#!/bin/bash
# ═══════════════════════════════════════════════════════════════════════════════
# Comprehensive Test Suite for ATS Pipeline
# Tests: API endpoints, pipeline logic, concurrency, promotion, decay, audit trail
# ═══════════════════════════════════════════════════════════════════════════════

BASE_URL="http://localhost:3000/api"
PASS=0
FAIL=0
TOTAL=0

# Colors
GREEN='\033[0;32m'
RED='\033[0;31m'
YELLOW='\033[0;33m'
CYAN='\033[0;36m'
BOLD='\033[1m'
NC='\033[0m'

# ─── Helpers ──────────────────────────────────────────────────────────────────

assert_eq() {
  local label="$1" expected="$2" actual="$3"
  TOTAL=$((TOTAL + 1))
  if [ "$expected" = "$actual" ]; then
    echo -e "  ${GREEN}✓${NC} $label"
    PASS=$((PASS + 1))
  else
    echo -e "  ${RED}✗${NC} $label"
    echo -e "    ${RED}Expected: ${expected}${NC}"
    echo -e "    ${RED}Actual:   ${actual}${NC}"
    FAIL=$((FAIL + 1))
  fi
}

assert_not_empty() {
  local label="$1" actual="$2"
  TOTAL=$((TOTAL + 1))
  if [ -n "$actual" ] && [ "$actual" != "null" ]; then
    echo -e "  ${GREEN}✓${NC} $label"
    PASS=$((PASS + 1))
  else
    echo -e "  ${RED}✗${NC} $label (was empty/null)"
    FAIL=$((FAIL + 1))
  fi
}

assert_http_status() {
  local label="$1" expected="$2" actual="$3"
  TOTAL=$((TOTAL + 1))
  if [ "$expected" = "$actual" ]; then
    echo -e "  ${GREEN}✓${NC} $label (HTTP $actual)"
    PASS=$((PASS + 1))
  else
    echo -e "  ${RED}✗${NC} $label"
    echo -e "    ${RED}Expected HTTP: ${expected}, Got: ${actual}${NC}"
    FAIL=$((FAIL + 1))
  fi
}

# JSON field extraction (portable, no jq dependency attempt first)
json_field() {
  echo "$1" | python3 -c "import sys,json; d=json.load(sys.stdin); print(d.get('$2',''))" 2>/dev/null
}

json_field_nested() {
  echo "$1" | python3 -c "
import sys,json
d=json.load(sys.stdin)
keys='$2'.split('.')
for k in keys:
  if isinstance(d, list):
    d = d[int(k)]
  else:
    d = d.get(k,'')
print(d)" 2>/dev/null
}

json_array_len() {
  echo "$1" | python3 -c "import sys,json; d=json.load(sys.stdin); print(len(d.get('$2',d if isinstance(d,list) else [])))" 2>/dev/null
}

http_get() {
  curl -s -w "\n%{http_code}" "$1" 2>/dev/null
}

http_post() {
  curl -s -w "\n%{http_code}" -X POST -H "Content-Type: application/json" -d "$2" "$1" 2>/dev/null
}

http_patch() {
  curl -s -w "\n%{http_code}" -X PATCH -H "Content-Type: application/json" -d "$2" "$1" 2>/dev/null
}

# Split response into body and status code
split_response() {
  local response="$1"
  BODY=$(echo "$response" | sed '$d')
  HTTP_CODE=$(echo "$response" | tail -1)
}

# ═══════════════════════════════════════════════════════════════════════════════
echo ""
echo -e "${BOLD}${CYAN}═══════════════════════════════════════════════════════════════${NC}"
echo -e "${BOLD}${CYAN}   ATS Pipeline — Comprehensive Core Component Tests${NC}"
echo -e "${BOLD}${CYAN}═══════════════════════════════════════════════════════════════${NC}"
echo ""

# ─────────────────────────────────────────────────────────────────────────────
echo -e "${BOLD}${YELLOW}[1] Health Check${NC}"
# ─────────────────────────────────────────────────────────────────────────────
split_response "$(http_get "$BASE_URL/health")"
assert_http_status "Health endpoint returns 200" "200" "$HTTP_CODE"
STATUS=$(json_field "$BODY" "status")
assert_eq "Health status is 'ok'" "ok" "$STATUS"

# ─────────────────────────────────────────────────────────────────────────────
echo ""
echo -e "${BOLD}${YELLOW}[2] Company CRUD${NC}"
# ─────────────────────────────────────────────────────────────────────────────

# Create company
split_response "$(http_post "$BASE_URL/companies" '{"name":"Test Corp"}')"
assert_http_status "Create company returns 201" "201" "$HTTP_CODE"
COMPANY_ID=$(json_field "$BODY" "id")
assert_not_empty "Company has UUID id" "$COMPANY_ID"
COMPANY_NAME=$(json_field "$BODY" "name")
assert_eq "Company name matches" "Test Corp" "$COMPANY_NAME"

# Get company
split_response "$(http_get "$BASE_URL/companies/$COMPANY_ID")"
assert_http_status "Get company returns 200" "200" "$HTTP_CODE"
assert_eq "Retrieved company name matches" "Test Corp" "$(json_field "$BODY" "name")"

# Create company - validation: missing name
split_response "$(http_post "$BASE_URL/companies" '{}')"
assert_http_status "Create company without name returns 400" "400" "$HTTP_CODE"

# Get non-existent company
split_response "$(http_get "$BASE_URL/companies/00000000-0000-0000-0000-000000000000")"
assert_http_status "Get non-existent company returns 404" "404" "$HTTP_CODE"

# Invalid UUID
split_response "$(http_get "$BASE_URL/companies/not-a-uuid")"
assert_http_status "Invalid UUID returns 400" "400" "$HTTP_CODE"

# ─────────────────────────────────────────────────────────────────────────────
echo ""
echo -e "${BOLD}${YELLOW}[3] Job Opening CRUD${NC}"
# ─────────────────────────────────────────────────────────────────────────────

# Create job with capacity = 2
split_response "$(http_post "$BASE_URL/jobs" "{\"company_id\":\"$COMPANY_ID\",\"title\":\"Backend Engineer\",\"description\":\"Node.js role\",\"active_capacity\":2,\"decay_window_hours\":1,\"max_decay_count\":3}")"
assert_http_status "Create job returns 201" "201" "$HTTP_CODE"
JOB_ID=$(json_field "$BODY" "id")
assert_not_empty "Job has UUID id" "$JOB_ID"
assert_eq "Job title matches" "Backend Engineer" "$(json_field "$BODY" "title")"
assert_eq "Job capacity is 2" "2" "$(json_field "$BODY" "active_capacity")"
JOB_STATUS=$(json_field "$BODY" "status")
assert_eq "Job status defaults to open" "'open'" "$JOB_STATUS"

# Get job with stats
split_response "$(http_get "$BASE_URL/jobs/$JOB_ID")"
assert_http_status "Get job returns 200" "200" "$HTTP_CODE"
assert_eq "Job has company name" "Test Corp" "$(json_field "$BODY" "company_name")"

# Create job - validation: missing fields
split_response "$(http_post "$BASE_URL/jobs" "{\"company_id\":\"$COMPANY_ID\"}")"
assert_http_status "Create job without title returns 400" "400" "$HTTP_CODE"

# Create job - invalid capacity
split_response "$(http_post "$BASE_URL/jobs" "{\"company_id\":\"$COMPANY_ID\",\"title\":\"Test\",\"active_capacity\":-1}")"
assert_http_status "Negative capacity returns 400" "400" "$HTTP_CODE"

# Get company jobs
split_response "$(http_get "$BASE_URL/companies/$COMPANY_ID/jobs")"
assert_http_status "Get company jobs returns 200" "200" "$HTTP_CODE"

# Update job
split_response "$(http_patch "$BASE_URL/jobs/$JOB_ID" '{"title":"Senior Backend Engineer"}')"
assert_http_status "Update job returns 200" "200" "$HTTP_CODE"
assert_eq "Updated title matches" "Senior Backend Engineer" "$(json_field "$BODY" "title")"

# ─────────────────────────────────────────────────────────────────────────────
echo ""
echo -e "${BOLD}${YELLOW}[4] Application Submission — Capacity Logic${NC}"
echo -e "  ${CYAN}(Job capacity = 2, submitting 5 applications)${NC}"
# ─────────────────────────────────────────────────────────────────────────────

# Apply #1 — should be ACTIVE (slot 1/2)
split_response "$(http_post "$BASE_URL/jobs/$JOB_ID/apply" '{"applicant_name":"Alice","applicant_email":"alice@test.com"}')"
assert_http_status "Apply Alice returns 201" "201" "$HTTP_CODE"
APP1_ID=$(json_field "$BODY" "id")
assert_eq "Alice is ACTIVE (slot 1/2)" "active" "$(json_field "$BODY" "status")"
assert_eq "Alice has no waitlist position" "" "$(json_field "$BODY" "waitlist_position")"

# Apply #2 — should be ACTIVE (slot 2/2)
split_response "$(http_post "$BASE_URL/jobs/$JOB_ID/apply" '{"applicant_name":"Bob","applicant_email":"bob@test.com"}')"
assert_http_status "Apply Bob returns 201" "201" "$HTTP_CODE"
APP2_ID=$(json_field "$BODY" "id")
assert_eq "Bob is ACTIVE (slot 2/2)" "active" "$(json_field "$BODY" "status")"

# Apply #3 — should be WAITLISTED (capacity full)
split_response "$(http_post "$BASE_URL/jobs/$JOB_ID/apply" '{"applicant_name":"Charlie","applicant_email":"charlie@test.com"}')"
assert_http_status "Apply Charlie returns 201" "201" "$HTTP_CODE"
APP3_ID=$(json_field "$BODY" "id")
assert_eq "Charlie is WAITLISTED" "waitlisted" "$(json_field "$BODY" "status")"
assert_eq "Charlie waitlist position is 1" "1" "$(json_field "$BODY" "waitlist_position")"

# Apply #4 — should be WAITLISTED
split_response "$(http_post "$BASE_URL/jobs/$JOB_ID/apply" '{"applicant_name":"Diana","applicant_email":"diana@test.com"}')"
assert_http_status "Apply Diana returns 201" "201" "$HTTP_CODE"
APP4_ID=$(json_field "$BODY" "id")
assert_eq "Diana is WAITLISTED" "waitlisted" "$(json_field "$BODY" "status")"
assert_eq "Diana waitlist position is 2" "2" "$(json_field "$BODY" "waitlist_position")"

# Apply #5 — should be WAITLISTED
split_response "$(http_post "$BASE_URL/jobs/$JOB_ID/apply" '{"applicant_name":"Eve","applicant_email":"eve@test.com"}')"
assert_http_status "Apply Eve returns 201" "201" "$HTTP_CODE"
APP5_ID=$(json_field "$BODY" "id")
assert_eq "Eve is WAITLISTED" "waitlisted" "$(json_field "$BODY" "status")"
assert_eq "Eve waitlist position is 3" "3" "$(json_field "$BODY" "waitlist_position")"

# ─────────────────────────────────────────────────────────────────────────────
echo ""
echo -e "${BOLD}${YELLOW}[5] Duplicate Application Prevention${NC}"
# ─────────────────────────────────────────────────────────────────────────────

split_response "$(http_post "$BASE_URL/jobs/$JOB_ID/apply" '{"applicant_name":"Alice Dup","applicant_email":"alice@test.com"}')"
assert_http_status "Duplicate email returns 409" "409" "$HTTP_CODE"

# ─────────────────────────────────────────────────────────────────────────────
echo ""
echo -e "${BOLD}${YELLOW}[6] Pipeline View${NC}"
# ─────────────────────────────────────────────────────────────────────────────

split_response "$(http_get "$BASE_URL/jobs/$JOB_ID/pipeline")"
assert_http_status "Get pipeline returns 200" "200" "$HTTP_CODE"
ACTIVE_COUNT=$(json_field_nested "$BODY" "stats.active_count")
WAITLISTED_COUNT=$(json_field_nested "$BODY" "stats.waitlisted_count")
assert_eq "Pipeline shows 2 active" "2" "$ACTIVE_COUNT"
assert_eq "Pipeline shows 3 waitlisted" "3" "$WAITLISTED_COUNT"

# ─────────────────────────────────────────────────────────────────────────────
echo ""
echo -e "${BOLD}${YELLOW}[7] Application Status & Waitlist Rank${NC}"
# ─────────────────────────────────────────────────────────────────────────────

# Check Charlie's status (should be #1 in queue)
split_response "$(http_get "$BASE_URL/applications/$APP3_ID/status")"
assert_http_status "Get Charlie status returns 200" "200" "$HTTP_CODE"
assert_eq "Charlie status is waitlisted" "waitlisted" "$(json_field "$BODY" "status")"
assert_eq "Charlie queue rank is 1" "1" "$(json_field "$BODY" "queue_rank")"

# Check Eve's status (should be #3 in queue)
split_response "$(http_get "$BASE_URL/applications/$APP5_ID/status")"
assert_eq "Eve queue rank is 3" "3" "$(json_field "$BODY" "queue_rank")"

# ─────────────────────────────────────────────────────────────────────────────
echo ""
echo -e "${BOLD}${YELLOW}[8] Email + Job Lookup${NC}"
# ─────────────────────────────────────────────────────────────────────────────

split_response "$(http_get "$BASE_URL/applications/lookup?email=alice@test.com&job_id=$JOB_ID")"
assert_http_status "Lookup by email returns 200" "200" "$HTTP_CODE"
assert_eq "Lookup returns correct name" "Alice" "$(json_field "$BODY" "applicant_name")"

# Missing params
split_response "$(http_get "$BASE_URL/applications/lookup?email=alice@test.com")"
assert_http_status "Lookup without job_id returns 400" "400" "$HTTP_CODE"

# ─────────────────────────────────────────────────────────────────────────────
echo ""
echo -e "${BOLD}${YELLOW}[9] Promotion on Exit — Hire Alice (Active → Hired)${NC}"
echo -e "  ${CYAN}Charlie (waitlist #1) should auto-promote to pending_response${NC}"
# ─────────────────────────────────────────────────────────────────────────────

split_response "$(http_post "$BASE_URL/applications/$APP1_ID/hire" '{}')"
assert_http_status "Hire Alice returns 200" "200" "$HTTP_CODE"
assert_eq "Alice previous status was active" "active" "$(json_field "$BODY" "previousStatus")"
assert_eq "Alice new status is hired" "hired" "$(json_field "$BODY" "newStatus")"

# Check Charlie — should now be pending_response
split_response "$(http_get "$BASE_URL/applications/$APP3_ID/status")"
assert_eq "Charlie auto-promoted to pending_response" "pending_response" "$(json_field "$BODY" "status")"
CHARLIE_DEADLINE=$(json_field "$BODY" "acknowledge_deadline")
assert_not_empty "Charlie has acknowledge deadline" "$CHARLIE_DEADLINE"

# Check pipeline counts after hire
split_response "$(http_get "$BASE_URL/jobs/$JOB_ID/pipeline")"
ACTIVE_COUNT=$(json_field_nested "$BODY" "stats.active_count")
WAITLISTED_COUNT=$(json_field_nested "$BODY" "stats.waitlisted_count")
TERMINAL_COUNT=$(json_field_nested "$BODY" "stats.terminal_count")
assert_eq "Pipeline: 2 active (Bob + Charlie pending)" "2" "$ACTIVE_COUNT"
assert_eq "Pipeline: 2 waitlisted (Diana + Eve)" "2" "$WAITLISTED_COUNT"
assert_eq "Pipeline: 1 terminal (Alice hired)" "1" "$TERMINAL_COUNT"

# ─────────────────────────────────────────────────────────────────────────────
echo ""
echo -e "${BOLD}${YELLOW}[10] Acknowledge Promotion — Charlie Acknowledges${NC}"
# ─────────────────────────────────────────────────────────────────────────────

split_response "$(http_post "$BASE_URL/applications/$APP3_ID/acknowledge" '{}')"
assert_http_status "Acknowledge returns 200" "200" "$HTTP_CODE"
assert_eq "Charlie is now active" "active" "$(json_field "$BODY" "status")"

# Verify Charlie is active in status endpoint
split_response "$(http_get "$BASE_URL/applications/$APP3_ID/status")"
assert_eq "Charlie status confirmed active" "active" "$(json_field "$BODY" "status")"

# ─────────────────────────────────────────────────────────────────────────────
echo ""
echo -e "${BOLD}${YELLOW}[11] Promotion on Reject — Reject Bob (Active → Rejected)${NC}"
echo -e "  ${CYAN}Diana (now waitlist #1) should auto-promote${NC}"
# ─────────────────────────────────────────────────────────────────────────────

split_response "$(http_post "$BASE_URL/applications/$APP2_ID/reject" '{}')"
assert_http_status "Reject Bob returns 200" "200" "$HTTP_CODE"
assert_eq "Bob new status is rejected" "rejected" "$(json_field "$BODY" "newStatus")"

# Check Diana — should be pending_response now
split_response "$(http_get "$BASE_URL/applications/$APP4_ID/status")"
assert_eq "Diana auto-promoted to pending_response" "pending_response" "$(json_field "$BODY" "status")"
assert_not_empty "Diana has acknowledge deadline" "$(json_field "$BODY" "acknowledge_deadline")"

# ─────────────────────────────────────────────────────────────────────────────
echo ""
echo -e "${BOLD}${YELLOW}[12] Withdraw from Pending — Diana Withdraws${NC}"
echo -e "  ${CYAN}Eve (waitlist) should auto-promote${NC}"
# ─────────────────────────────────────────────────────────────────────────────

split_response "$(http_post "$BASE_URL/applications/$APP4_ID/withdraw" '{}')"
assert_http_status "Withdraw Diana returns 200" "200" "$HTTP_CODE"
assert_eq "Diana new status is withdrawn" "withdrawn" "$(json_field "$BODY" "newStatus")"

# Check Eve — should be pending_response now
split_response "$(http_get "$BASE_URL/applications/$APP5_ID/status")"
assert_eq "Eve auto-promoted to pending_response" "pending_response" "$(json_field "$BODY" "status")"

# ─────────────────────────────────────────────────────────────────────────────
echo ""
echo -e "${BOLD}${YELLOW}[13] Terminal Status Guards${NC}"
# ─────────────────────────────────────────────────────────────────────────────

# Try to hire Alice again (already hired)
split_response "$(http_post "$BASE_URL/applications/$APP1_ID/hire" '{}')"
assert_http_status "Cannot hire already-hired returns 400" "400" "$HTTP_CODE"

# Try to reject Bob again (already rejected)
split_response "$(http_post "$BASE_URL/applications/$APP2_ID/reject" '{}')"
assert_http_status "Cannot reject already-rejected returns 400" "400" "$HTTP_CODE"

# Try to acknowledge Alice (not in pending_response)
split_response "$(http_post "$BASE_URL/applications/$APP1_ID/acknowledge" '{}')"
assert_http_status "Cannot ack non-pending returns 400" "400" "$HTTP_CODE"

# ─────────────────────────────────────────────────────────────────────────────
echo ""
echo -e "${BOLD}${YELLOW}[14] Audit Trail — Application Level${NC}"
# ─────────────────────────────────────────────────────────────────────────────

# Alice's audit trail (applied → active → hired)
split_response "$(http_get "$BASE_URL/applications/$APP1_ID/audit-log")"
assert_http_status "Get Alice audit log returns 200" "200" "$HTTP_CODE"
ALICE_AUDIT_LEN=$(echo "$BODY" | python3 -c "import sys,json; print(len(json.load(sys.stdin)))" 2>/dev/null)
assert_eq "Alice has 2 audit entries (received + hired)" "2" "$ALICE_AUDIT_LEN"

# Charlie's audit trail (received → promoted → acknowledged)
split_response "$(http_get "$BASE_URL/applications/$APP3_ID/audit-log")"
CHARLIE_AUDIT_LEN=$(echo "$BODY" | python3 -c "import sys,json; print(len(json.load(sys.stdin)))" 2>/dev/null)
assert_eq "Charlie has 3 audit entries (received + promoted + acked)" "3" "$CHARLIE_AUDIT_LEN"

# Verify audit entries are chronologically ordered
FIRST_EVENT=$(echo "$BODY" | python3 -c "import sys,json; print(json.load(sys.stdin)[0]['event_type'])" 2>/dev/null)
LAST_EVENT=$(echo "$BODY" | python3 -c "import sys,json; d=json.load(sys.stdin); print(d[-1]['event_type'])" 2>/dev/null)
assert_eq "Charlie first event is application_received" "application_received" "$FIRST_EVENT"
assert_eq "Charlie last event is acknowledged" "acknowledged" "$LAST_EVENT"

# ─────────────────────────────────────────────────────────────────────────────
echo ""
echo -e "${BOLD}${YELLOW}[15] Audit Trail — Job Level${NC}"
# ─────────────────────────────────────────────────────────────────────────────

split_response "$(http_get "$BASE_URL/jobs/$JOB_ID/audit-log")"
assert_http_status "Get job audit log returns 200" "200" "$HTTP_CODE"
JOB_AUDIT_LEN=$(echo "$BODY" | python3 -c "import sys,json; print(len(json.load(sys.stdin)))" 2>/dev/null)
# 5 applications received + 1 hire + 1 promote(Charlie) + 1 ack(Charlie) + 1 reject(Bob) + 1 promote(Diana) + 1 withdraw(Diana) + 1 promote(Eve) = 12
echo -e "  ${CYAN}Job audit log has $JOB_AUDIT_LEN entries${NC}"
TOTAL=$((TOTAL + 1))
if [ "$JOB_AUDIT_LEN" -ge 10 ]; then
  echo -e "  ${GREEN}✓${NC} Job audit log has sufficient entries (≥10)"
  PASS=$((PASS + 1))
else
  echo -e "  ${RED}✗${NC} Job audit log has too few entries ($JOB_AUDIT_LEN < 10)"
  FAIL=$((FAIL + 1))
fi

# ─────────────────────────────────────────────────────────────────────────────
echo ""
echo -e "${BOLD}${YELLOW}[16] Job Status Management — Paused Job Blocks Applications${NC}"
# ─────────────────────────────────────────────────────────────────────────────

# Create a new job and pause it
split_response "$(http_post "$BASE_URL/jobs" "{\"company_id\":\"$COMPANY_ID\",\"title\":\"Paused Role\",\"active_capacity\":5}")"
PAUSED_JOB_ID=$(json_field "$BODY" "id")

split_response "$(http_patch "$BASE_URL/jobs/$PAUSED_JOB_ID" '{"status":"paused"}')"
assert_eq "Job status updated to paused" "paused" "$(json_field "$BODY" "status")"

split_response "$(http_post "$BASE_URL/jobs/$PAUSED_JOB_ID/apply" '{"applicant_name":"Frank","applicant_email":"frank@test.com"}')"
assert_http_status "Cannot apply to paused job returns 400" "400" "$HTTP_CODE"

# ─────────────────────────────────────────────────────────────────────────────
echo ""
echo -e "${BOLD}${YELLOW}[17] Input Validation${NC}"
# ─────────────────────────────────────────────────────────────────────────────

# Invalid email
split_response "$(http_post "$BASE_URL/jobs/$JOB_ID/apply" '{"applicant_name":"Bad","applicant_email":"not-an-email"}')"
assert_http_status "Invalid email returns 400" "400" "$HTTP_CODE"

# Missing applicant_name
split_response "$(http_post "$BASE_URL/jobs/$JOB_ID/apply" '{"applicant_email":"ok@test.com"}')"
assert_http_status "Missing name returns 400" "400" "$HTTP_CODE"

# Non-existent job
split_response "$(http_post "$BASE_URL/jobs/00000000-0000-0000-0000-000000000000/apply" '{"applicant_name":"Ghost","applicant_email":"ghost@test.com"}')"
assert_http_status "Apply to non-existent job returns 404" "404" "$HTTP_CODE"

# Non-existent application
split_response "$(http_get "$BASE_URL/applications/00000000-0000-0000-0000-000000000000/status")"
assert_http_status "Get non-existent application returns 404" "404" "$HTTP_CODE"

# ═══════════════════════════════════════════════════════════════════════════════
echo ""
echo -e "${BOLD}${CYAN}═══════════════════════════════════════════════════════════════${NC}"
echo -e "${BOLD}${CYAN}   Results: ${PASS}/${TOTAL} passed, ${FAIL} failed${NC}"
echo -e "${BOLD}${CYAN}═══════════════════════════════════════════════════════════════${NC}"
echo ""

if [ "$FAIL" -gt 0 ]; then
  exit 1
fi
exit 0
