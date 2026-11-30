# QuickNest Complaint & Issue Tracking System

A full-stack system for residents to report apartment issues, admins to
verify and assign them, and maintenance staff to resolve them — with a
complete digital trail from submission to confirmed fix.

## What's in this project

```
database/schema.sql   MySQL schema (12 tables) — run this first
backend/              Node.js + Express + Sequelize REST API
frontend/              Plain HTML/CSS/JS + Bootstrap 5 (no build step)
```

Each folder also has its own README with the details specific to it —
this one is just the "how the pieces fit together" guide.

## Setup, in order

### 1. Database

Create the database and tables:
```
mysql -u root -p < database/schema.sql
```
This also seeds the 8 default complaint categories.

### 2. Backend

```
cd backend
npm install
cp .env.example .env
```
Edit `.env`: set `DB_USER` / `DB_PASSWORD` to match your MySQL setup, and
change `JWT_SECRET` to a long random string (never reuse the placeholder
in production). Also set `CORS_ORIGIN` to wherever you'll serve the
frontend from — the API only accepts requests from that exact origin.
Every other value in `.env` — salt rounds, rate limits, upload size/type
limits, token expiry, SMTP timeout — has a working default.

```
npm run dev
```
The API listens on `http://localhost:5000/api` by default (`PORT` in
`.env`). Confirm it's up:
```
curl http://localhost:5000/health
```

### 3. Frontend

No install step — it's static files. Visit `http://localhost:5000` to
open the public home page (sign-in is at `http://localhost:5000/login.html`).
The backend serves the frontend and API on the same origin. Avoid opening
the HTML files directly with `file://`.

To serve the frontend separately:
```
cd frontend
npx serve .
```
If your backend isn't at `http://localhost:5000/api`, edit
`frontend/js/config.js` (the one place the API URL lives) and configure
the backend's `CORS_ORIGIN` to match the frontend origin.

### 4. Try it

1. Accounts are stored in the database configured by `backend/.env`.
   Accounts on the hosted deployment are separate from your local database.
   Public sign-up is disabled; the apartment office creates accounts.
2. To bootstrap a local installation, create an initial admin account
   directly in the `users` table with a bcrypt-hashed password. That admin
   can create resident and staff accounts from the "Residents & staff" page.
3. An apartment needs to be assigned before a resident can submit a
   complaint — either insert a row into `resident_apartment` directly for
   now, or sign in as an admin and use the "Residents & staff"
   page once apartments exist in the `apartments` table.

## Architecture notes

- **Auth**: JWT-based, role claim embedded in the token, verified fresh
  against the database on every request (so a suspended account is
  rejected immediately, not just once the token expires).
- **Roles**: `resident`, `maintenance_staff`, `admin` — enforced by RBAC
  middleware on the backend; the frontend also guards each page client-side
  and hides irrelevant navigation, but the backend is the real boundary.
- **Complaint lifecycle**: `Submitted → Verified → Assigned → In Progress
  → Resolved → Resident Confirmed → Closed`, enforced as a state machine
  server-side (`complaintController.js`) so a status can't skip stages.
- **File uploads**: evidence photos/videos are stored on the backend's
  local disk under `backend/uploads/`. They are **private**: `/uploads` is not served;
  files are fetched through `GET /api/files/:name` (see "API conventions"). For a
  real deployment behind a CDN or object storage, swap the `multer`
  disk storage in `backend/middleware/upload.js` for an S3-compatible
  adapter.
- **API calling conventions** (frontend → backend): every request goes
  through one client (`frontend/js/api.js`) with a 15s timeout, safe
  automatic retry (GET-only, transient failures only), in-flight request
  cancellation on superseded filter/search changes, and automatic
  session-expiry handling. Full details in `frontend/README.md`. This
  project went through a dedicated API-calling audit — see
  `API_AUDIT_REPORT.md` for the complete rule-by-rule findings, fixes, and
  test results, including a real `npm install` dependency-vulnerability
  pass (bcrypt/nodemailer/multer upgraded and verified; Sequelize's
  bundled `uuid` advisory investigated and accepted as non-exploitable
  rather than "fixed" by a breaking downgrade).

## Known simplifications (documented, not hidden)

- The frontend's complaint-category dropdown is a hardcoded list matching
  the seeded categories, since the backend doesn't yet expose
  `GET /api/categories`. Easy to add if you want it live-fetched.
