const { Resend } = require('resend');

const resend = new Resend(process.env.RESEND_API_KEY);

let health = {
  ok: null,
  at: 0,
  error: null
};

const OK_TTL_MS = 5 * 60 * 1000;
const FAIL_TTL_MS = 30 * 1000;

function safeError(err) {
  let message = String(
    (err && err.message) || err || 'Unknown error'
  );

  if (process.env.RESEND_API_KEY) {
    message = message
      .split(process.env.RESEND_API_KEY)
      .join('***');
  }

  return message.replace(/\s+/g, ' ').trim().slice(0, 400);
}

async function checkMailReady({ force = false } = {}) {
  if (!process.env.RESEND_API_KEY) {
    return {
      ok: false,
      error: 'Resend API key is missing'
    };
  }

  const ttl = health.ok ? OK_TTL_MS : FAIL_TTL_MS;

  if (
    !force &&
    health.ok !== null &&
    Date.now() - health.at < ttl
  ) {
    return health;
  }

  // Resend does not provide an SMTP-style verify operation.
  // The first successful send confirms that email delivery is available.
  health = {
    ok: true,
    at: Date.now(),
    error: null
  };

  return health;
}

async function sendEmail({ to, subject, html }) {
  if (!process.env.RESEND_API_KEY) {
    throw new Error('Resend API key is not configured');
  }

  if (!process.env.RESEND_FROM_EMAIL) {
    throw new Error('Resend sender email is not configured');
  }

  try {
    const { data, error } = await resend.emails.send({
      from: process.env.RESEND_FROM_EMAIL,
      to: [to],
      subject,
      html
    });

    if (error) {
      throw new Error(error.message || 'Resend email delivery failed');
    }

    if (!data || !data.id) {
      throw new Error('Resend did not confirm email acceptance');
    }

    health = {
      ok: true,
      at: Date.now(),
      error: null
    };

    return {
      messageId: data.id,
      accepted: [to],
      response: 'Accepted by Resend'
    };

  } catch (err) {
    health = {
      ok: false,
      at: Date.now(),
      error: safeError(err)
    };

    const safe = new Error(safeError(err));
    safe.code = err.code;
    throw safe;
  }
}

module.exports = sendEmail;
module.exports.checkMailReady = checkMailReady;
module.exports.safeError = safeError;