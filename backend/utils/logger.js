/**
 * Small structured logger. One JSON object per line, so it is easy to grep and
 * easy to ship to a log service later.
 *
 * Safety rules:
 *   - logs only explicitly passed fields;
 *   - strips query strings from request paths;
 *   - masks configured secrets in log messages and stack traces.
 */

const SECRET_ENV = [
  'JWT_SECRET',
  'DB_PASSWORD',
  'DB_USER',
  'RESEND_API_KEY'
];

function mask(text) {
  let out = String(text == null ? '' : text);

  SECRET_ENV.forEach((key) => {
    const value = process.env[key];

    if (value && value.length >= 4) {
      out = out.split(value).join('***');
    }
  });

  return out
    .replace(/Bearer\s+[A-Za-z0-9._~+/=-]+/gi, 'Bearer ***')
    .replace(/\s+/g, ' ')
    .trim();
}

function write(level, fields) {
  const line = JSON.stringify({
    ts: new Date().toISOString(),
    level,
    ...fields
  });

  (
    level === 'error'
      ? console.error
      : level === 'warn'
        ? console.warn
        : console.log
  )(line);
}

const pathOnly = (req) =>
  String((req && (req.originalUrl || req.url)) || '').split('?')[0];

/** Logs a failed request without including its body, headers or cookies. */
function logRequestError(req, { status, code, err }) {
  const fields = {
    requestId: req && req.id,
    method: req && req.method,
    path: pathOnly(req),
    status,
    userId: (req && req.user && req.user.user_id) || null,
    code
  };

  if (status >= 500 && err) {
    fields.error = mask(err.message);

    if (err.stack) {
      fields.stack = mask(err.stack).slice(0, 1500);
    }
  }

  write(status >= 500 ? 'error' : 'warn', fields);
}

const info = (message, fields = {}) =>
  write('info', { message: mask(message), ...fields });

const warn = (message, fields = {}) =>
  write('warn', { message: mask(message), ...fields });

const error = (message, fields = {}) =>
  write('error', { message: mask(message), ...fields });

module.exports = {
  logRequestError,
  info,
  warn,
  error,
  mask,
  pathOnly
};