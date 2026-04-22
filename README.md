# HirePipe — Lightweight Hiring Pipeline

A single-purpose internal tool that manages a bounded-capacity job pipeline with automatic waitlist promotion, inactivity decay, full audit logging, concurrent-safe state transitions, and robust role-based authentication.

Built for small engineering teams (<20 people) who manage hiring on spreadsheets and need something better — without the overhead of Greenhouse or Lever.

## Challenge Description & Problem Statement

*Small engineering teams can't afford Greenhouse or Lever (ATS platforms). They're managing hiring pipelines on spreadsheets, losing track of applicants, and manually chasing people who stopped responding two weeks ago.*

**The Challenge:** Build a lightweight internal tool that manages a job application pipeline without a spreadsheet. Companies define how many applicants they actively review at once. Everything beyond that waits. When someone exits the pipeline, the waitlist moves automatically, so no manual intervention.

One focused system. Built to actually run inside a small team.

### Requirements

**Core:**
1. Company creates a job opening with a defined active capacity
2. Applications beyond capacity enter a waitlist but not a rejection
3. When an active applicant exits for any reason, the next waitlisted applicant promotes automatically
4. Applicant can check their current status and queue position
5. Handle the case where two applications arrive at the same time for the last available spot and document your approach in the README
6. All state transitions must be logged. Every movement through the pipeline must be traceable and reconstructable
7. Inactivity Decay: When a waitlisted applicant gets promoted to active, they have a defined window to acknowledge. If they don't respond within that window, they don't get removed. They decay back into the waitlist at a penalized position. The next person promotes. The cascade continues without anyone touching it manually. You decide the decay window. You decide how penalized repositioning works. You decide how the cascade triggers.

**Frontend:**
This is backend-heavy by design. The frontend is minimal. A company dashboard showing pipeline state and an applicant view ("My Applications") showing current status and position. The system does not need to be real-time. How and when the frontend reflects state changes is explicitly documented via long-polling architecture choices.

**Technical:**
1. PERN (PostgreSQL, Express, React, Node.js)
2. No third-party queue, waitlist, or job scheduling libraries — core logic must be yours
3. Fully runnable locally
4. API must be documented: every endpoint, inputs and outputs defined

---

## Architecture

```
┌─────────────┐     HTTP/JSON      ┌─────────────────┐      SQL       ┌──────────────┐
│  React SPA  │ ◂─────────────────▸ │  Express.js API │ ◂────────────▸ │ PostgreSQL   │
│  (Vite)     │    Polling 10-30s   │  + Decay Sweep  │  FOR UPDATE    │ 15-alpine    │
│  Port 5173  │                     │  + JWT Auth     │  SKIP LOCKED   │ Port 5432    │
└─────────────┘                     └─────────────────┘                └──────────────┘
```

### Key Design Decisions

| Decision | Rationale |
|----------|-----------|
| **`SELECT FOR UPDATE`** for concurrency | Serializes the "last slot" race condition without advisory locks. Two simultaneous applications for the last active slot are correctly ordered. |
| **`SKIP LOCKED`** for decay sweep | The background sweep skips rows locked by concurrent transactions (e.g., an applicant acknowledging). Prevents blocking; skipped rows are picked up next sweep. |
| **Recursive `setTimeout`** for scheduler | Unlike `setInterval`, this prevents overlapping sweeps. If a sweep takes longer than the interval, the next one waits. |
| **Sparse positions** (no compaction) | Waitlist positions may have gaps after promotions. Applicants see a derived *rank*, not raw position. Compaction would require locking all waitlisted rows. |
| **Authentication & RBAC** | Secure JWT authentication separates Admin roles (managing companies, creating jobs, viewing pipeline) and User roles (applying for jobs, viewing application status via specific dashboard). |
| **No ORM** (raw `pg`) | Full control over `FOR UPDATE`, `SKIP LOCKED`, transactions, and partial indexes for advanced database states. |
| **Polling** over WebSocket | For a small-team tool with low update frequency, polling (10s dashboard, 30s applicant) is simpler and heavily reduces infrastructural dependency inside a containerized setup. |

