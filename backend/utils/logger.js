/**
 * Small structured logger. One JSON object per line, so it is easy to grep and
 * easy to ship to a log service later.
 *
 * Safety rules baked in:
 *   - it logs ONLY the fields passed in — never a request body, headers or cookies;
 *   - the query string is stripped from paths (tokens can ride in query strings);
 *   - any configured secret value that ends up inside a message is masked.
 */
const SECRET_ENV = ['JWT_SECRET', 'DB_PASSWORD', 'SMTP_PASS', 'SMTP_USER'];

function mask(text) {
  let out = String(text == null ? '' : text);
  SECRET_ENV.forEach((k) => {
    const v = process.env[k];
    if (v && v.length >= 4) out = out.split(v).join('***');
  });
  return out.replace(/Bearer\s+[A-Za-z0-9._~+/=-]+/gi, 'Bearer ***').replace(/\s+/g, ' ').trim();
}

function write(level, fields) {
  const line = JSON.stringify({ ts: new Date().toISOString(), level, ...fields });
  (level === 'error' ? console.error : level === 'warn' ? console.warn : console.log)(line);
}

const pathOnly = (req) => String((req && (req.originalUrl || req.url)) || '').split('?')[0];

/** Logs a failed request. Never includes the body, headers or cookies. */
function logRequestError(req, { status, code, err }) {
  const fields = {
    requestId: req && req.id,
    method: req && req.method,
    path: pathOnly(req),
    status,
    userId: (req && req.user && req.user.user_id) || null,
    code,
  };
  // Server faults get the (masked) message and stack so they can be diagnosed;
  // expected client errors (4xx) only get the code.
  if (status >= 500 && err) {
    fields.error = mask(err.message);
    if (err.stack) fields.stack = mask(err.stack).slice(0, 1500);
  }
  write(status >= 500 ? 'error' : 'warn', fields);
}

const info = (message, fields = {}) => write('info', { message: mask(message), ...fields });
const warn = (message, fields = {}) => write('warn', { message: mask(message), ...fields });
const error = (message, fields = {}) => write('error', { message: mask(message), ...fields });

module.exports = { logRequestError, info, warn, error, mask, pathOnly };
