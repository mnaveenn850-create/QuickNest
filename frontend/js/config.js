/* =====================================================================
   QuickNest - Frontend Configuration
   ===================================================================== */

// Use the backend serving this page during local development; otherwise use
// the hosted API.
const isLocalBackend = /^(localhost|127\.0\.0\.1|\[::1\])$/i.test(window.location.hostname)
    && window.location.port === '5000';
window.API_BASE_URL = isLocalBackend
    ? `${window.location.origin}/api`
    : 'https://quicknest-backend-75rd.onrender.com/api';

// Enable or disable API debugging
window.API_DEBUG = false;

// Default API request timeout (15 seconds)
window.API_TIMEOUT_MS = 15000;