## Application State Machine

```
                    ┌─────────────────────────────────────────────┐
                    │                                             │
                    ▼                                             │
┌─────────┐   ┌──────────┐   ┌───────────────────┐   ┌──────────┴─────┐
│ APPLIED │──▸│ ACTIVE   │──▸│ PENDING_RESPONSE  │──▸│ WITHDRAWN /    │
└────┬────┘   └────┬─────┘   └───────┬───────────┘   │ REJECTED /     │
     │              │                 │                │ HIRED          │
     │              │                 │ timeout        └────────────────┘
     │              │                 ▼
     │              │         ┌───────────────┐
     ▼              │         │  DECAYED       │──▸ back to WAITLISTED
┌──────────┐        │         │ (penalized pos)│     at penalized position
│WAITLISTED│◂───────┘         └───────────────┘
└──────────┘
```

### Transition Rules

1. **Apply** → If `count(active) < capacity` → `active`; else → `waitlisted`
2. **Exit** (hired/rejected/withdrawn from `active`) → triggers `promoteNext()`
3. **Promote** → lowest-position `waitlisted` → `pending_response`, sets acknowledge deadline
4. **Acknowledge** → `pending_response` → `active`, clears deadline
5. **Decay** (deadline passed) → back to `waitlisted` at penalized position, triggers `promoteNext()` again
6. **Max Decay** (3 failed acknowledgments) → auto-`withdrawn`

---

## Setup Instructions

### Prerequisites

- **Node.js** 18+
- **Docker** (for PostgreSQL)

### 1. Start PostgreSQL

```bash
docker-compose up -d
```
Wait for the health check to pass (~5 seconds).

### 2. Install Dependencies

```bash
# Server
cd server && npm install

# Client
cd ../client && npm install
```

### 3. Setup Environment Variables
Copy the example env file inside `server/`:
```bash
cp server/.env.example server/.env
```
The default `.env` connects to the Docker PostgreSQL instance:
```
DATABASE_URL=postgres://ats_user:ats_password@localhost:5433/ats_pipeline
PORT=3000
NODE_ENV=development
DECAY_SWEEP_INTERVAL_MS=60000
JWT_SECRET=replace-me-with-a-secure-random-string
```
> **Note:** `DATABASE_URL` is the only database configuration the server reads. Individual `DB_USER`/`DB_HOST` variables are not used.

### 4. Run Database Migrations & Seed

```bash
cd server
npm run migrate:up
npm run seed
```
*Creates an initial demo company ("Acme Engineering") along with valid Admin and User login credentials for testing authorization routes.*

### 5. Start Development Servers

**Backend:**
```bash
cd server
npm run dev
```

**Frontend:**
```bash
cd client
npm run dev
```
Open `http://localhost:5173` in your browser.

---

## API Documentation

All routes (with the exception of `/api/auth/login` and `/register`) require an `Authorization: Bearer <token>` header containing a valid user identification JWT payload. Role scopes specify which type of authenticated user may hit an endpoint.

### Authentication

| Method | Endpoint | Description | Role |
|--------|----------|-------------|------|
| `POST` | `/api/auth/register` | Register new User/Admin | Public |
| `POST` | `/api/auth/login` | Obtain a JWT token | Public |
| `GET`  | `/api/auth/me` | Fetch active user credentials and profile state | Both |

### Companies

| Method | Endpoint | Description | Role |
|--------|----------|-------------|------|
| `POST` | `/api/companies` | Create a company | Admin |
| `GET` | `/api/companies/:id` | Get company details | Admin |
| `GET` | `/api/companies/:id/jobs` | List jobs with pipeline stats | Admin |

### Job Openings

| Method | Endpoint | Description | Role |
|--------|----------|-------------|------|
| `POST` | `/api/jobs` | Create a job opening | Admin |
| `GET` | `/api/jobs/:id` | Get job with stats | Both |
| `GET` | `/api/jobs/:id/pipeline` | Full pipeline view (Active/Waitlist) | Admin |
| `PATCH` | `/api/jobs/:id` | Update active_capacity parameter | Admin |
| `POST` | `/api/jobs/:id/apply` | Submit an application | Both |
| `GET` | `/api/jobs/:id/audit-log` | Job audit trail | Admin |

