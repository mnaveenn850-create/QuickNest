# Smart Apartment — Apartment Complaint & Issue Tracking System (Frontend)

Plain HTML, CSS, and JavaScript with Bootstrap 5 (bundled locally under
`vendor/`, no build step required). Talks to the Express/MySQL backend
built earlier in this project.

## Running it

1. Start the backend (`npm run dev` inside the `backend/` folder from the
   earlier deliverable), and confirm it's listening on the port in its
   `.env` (default `5000`).
2. Open `index.html` directly in a browser — or serve the folder with any
   static server, e.g.:
   ```
   npx serve .
   ```
   `index.html` is the public home page; sign-in lives at `login.html`.
3. If your backend runs anywhere other than `http://localhost:5000/api`,
   edit `js/config.js` (the single place `API_BASE_URL` lives — every page
   loads this one file, so there's nothing else to change).
4. **CORS**: the backend only accepts requests from the origin in its own
   `CORS_ORIGIN` env var (default `http://localhost:3000`) — it no longer
   falls back to allowing every origin. If you serve this frontend
   somewhere else, update the backend's `CORS_ORIGIN` to match, or requests
   will fail with a CORS error in the browser console. In development the
   backend also accepts any localhost origin — including the IPv6 literal
   `http://[::1]:5000` and a `file://` page (`Origin: null`) — but keep the
   URL-bar host consistent with `API_BASE_URL`: a page opened at
   `http://[::1]:5000` (or `http://127.0.0.1:5000`) calling
   `http://localhost:5000/api` is still cross-origin and will be blocked.
   The cleanest option is to just open `http://localhost:5000` — the
   Express backend serves this frontend itself, so everything is
   same-origin and CORS never comes into play.

## Structure

```
index.html              Public home page
login.html              Sign in
register.html           Resident sign-up
forgot-password.html    Request a reset link
reset-password.html     Set a new password (reads ?token= from the URL)

resident/
  dashboard.html         Stat strip + recent complaints
  complaints.html         Full list with status/sort filters + pagination
  new-complaint.html      Submission form
  complaint-detail.html   Timeline, evidence upload, comments
  profile.html            Contact details + change password

staff/
  dashboard.html          Assigned-ticket stats, emergency banner
  complaints.html         Assigned list with filters + pagination
  complaint-detail.html   Accept / resolve, evidence, notes

admin/
  dashboard.html          Building-wide stats + tickets needing verification
  complaints.html         Every complaint, filterable, paginated
  complaint-detail.html   Verify, assign, reprioritize
  users.html              Manage residents/staff, create accounts, suspend, paginated
  reports.html            Summary stats + recent admin activity log

css/style.css            Design system (see the token comment at the top)
css/home.css             Home-page layout, built on top of style.css's tokens
js/config.js              API base URL, debug-logging flag, timeout — edit this, not the HTML
js/api.js                Fetch wrapper — one function per backend endpoint
js/shell.js              Auth guard, sidebar rendering, shared UI helpers (incl. pagination/loading-state renderers)
js/auth.js               Login/register/forgot/reset page logic
js/home.js               Home-page logic (swaps sign-in links for a dashboard link when already signed in)
js/resident-app.js        Logic for all /resident/*.html pages (page chosen by <body data-page>)
js/staff-app.js           Logic for all /staff/*.html pages
js/admin-app.js           Admin operations center, complaints, complaint detail, assignments
js/admin-pages.js         Admin apartments, announcements, reports, audit logs, settings
js/admin-users.js         Admin residents & staff directory
js/common-pages.js        Pages shared by every role (notification centre, announcements, preferences, profile)
js/complaint-ui.js        Complaint cards, milestone journey, activity feed (shared by all roles)
js/charts.js              Dependency-free SVG/CSS charts for the reports page
js/recovery.js            Item Recovery pages (resident + admin)
js/landing.js             Fills the icons on the public landing page
css/app.css               "Courtyard" design system (loaded after style.css), css/landing.css for the landing page
vendor/bootstrap/          Bootstrap 5 CSS + JS, bundled locally

NOTE: the page listing above this block predates the redesign. See the
"Platform redesign" section of the root README for the current pages and
navigation. The original resident.js / staff.js / admin.js were moved to
../archive/legacy-frontend-js/ (they are no longer loaded by any page).
```

## How API calls behave

- **Timeout**: every request aborts after `API_TIMEOUT_MS` (default 15s,
  set in `config.js`) with a clear "took too long to respond" message
  instead of hanging forever.
- **Retry**: only `GET` requests retry, and only once, and only on a
  network failure or a `502`/`503`/`504` — never on `4xx` (won't succeed
  twice in a row) and never on `POST`/`PUT`/`PATCH`/`DELETE` (retrying a
  non-idempotent request could double-submit a complaint or double-assign
  staff).
- **Cancellation**: list pages (complaints, users) cancel their previous
  in-flight request when a filter or search term changes, so a slow
  earlier response can't land after a newer one and show stale data.
- **Pagination**: complaint and user lists show "Showing X–Y of Z" with
  Previous/Next controls, backed by the backend's existing `page`/`limit`
  query params.
- **Caching**: the maintenance-staff dropdown (used when assigning a
  complaint) is cached in `sessionStorage` for 60 seconds, since that
  roster changes rarely — invalidated immediately if a new staff account
  is created from the Users page. Nothing else is cached; complaint/status
  data always fetches fresh, since staleness there would be misleading.
- **Session expiry**: a `401` from an expired/invalid token clears the
  stored session and redirects to the sign-in page automatically (not
  triggered on the auth pages themselves, to avoid a redirect loop).
- **Dev logging**: set `window.API_DEBUG = true` in `config.js` to log
  `method path -> status` for every request in the console. Off by
  default; never logs the request body, headers, or the auth token.

## Notes

- **Session handling**: the JWT and signed-in user are kept in
  `localStorage` (`acs_token`, `acs_user`). Every protected page calls
  `requireRole(...)` from `shell.js` on load, which redirects to
  `login.html` if there's no valid session or the role doesn't match the
  page.
- **Complaint categories** on the "Report an issue" wizard are fetched from
  `GET /api/complaints/categories` (the categories seeded in `schema.sql`
  plus "Common Area" from migration 004).
- **Content Security Policy**: the backend sends `script-src 'self'`, so
  pages must not use inline `<script>` blocks or `onclick=` attributes.
- **File uploads** (evidence) post as `multipart/form-data` to
  `/api/complaints/:id/evidence`, matching the `multer` middleware on the
  backend. Uploaded files are served from `/uploads/...` on the backend
  origin, not the frontend's.
- No frontend framework, bundler, or package.json — this is intentionally
  dependency-free static HTML/CSS/JS, matching the brief's stated stack.
