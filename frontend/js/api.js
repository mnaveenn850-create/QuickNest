/* =====================================================================
   API client — talks to the Express backend built earlier.
   Configuration (base URL, debug logging, timeout) lives in config.js,
   loaded before this file on every page.
   ===================================================================== */

const API_BASE_URL = window.API_BASE_URL || 'http://localhost:5000/api';
const API_TIMEOUT_MS = window.API_TIMEOUT_MS || 15000;

const AUTH_PAGES = ['/login.html', '/forgot-password.html', '/reset-password.html', '/', '/index.html'];

const Session = {
  TOKEN_KEY: 'acs_token',
  USER_KEY: 'acs_user',

  save(token, user) {
    localStorage.setItem(this.TOKEN_KEY, token);
    localStorage.setItem(this.USER_KEY, JSON.stringify(user));
  },
  token() {
    return localStorage.getItem(this.TOKEN_KEY);
  },
  user() {
    try {
      return JSON.parse(localStorage.getItem(this.USER_KEY));
    } catch (err) {
      return null;
    }
  },
  clear() {
    localStorage.removeItem(this.TOKEN_KEY);
    localStorage.removeItem(this.USER_KEY);
  },
  isLoggedIn() {
    return Boolean(this.token());
  },
};

class ApiClientError extends Error {
  constructor(message, status, details) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

/** True if a request was cancelled by the caller (not a real failure). */
class ApiAbortError extends Error {
  constructor() {
    super('Request cancelled');
    this.aborted = true;
  }
}

function devLog(method, path, outcome) {
  // Safe by construction: only method, path, and a status/outcome word are
  // ever logged — never headers, body, or the auth token — and only when
  // explicitly opted into via config.js.
  if (window.API_DEBUG) {
    console.debug(`[api] ${method} ${path} -> ${outcome}`);
  }
}

function isOnAuthPage() {
  return AUTH_PAGES.includes(window.location.pathname);
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Shown on any network-level failure — connection refused *or* a browser
 * CORS denial (both surface as a fetch TypeError with no HTTP response, so
 * the user needs the backend URL AND the page's own origin checked).
 */
const NETWORK_ERROR_MSG =
  'Could not reach the server. Confirm the backend is running and API_BASE_URL is correct. ' +
  'If this page was opened from file:// or a port other than http://localhost:5000, a CORS block can look exactly like this error. ' +
  'Open it via http://localhost:5000 (same origin, no CORS involved) and keep that exact host in the URL bar — a page at ' +
  'http://[::1]:5000 (IPv6 localhost) or http://127.0.0.1:5000 is a different origin from http://localhost:5000/api and will be blocked.';

/**
 * A GET is safe to retry (it doesn't change server state); a POST/PUT/
 * PATCH/DELETE generally is not (retrying could double-submit a complaint,
 * double-assign staff, etc.), so retry is restricted to GET only, and only
 * for transient failures — never for 4xx, which will fail identically on
 * a second try.
 */
function isSafeToRetry(method, status) {
  if (method !== 'GET') return false;
  if (status === 0) return true; // network failure, no response reached us
  return status === 502 || status === 503 || status === 504;
}

/**
 * Core request helper. Returns the parsed `data` field of a successful
 * response; throws ApiClientError (with .status / .details) otherwise, or
 * ApiAbortError if the caller's own signal cancelled the request.
 *
 * options:
 *   method, body, isForm  — as before
 *   signal                — an external AbortSignal (e.g. to cancel a
 *                            superseded list request when filters change)
 *   skipRetry              — opt out of the default safe-GET retry
 */
async function apiRequest(path, { method = 'GET', body = null, isForm = false, signal = null, skipRetry = false } = {}) {
  const headers = {};
  const token = Session.token();
  if (token) headers.Authorization = `Bearer ${token}`;
  if (!isForm && body) headers['Content-Type'] = 'application/json';

  const attemptOnce = async () => {
    const timeoutController = new AbortController();
    const timeoutId = setTimeout(() => timeoutController.abort('timeout'), API_TIMEOUT_MS);

    // Combine the caller's cancellation signal (if any) with our own
    // timeout, so either one aborts the same underlying fetch.
    const onExternalAbort = () => timeoutController.abort('cancelled');
    if (signal) {
      if (signal.aborted) timeoutController.abort('cancelled');
      else signal.addEventListener('abort', onExternalAbort);
    }

    try {
      const res = await fetch(`${API_BASE_URL}${path}`, {
        method,
        headers,
        body: body ? (isForm ? body : JSON.stringify(body)) : undefined,
        signal: timeoutController.signal,
      });

      let payload = null;
      try {
        payload = await res.json();
      } catch (parseErr) {
        // non-JSON response (e.g. a proxy error page) — fall through with no payload
      }

      return { res, payload };
    } finally {
      clearTimeout(timeoutId);
      if (signal) signal.removeEventListener('abort', onExternalAbort);
    }
  };

  let res, payload;
  try {
    ({ res, payload } = await attemptOnce());
  } catch (networkErr) {
    if (signal && signal.aborted) {
      devLog(method, path, 'CANCELLED');
      throw new ApiAbortError();
    }
    if (networkErr.name === 'AbortError' || timeoutFired(networkErr)) {
      devLog(method, path, 'TIMEOUT');
      throw new ApiClientError('The request took too long to respond. Check your connection and try again.', 0, null);
    }

    // Network failure reaching the server at all — retry once if this is a safe GET
    if (!skipRetry && isSafeToRetry(method, 0)) {
      devLog(method, path, 'NETWORK ERROR — retrying once');
      await sleep(400);
      try {
        ({ res, payload } = await attemptOnce());
      } catch (retryErr) {
        devLog(method, path, 'NETWORK ERROR (after retry)');
        throw new ApiClientError(NETWORK_ERROR_MSG, 0, null);
      }
    } else {
      devLog(method, path, 'NETWORK ERROR');
      throw new ApiClientError(NETWORK_ERROR_MSG, 0, null);
    }
  }

  // Transient server error on a safe GET — retry once before giving up
  if (!skipRetry && isSafeToRetry(method, res.status)) {
    devLog(method, path, `${res.status} — retrying once`);
    await sleep(400);
    try {
      ({ res, payload } = await attemptOnce());
    } catch (retryErr) {
      // fall through with the original res/payload from the first attempt
    }
  }

  devLog(method, path, res.status);

  if (!res.ok || !payload || payload.success === false) {
    const message = (payload && payload.message) || `Request failed (${res.status})`;
    if (res.status === 401 && token) {
      // Session is no longer valid (expired/invalid token, or account
      // deactivated) — clear it and send the user back to sign in, unless
      // they're already on a public auth page.
      Session.clear();
      if (!isOnAuthPage()) {
        window.location.href = '/login.html?session_expired=1';
      }
    }
    throw new ApiClientError(message, res.status, payload && payload.details);
  }

  return payload.data;
}

// Helper: some browsers/environments throw a generic error rather than a
// named AbortError when a signal aborts before the fetch even starts.
function timeoutFired(err) {
  return err && (err.name === 'AbortError' || /aborted/i.test(err.message || ''));
}

const Api = {
  // Auth
  checkEmail: (body) => apiRequest('/auth/check-email', { method: 'POST', body }),
  login: (body) => apiRequest('/auth/login', { method: 'POST', body }),
  requestLoginOtp: (body) => apiRequest('/auth/otp/request', { method: 'POST', body }),
  verifyLoginOtp: (body) => apiRequest('/auth/otp/verify', { method: 'POST', body }),
  logout: () => apiRequest('/auth/logout', { method: 'POST' }),
  forgotPassword: (body) => apiRequest('/auth/forgot-password', { method: 'POST', body }),
  resetPassword: (body) => apiRequest('/auth/reset-password', { method: 'POST', body }),
  getProfile: () => apiRequest('/auth/profile'),
  updateProfile: (body) => apiRequest('/auth/profile', { method: 'PUT', body }),
  changePassword: (body) => apiRequest('/auth/change-password', { method: 'PUT', body }),

  // Complaints (role-scoped server-side). `signal` is optional — pass an
  // AbortSignal to make a list request cancellable (see resident/staff/
  // admin .js: superseded filter/search requests are aborted in-flight).
  listComplaints: (query = '', signal = null) => apiRequest(`/complaints${query}`, { signal }),
  getCategories: () => apiRequest('/complaints/categories'),
  getComplaint: (id) => apiRequest(`/complaints/${id}`),
  getHistory: (id) => apiRequest(`/complaints/${id}/history`),
  createComplaint: (body) => apiRequest('/complaints', { method: 'POST', body }),
  addRemark: (id, body) => apiRequest(`/complaints/${id}/remarks`, { method: 'POST', body }),
  confirmComplaint: (id) => apiRequest(`/complaints/${id}/confirm`, { method: 'PATCH' }),
  reopenComplaint: (id, body) => apiRequest(`/complaints/${id}/reopen`, { method: 'PATCH', body }),
  rateComplaint: (id, body) => apiRequest(`/complaints/${id}/rate`, { method: 'POST', body }),
  uploadEvidence: (id, formData) => apiRequest(`/complaints/${id}/evidence`, { method: 'POST', body: formData, isForm: true }),
  listEvidence: (id) => apiRequest(`/complaints/${id}/evidence`),

  // Admin
  adminDashboard: () => apiRequest('/admin/dashboard'),
  adminListComplaints: (query = '', signal = null) => apiRequest(`/admin/complaints${query}`, { signal }),
  verifyComplaint: (id, body) => apiRequest(`/admin/complaints/${id}/verify`, { method: 'PATCH', body }),
  assignComplaint: (id, body) => apiRequest(`/admin/complaints/${id}/assign`, { method: 'PATCH', body }),
  updatePriority: (id, body) => apiRequest(`/admin/complaints/${id}/priority`, { method: 'PATCH', body }),
  rejectComplaint: (id, body) => apiRequest(`/admin/complaints/${id}/reject`, { method: 'PATCH', body }),
  listUsers: (query = '', signal = null) => apiRequest(`/admin/users${query}`, { signal }),
  listStaff: () => apiRequest('/admin/staff'),
  getReports: () => apiRequest('/admin/reports'),
  getAuditLogs: () => apiRequest('/admin/audit-logs'),
  createUser: (body) => apiRequest('/users', { method: 'POST', body }),
  updateUser: (id, body) => apiRequest(`/users/${id}`, { method: 'PUT', body }),
  deleteUser: (id) => apiRequest(`/users/${id}`, { method: 'DELETE' }),
  updateUserStatus: (id, body) => apiRequest(`/users/${id}/status`, { method: 'PATCH', body }),
  assignApartment: (id, body) => apiRequest(`/users/${id}/apartment`, { method: 'PUT', body }),
  listApartments: () => apiRequest('/apartments'),
  createApartment: (body) => apiRequest('/apartments', { method: 'POST', body }),
  listAnnouncements: () => apiRequest('/admin/announcements'),
  createAnnouncement: (body) => apiRequest('/admin/announcements', { method: 'POST', body }),

  // Staff
  staffDashboard: () => apiRequest('/staff/dashboard'),
  staffComplaints: (query = '', signal = null) => apiRequest(`/staff/complaints${query}`, { signal }),
  staffAccept: (id) => apiRequest(`/staff/complaints/${id}/accept`, { method: 'PATCH' }),
  staffResolve: (id, body) => apiRequest(`/staff/complaints/${id}/resolve`, { method: 'PATCH', body }),

  // Item recovery (resident + admin; role enforced server-side)
  recoveryCreate: (formData) => apiRequest('/recovery', { method: 'POST', body: formData, isForm: true }),
  recoveryMine: () => apiRequest('/recovery/mine'),
  recoveryGet: (id) => apiRequest(`/recovery/${id}`),
  recoveryCourierCharge: () => apiRequest('/recovery/courier-charge'),
  recoveryChooseMethod: (id, body) => apiRequest(`/recovery/${id}/delivery-method`, { method: 'POST', body }),
  recoveryCourierDetails: (id, body) => apiRequest(`/recovery/${id}/courier-details`, { method: 'PUT', body }),
  recoveryInitiatePayment: (id) => apiRequest(`/recovery/${id}/payment/initiate`, { method: 'POST' }),
  recoveryMockPayment: (id, body) => apiRequest(`/recovery/${id}/payment/mock-result`, { method: 'POST', body }),
  recoveryConfirmReceived: (id) => apiRequest(`/recovery/${id}/confirm-received`, { method: 'POST' }),
  recoveryAdminList: (query = '', signal = null) => apiRequest(`/recovery/admin/list${query}`, { signal }),
  recoveryStats: () => apiRequest('/recovery/admin/stats'),
  recoverySettings: () => apiRequest('/recovery/admin/settings'),
  recoveryUpdateSettings: (body) => apiRequest('/recovery/admin/settings', { method: 'PUT', body }),
  recoveryStart: (id, body) => apiRequest(`/recovery/${id}/start-verification`, { method: 'PATCH', body }),
  recoveryVerify: (id, formData) => apiRequest(`/recovery/${id}/verify`, { method: 'PATCH', body: formData, isForm: true }),
  recoveryFoundPhoto: (id, formData) => apiRequest(`/recovery/${id}/found-photo`, { method: 'POST', body: formData, isForm: true }),
  recoveryRemarks: (id, body) => apiRequest(`/recovery/${id}/remarks`, { method: 'PATCH', body }),
  recoveryConfirmPayment: (id, body) => apiRequest(`/recovery/${id}/payment/confirm`, { method: 'PATCH', body }),
  recoveryCourier: (id, body) => apiRequest(`/recovery/${id}/courier`, { method: 'PATCH', body }),
  recoveryMarkCollected: (id, body) => apiRequest(`/recovery/${id}/mark-collected`, { method: 'PATCH', body }),
  recoveryClose: (id, body) => apiRequest(`/recovery/${id}/close`, { method: 'PATCH', body }),

  // Work time, evidence, announcements, apartments, reports, audit (redesign)
  getWorkLog: (id) => apiRequest(`/complaints/${id}/work-log`),
  staffStartWork: (id) => apiRequest(`/staff/complaints/${id}/start-work`, { method: 'POST' }),
  staffPauseWork: (id, body) => apiRequest(`/staff/complaints/${id}/pause-work`, { method: 'POST', body: body || { reason: '' } }),
  staffResumeWork: (id) => apiRequest(`/staff/complaints/${id}/resume-work`, { method: 'POST' }),
  deleteEvidence: (evidenceId) => apiRequest(`/complaints/evidence/${evidenceId}`, { method: 'DELETE' }),
  updateComplaintStatus: (id, body) => apiRequest(`/complaints/${id}/status`, { method: 'PATCH', body }),
  announcements: () => apiRequest('/announcements'),
  announcementUnread: () => apiRequest('/announcements/unread-count'),
  announcementRead: (id) => apiRequest(`/announcements/${id}/read`, { method: 'POST' }),
  announcementReadAll: () => apiRequest('/announcements/read-all', { method: 'POST' }),
  updateAnnouncement: (id, body) => apiRequest(`/admin/announcements/${id}`, { method: 'PUT', body }),
  updateApartment: (id, body) => apiRequest(`/apartments/${id}`, { method: 'PUT', body }),
  reportCategory: () => apiRequest('/reports/category'),
  reportStatus: () => apiRequest('/reports/status'),
  reportStaff: () => apiRequest('/reports/staff-performance'),
  reportTrends: () => apiRequest('/reports/trends'),
  reportResolution: () => apiRequest('/reports/resolution-time'),
  reportOverdue: () => apiRequest('/reports/overdue'),
  auditSearch: (query = '') => apiRequest(`/admin/audit-logs${query}`),
  getPreferences: () => apiRequest('/notifications/preferences'),
  updatePreferences: (body) => apiRequest('/notifications/preferences', { method: 'PUT', body }),

  // Notifications
  listNotifications: (query = '') => apiRequest(`/notifications${query}`),
  unreadNotifications: () => apiRequest('/notifications/unread'),
  markNotificationRead: (id) => apiRequest(`/notifications/${id}/read`, { method: 'PATCH' }),
  markAllNotificationsRead: () => apiRequest('/notifications/read-all', { method: 'PATCH' }),
};


/* =====================================================================
   SecureMedia — private photos/videos.
   Uploaded files are not public: GET /api/files/:name needs the signed-in user's token and
   the server checks they may see that complaint / recovery request. A plain <img src> cannot
   send an Authorization header (and the token must never go in a URL), so pages render
   <img data-secure-src="/uploads/NAME"> and links with data-secure-open="/uploads/NAME";
   this module fetches the file with the token and shows it from a temporary blob: URL.
   ===================================================================== */
const SecureMedia = (() => {
  const cache = new Map(); // stored path -> Promise<blob URL>

  function fileName(storedPath) {
    const m = /^\/uploads\/([A-Za-z0-9][A-Za-z0-9._-]*)$/.exec(storedPath || '');
    return m ? m[1] : null;
  }

  function blobUrl(storedPath) {
    const name = fileName(storedPath);
    if (!name) return Promise.reject(new Error('Not a stored file'));
    if (!cache.has(storedPath)) {
      const token = Session.token();
      const request = fetch(`${API_BASE_URL}/files/${encodeURIComponent(name)}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      }).then(async (res) => {
        if (!res.ok) throw new Error(`File request failed (${res.status})`);
        return URL.createObjectURL(await res.blob());
      });
      request.catch(() => cache.delete(storedPath)); // allow a later retry
      cache.set(storedPath, request);
    }
    return cache.get(storedPath);
  }

  function hydrate(root) {
    (root.querySelectorAll ? root.querySelectorAll('[data-secure-src]:not([data-secure-state])') : []).forEach((el) => {
      el.setAttribute('data-secure-state', 'loading');
      blobUrl(el.getAttribute('data-secure-src')).then((url) => {
        el.src = url;
        el.setAttribute('data-secure-state', 'ready');
      }).catch(() => {
        el.setAttribute('data-secure-state', 'error');
        if (el.tagName === 'IMG') el.alt = el.alt || 'This image is not available';
        el.title = 'This file could not be loaded';
      });
    });
  }

  // Pages build their markup with innerHTML at any time, so watch for new elements.
  const start = () => {
    hydrate(document);
    new MutationObserver((records) => {
      records.forEach((r) => r.addedNodes.forEach((n) => { if (n.nodeType === 1) hydrate(n); }));
    }).observe(document.documentElement, { childList: true, subtree: true });
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();

  // Links open the file in a new tab. The tab is opened inside the click (so popup
  // blockers allow it) and pointed at the blob once it has been fetched.
  document.addEventListener('click', (e) => {
    const link = e.target.closest && e.target.closest('[data-secure-open]');
    if (!link) return;
    e.preventDefault();
    const tab = window.open('', '_blank');
    blobUrl(link.getAttribute('data-secure-open')).then((url) => {
      if (tab) tab.location.href = url;
      else window.location.href = url;
    }).catch(() => {
      if (tab) tab.close();
      if (typeof toast === 'function') toast('This file could not be opened');
    });
  });

  return { blobUrl, hydrate };
})();