### Applications

| Method | Endpoint | Description | Role |
|--------|----------|-------------|------|
| `GET`  | `/api/applications/my` | Aggregated view of jobs/applications assigned to current logged-in user | User |
| `GET`  | `/api/applications/lookup`| Support legacy direct email hash lookups | User |
| `GET`  | `/api/applications/:id/status` | Check singular application status | User |
| `POST` | `/api/applications/:id/acknowledge` | Acknowledge recent promotion | User |
| `POST` | `/api/applications/:id/withdraw` | Withdraw ongoing application | User |
| `POST` | `/api/applications/:id/reject` | Issue candidate rejection | Admin |
| `POST` | `/api/applications/:id/hire` | Issue candidate hiring notice | Admin |
| `GET`  | `/api/applications/:id/audit-log` | Full trace auditing mechanism per candidate | Both |

---

## Technical Considerations: The "Last Available Spot" Race Condition

When two applicant API calls (`POST /api/jobs/<job-id>/apply`) arrive concurrently and only **one** job spot is available, the system handles it with PostgreSQL transaction-level concurrency limits using `SELECT ... FOR UPDATE`.

1. The Express.js transaction acquires an exclusive lock on the associated `Job` row utilizing `SELECT * FROM jobs WHERE id = $1 FOR UPDATE`. 
2. Because PostgreSQL row-level locks force concurrent transactions to queue linearly, "Applicant A" acquires the lock successfully and runs their capacity tally. They see availability, consume the spot (setting state to `active`), and get committed.
3. "Applicant B" who was blocked waiting for the Postgres lock completes their wait block. Upon grabbing it, they tally the database state anew, discover zero available spots exist, and are immediately assigned a `waitlisted` status correctly.

This serialization severely isolates state counting and database manipulation workflows from problematic "Phantom Reads" without adding distributed queuing middleware like Redis, AMQP, or heavier process systems.

## Inactivity Decay Mechanism

- **Decay Window**: Configurable timestamp parameter (default handles sweeps aggressively for testing / 72hr in realistic usage)
- **Sweep Interval**: Background `setTimeout` recursively invokes sweepers against the database every 60 seconds natively in Node.js.
- **Penalty**: Decayed applicants receive an internal timestamp positioning penalty thrusting them to the lower ranks of the waitlist queue relative to newer applied candidates.
- **Max Decays**: Upon 3 failed acknowledgments (hitting decay limit repeatedly) → candidate status gets `auto-withdrawn` without intervention.
- **Concurrency**: Operations running SQL `FOR UPDATE SKIP LOCKED` allows the sweeping mechanism to quickly bounce past applicants experiencing transaction interference without bogging the system polling rates.

## Tradeoffs & Future Work

| Tradeoff | Reasoning |
|----------|-----------|
| In-process scheduler | The auto-decay sweeper binds directly to the instance runtime. Production workflows running horizontally scaled apps would offload async cron jobs to a resilient pool agent (i.e. `pg-boss` or Kubernetes jobs). |
| Polling architecture | React performs continuous fetching (10s/30s) locally to manage reactivity gaps avoiding heavy socket infrastructure code. |
| Sparse positions | Resolving ranks mathematically via indexed sub-comparisons (`count(*) WHERE pos < x`) allows us to ignore heavy contiguous arrays when doing penalty moves. |
| State-heavy Client API | React heavily coordinates multiple backend checks manually. Could potentially aggregate states via BFF or internal GraphQL proxy. |

*What I'd Change With More Time:*
- Integration into external mailing agents (Sendgrid/Postfix) via transactional messaging when promotions prompt applicants.
- Migrate integration coverage directly into functional e2e Playwright headless suites verifying exact DOM changes.
- Presigned S3 links to handle large PDF / documentation application inputs.
- Move JWT logic behind an edge-middleware worker (like Cloudflare wrappers) instead of direct backend logic verification.