- Notifications are database-backed and polled, not pushed live — the
  original spec mentions Socket.IO for real-time push, which isn't wired
  up yet.
- `sequelize.sync({ alter: true })` in `server.js` is a development
  convenience. For production, switch to `sequelize-cli` migrations so
  schema changes are explicit and reversible.

## Item Recovery & Return module

Residents report items left behind after check-out; admins verify, then the
item is collected from the apartment or couriered (resident pays the charge).

- Apply the additive migration once: `mysql -u root -p apartment_complaint_system < database/migrations/002_item_recovery.sql`
- Set the courier charge in the admin UI (Item Recovery page) — courier delivery is unavailable until it is set.
- Payments: no gateway is connected. By default an admin confirms the payment (amount must match). `RECOVERY_PAYMENT_MODE=mock` is for dev only.
- API lives under `/api/recovery`; pages: `resident/recovery*.html`, `admin/recovery*.html`.


## Platform redesign (Courtyard)

The interface was redesigned around each role's day-to-day work. The stack is
unchanged (static HTML/CSS/JS + Bootstrap, Express, MySQL, JWT).

### Database migrations (run once, in order, after `schema.sql`)

```
mysql -u root -p apartment_complaint_system < database/migrations/002_item_recovery.sql
mysql -u root -p apartment_complaint_system < database/migrations/003_redesign.sql
mysql -u root -p apartment_complaint_system < database/migrations/004_categories.sql
node database/migrations/005_users_index_cleanup.js            # dry run: shows what it would do
node database/migrations/005_users_index_cleanup.js --apply    # then apply
mysql -u root -p apartment_complaint_system < database/migrations/006_email_log_message_id.sql
```

`002`–`004` are additive — nothing is dropped or renamed. `003` adds the
structured complaint fields, `complaint_work_logs`, `announcement_reads`,
`apartments.is_active` and `users.staff_code`.

