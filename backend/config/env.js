/**
 * Start-up configuration check.
 * Supports Resend Email API.
 * Only variable names are printed, never secret values.
 */

const PLACEHOLDER = /replace-with|your-|changeme|change-me|example\.com$/i;

function validateEnv(env = process.env) {
  const production = env.NODE_ENV === 'production';
  const errors = [];
  const warnings = [];

  const missing = (key) =>
    env[key] === undefined || String(env[key]).trim() === '';

  // Database requirements
  ['DB_NAME', 'DB_USER'].forEach((key) => {
    if (missing(key)) errors.push(`${key} is not set`);
  });

  if (env.DB_PASSWORD === undefined) {
    errors.push('DB_PASSWORD is not set (use an empty value only for a passwordless local database)');
  }

  // JWT requirements
  if (missing('JWT_SECRET')) {
    errors.push('JWT_SECRET is not set');
  } else {
    if (PLACEHOLDER.test(env.JWT_SECRET)) {
      errors.push('JWT_SECRET is still the example placeholder');
    } else if (env.JWT_SECRET.length < 32) {
      (production ? errors : warnings).push(
        'JWT_SECRET is shorter than 32 characters; use a long random value'
      );
    }
  }

  // Port validation
  if (env.PORT && !Number.isInteger(Number(env.PORT))) {
    errors.push('PORT is not a number');
  }

  if (env.DB_PORT && !Number.isInteger(Number(env.DB_PORT))) {
    errors.push('DB_PORT is not a number');
  }

  // Resend email configuration
  if (missing('RESEND_API_KEY')) {
    const message = 'RESEND_API_KEY is not configured';
    (production ? errors : warnings).push(message);
  } else if (!/^re_/.test(env.RESEND_API_KEY)) {
    (production ? errors : warnings).push(
      'RESEND_API_KEY does not look like a valid Resend API key'
    );
  }

  if (missing('RESEND_FROM_EMAIL')) {
    const message = 'RESEND_FROM_EMAIL is not configured';
    (production ? errors : warnings).push(message);
  }

  // Production URL requirements
  if (production) {
    if (missing('FRONTEND_URL')) {
      errors.push('FRONTEND_URL is not set (used in password-reset links)');
    } else if (
      !/^https:\/\//i.test(env.FRONTEND_URL) &&
      env.ALLOW_INSECURE_FRONTEND_URL !== 'true'
    ) {
      warnings.push(
        'FRONTEND_URL is not https:// - reset links would be sent over plain HTTP'
      );
    }

    if (missing('CORS_ORIGIN') && missing('FRONTEND_URL')) {
      errors.push('CORS_ORIGIN is not set');
    }
  }

  return { errors, warnings, production };
}

module.exports = { validateEnv };