/* =====================================================================
   Single source of truth for frontend configuration.

   Static HTML/JS has no build-time env-var system, so this file is the
   equivalent: one place to change per environment instead of editing a
   duplicated <script> block in all 17 HTML pages. Copy this file to
   config.local.js (gitignored) per environment if you don't want to
   edit it directly, and swap the <script> tag in each HTML page.
   ===================================================================== */

window.API_BASE_URL = window.API_BASE_URL || 'http://localhost:5000/api';

// Dev-only, opt-in request logging (method/path/status — never the request
// body, headers, or token). Flip to true locally; leave false in anything
// resembling a shared/production build.
window.API_DEBUG = window.API_DEBUG || false;

// Default per-request timeout, in ms, before a request is aborted.
window.API_TIMEOUT_MS = window.API_TIMEOUT_MS || 15000;
