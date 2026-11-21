/**
 * Start-up configuration check. Runs before the server listens, so a missing or
 * placeholder setting stops the process with a clear message instead of failing
 * on the first request. Only variable NAMES are ever printed — never values.
 */
const PLACEHOLDER = /replace-with|your-|changeme|change-me|example\.com$/i;

function validateEnv(env = process.env) {
  const production = env.NODE_ENV === 'production';
  const errors = [];
  const warnings = [];
  const missing = (k) => env[k] === undefined || String(env[k]).trim() === '';

  // Always required.
  ['DB_NAME', 'DB_USER'].forEach((k) => { if (missing(k)) errors.push(`${k} is not set`); });
  if (env.DB_PASSWORD === undefined) errors.push('DB_PASSWORD is not set (use an empty value only for a passwordless local database)');
  if (missing('JWT_SECRET')) errors.push('JWT_SECRET is not set');
  else {
    if (PLACEHOLDER.test(env.JWT_SECRET)) errors.push('JWT_SECRET is still the example placeholder');
    else if (env.JWT_SECRET.length < 32) (production ? errors : warnings).push('JWT_SECRET is shorter than 32 characters; use a long random value');
  }
  if (env.PORT && !Number.isInteger(Number(env.PORT))) errors.push('PORT is not a number');
  if (env.DB_PORT && !Number.isInteger(Number(env.DB_PORT))) errors.push('DB_PORT is not a number');

  // Email: required in production, optional (with a warning) in development.
  const smtp = ['SMTP_HOST', 'SMTP_PORT', 'SMTP_USER', 'SMTP_PASS', 'SMTP_FROM'];
  const smtpMissing = smtp.filter(missing);
  if (smtpMissing.length) {
    const msg = `Email is not fully configured (${smtpMissing.join(', ')} missing): sign-in codes and reset emails will be unavailable`;
    (production ? errors : warnings).push(msg);
  } else if (PLACEHOLDER.test(env.SMTP_USER) || PLACEHOLDER.test(env.SMTP_PASS)) {
    (production ? errors : warnings).push('SMTP_USER / SMTP_PASS still look like example placeholders');
  }

  // Production-only requirements.
  if (production) {
    if (missing('FRONTEND_URL')) errors.push('FRONTEND_URL is not set (used in password-reset links)');
    else if (!/^https:\/\//i.test(env.FRONTEND_URL) && env.ALLOW_INSECURE_FRONTEND_URL !== 'true') {
      warnings.push('FRONTEND_URL is not https:// — reset links would be sent over plain HTTP');
    }
    if (missing('CORS_ORIGIN') && missing('FRONTEND_URL')) errors.push('CORS_ORIGIN is not set');
  }

  return { errors, warnings, production };
}

module.exports = { validateEnv };