**`005` (index cleanup).** Older runs of `sequelize.sync({ alter: true })` had
stacked 60 identical duplicate unique indexes on `users.email` / `users.phone`
(MySQL's limit is 64 per table). `005` keeps exactly one unique index for each
(`uq_users_email`, `uq_users_phone`), the primary key and `idx_users_role_status`,
drops only the duplicates, and adds `uq_users_staff_code`. It refuses to run if
any foreign key depends on an email/phone index or if duplicate data exists, and
is safe to re-run. **Keep `AUTO_SYNC_DB` off** — `schema.sql` + migrations are
the source of truth, not `sync()`. (The model now names these indexes so a stray
`sync` can no longer stack new ones.)

**Staff ID (`users.staff_code`).** Generated only by `createUser`, as `STF-` plus
the zero-padded auto-increment `user_id`, inside the same transaction as the
user row. It cannot be set from any request, so it is unique by construction,
and it is also protected by the unique index above (residents/admins keep
`NULL`).

### Navigation by role

| Role | Menu |
|---|---|
| Resident | Home · My Apartment · Report Issue · My Complaints · Item Recovery · Notifications (activity, announcements, preferences) · Profile · Support |
| Staff | Dashboard (My Work Today) · My Tasks · Work Queue · Evidence · Notifications · Profile |
| Admin | Dashboard (operations) · Residents · Apartments · Complaints · Assignments · Item Recovery · Announcements · Notifications · Reports · Audit Logs · Settings |

### What's new

- **Guided complaint wizard** (6 steps + confirmation) with structured details, camera/gallery evidence and **Voice-to-Text** (browser speech recognition; converts speech to text only — it does not translate).
- **Visual tracking**: milestone journey, merged activity feed (status history + work log + evidence), before/during/after evidence.
- **Work-time tracking** for technicians: accept → start → pause → resume → complete, with a live timer. Stored as an event log in `complaint_work_logs`; the complaint status enum is unchanged.
- **Admin operations center**, complaint operations (verify, reject, priority, assign, reassign, send back, close), assignments board with technician workload.
- **Announcements** with edit and per-user read/unread; **notification centre** with grouping and filters; **notification preferences** page.
- **Reports**: monthly trend, category/status/priority breakdowns, resolution times, staff performance, CSV export. **Audit log** with filters.
- Apartments grid with edit/activate/deactivate and resident assignment; staff ID and department; profile pages for every role.

### New / changed API (all under `/api`)

| Area | Endpoint |
|---|---|
| Work time | `POST /staff/complaints/:id/start-work`, `pause-work`, `resume-work`; `GET /complaints/:id/work-log` |
| Announcements | `GET /announcements`, `GET /announcements/unread-count`, `POST /announcements/:id/read`, `POST /announcements/read-all`, `PUT /admin/announcements/:id` |
| Apartments | `PUT /apartments/:id` (non-admins now get a unit list without occupant details) |
| Reports | `GET /reports/trends`, `/resolution-time`, `/overdue`, `/export?type=complaints|categories|staff` |
| Audit | `GET /admin/audit-logs?page=&action=&target_type=&from=&to=&q=` (no `page` = original array response) |
| Complaints | `POST /complaints` accepts `location_area, location_block, location_floor, issue_started_at, is_recurring, affected_area, access_availability, permission_to_enter, additional_info`; admin assign now supports **reassignment** |

Security fixes made along the way: complaint history, remarks and evidence
lists now enforce ownership (they didn't); the apartments list no longer leaks
residents' names/emails to other residents; a wrong "current password" no
longer signs the user out; evidence deletion is blocked on completed
complaints and removes the file from disk.

The old `resident.js`, `staff.js` and `admin.js` page scripts were replaced by
`resident-app.js`, `staff-app.js`, `admin-app.js` + helpers. After confirming
nothing referenced them they were **moved** (not deleted) to
`archive/legacy-frontend-js/`, outside the served `frontend/` folder.


## API conventions (Phase 2 hardening)

- **Responses.** Success: `{ success:true, message, data }`. Errors:
  `{ success:false, message, details?, error:{ code, requestId } }`. `message`/`details` are
  the same as before; `error.code` is a stable code (`AUTH_REQUIRED`, `TOKEN_INVALID`,
  `FORBIDDEN`, `VALIDATION_ERROR`, `COMPLAINT_NOT_FOUND`, `DUPLICATE_COMPLAINT`,
  `DUPLICATE_RECOVERY_REQUEST`, `STATE_CONFLICT`, `UPLOAD_NOT_ALLOWED`, `UPLOAD_TOO_LARGE`,
  `FILE_NOT_FOUND`, `FILE_ACCESS_DENIED`, `RATE_LIMITED`, `EMAIL_SERVICE_UNAVAILABLE`,
  `DATABASE_UNAVAILABLE`, `INTERNAL_SERVER_ERROR`, ...; see `backend/utils/errorCodes.js`).
  Validation failures keep HTTP 400. Internal errors never reach the client: SQL, stack traces
  and file paths are logged on the server only.
- **Request IDs.** Every response has an `X-Request-Id` header (a safe client-supplied one is
  kept), repeated in `error.requestId` and in the server logs.
- **Logging.** One JSON line per problem (`requestId, method, path, status, userId, code`), in
  production too. Bodies, headers, cookies, query strings, passwords, OTPs and tokens are never
  logged; configured secrets are masked. `unhandledRejection` is logged; `uncaughtException` is
  logged and exits (let your process manager restart it).
- **Startup check.** `server.js` validates `backend/.env` before listening and stops with a
  list of variable *names* (never values). In production SMTP and `FRONTEND_URL` are required.
- **Pagination.** `?page=` (>=1) and `?limit=` (>=1, default 20, max 100; users 200). Bad values are
  rejected with 400; an over-large limit is clamped. Filters (`status`, `priority`, `category_id`,
  `sort`, `role`, dates) are validated. Paged responses include `total, page, limit, pages`.
  `GET /recovery/mine` and `GET /admin/audit-logs` without paging keep returning a plain
  array (capped at 100) for older callers.
- **Atomic writes.** Complaint creation, status changes, assignment/reassignment, priority change,
  resolution and rating run in transactions (row-locked, so a double-click or two admins acting
  at once change a complaint once). Notifications/emails go out after commit and are best-effort:
  a failed notification is logged and never fails a saved action.
- **Duplicate protection.** The same resident submitting the same complaint (or recovery request)
  within 120 s (`COMPLAINT_DUPLICATE_WINDOW_SECONDS`, `RECOVERY_DUPLICATE_WINDOW_SECONDS`) gets
  HTTP 409 with the original reference. A complaint can be rated once even under concurrent requests.
  Payment completion keeps its existing row lock. Nothing is retried automatically on the server.
- **Rate limits** (per signed-in user, all env-tunable, see `.env.example`): complaint creation
  10/15 min, uploads 40/15 min, recovery creation 10/15 min, notification writes 120/15 min, file
  downloads 600/15 min, plus the existing login (10), OTP (5) and general API (300) limits. 429
  responses use the standard envelope with `RATE_LIMITED`.
- **Private files.** `GET /api/files/:name` needs a valid login AND access to the owning record:
  complaint evidence -> the resident who owns the complaint, the assigned staff member, admins;
  recovery photos -> the resident who filed it, admins. Files not referenced by any record are never
  served and direct `/uploads/...` URLs return 403. The pages load media with the token in the
  `Authorization` header (never in a URL) via `SecureMedia` in `frontend/js/api.js`.
- **Uploads.** Extension, declared type and the file's real content (magic bytes) must all agree
  (JPEG, PNG, WEBP, MP4, MOV); names are random; rejected uploads are deleted.
- **Accounts.** Public sign-up is removed (`POST /auth/register` -> 403 `REGISTRATION_DISABLED`,
  `/register.html` -> login). Residents, staff and admins are created by an admin (`POST /users`).
- **Deleting users.** `DELETE /users/:id` deletes only a user with no history anywhere; otherwise the
  account is deactivated (`status: inactive`, cannot sign in) and every record is kept.
- **Caching.** API responses are `no-store`; only the category list (5 min) and courier charge
  (1 min) may be reused, privately, by the browser.
- **HTTPS.** Set `NODE_ENV=production` and `FORCE_HTTPS=true` to redirect plain HTTP to HTTPS (308) behind
  a proxy that sends `X-Forwarded-Proto`; `/health` is exempt. Helmet sends HSTS.

## Status and limitations

**Voice-to-Text** (Report an issue → Describe the problem). Uses the browser's
built-in speech recognition to turn speech into text in an editable box, with
Start/Stop and **Clear text** buttons; the resident can edit before sending. It
**only converts speech to text**: it does not translate, does not convert
Tamil/Tanglish to English, and uses no AI service or API key. Supported:
Chrome, Edge and Safari (the recogniser is the browser's own, and some browsers
send the audio to their provider to do it). Not supported: Firefox — the mic
button is hidden and typing still works. Languages offered: English (India/US),
Tamil, Hindi.

**Payments (Item Recovery).** There is **no online payment gateway**. The
courier charge is paid offline (e.g. UPI/cash at the office); the resident gets
a payment reference and an admin confirms receipt on the request page (amount
must match the server-side charge). Courier processing cannot start without
that confirmation. `RECOVERY_PAYMENT_MODE=mock` is a development-only simulator
and is ignored when `NODE_ENV=production`. The code is structured so a gateway
can be added without rewriting the module — see
`backend/services/paymentProvider.js` (provider interface and the steps to add
one; completion always flows through the single `completePayment()` function).

**Email.** SMTP is configured with `SMTP_HOST/PORT/USER/PASS/FROM` in `backend/.env`
(for Gmail: port 587 and a 16-character *App Password* as `SMTP_PASS`, created under
Google Account > Security > 2-Step Verification > App passwords; a normal account
password does not work). An email is recorded in `email_logs` as `sent` (with the
provider's `message_id`) only when the SMTP server actually accepted it; otherwise it
is `failed` with a credential-free error. If the server cannot log in to the mail
provider, sign-in-code and password-reset requests return HTTP 503 ("email is
temporarily unavailable") instead of pretending a code was sent, and a code that could
not be emailed is invalidated. Password sign-in keeps working. Check your setup with:

```
node backend/scripts/smtp-diagnostic.js                          # config + login check, sends nothing
node backend/scripts/smtp-diagnostic.js --send test@example.com  # one test mail to a dedicated test mailbox
```

Verified against a local SMTP server that imitates Google's login and refusal
responses (OTP lifecycle, expiry, single use, log rows, 503 handling and recovery).
Receipt in a real inbox can only be confirmed once a valid SMTP login is configured.

**Secrets.** `backend/.env` holds the real credentials and is git-ignored.
`backend/.env.example` previously contained copies of the real database
password, JWT secret and SMTP login; they were replaced with placeholders.
**Rotate those credentials** (database password, JWT secret, SMTP password),
because they existed in a file that is not git-ignored and in earlier backups.

**Rollback points.** `apartment-complaint-system-BACKUP-20261001-212219`
(project + database before the redesign) and
`apartment-complaint-system-DBDUMP-before-index-cleanup-*` (database before the
index cleanup), both next to the project folder.
