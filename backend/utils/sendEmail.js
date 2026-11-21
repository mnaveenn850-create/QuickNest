const nodemailer = require('nodemailer');

// Nodemailer's default connection/greeting/socket timeouts are long enough
// that a hung SMTP server could stall the request that triggered the email
// (e.g. forgot-password) for minutes. Bound them explicitly so a slow or
// unreachable mail server fails fast instead.
const SMTP_TIMEOUT_MS = Number(process.env.SMTP_TIMEOUT_MS) || 10000;

const port = Number(process.env.SMTP_PORT) || 587;

const transporter = nodemailer.createTransport({
  host: process.env.SMTP_HOST,
  port,
  // Port 465 speaks TLS from the first byte; 587/25/2525 start plain and
  // upgrade with STARTTLS (nodemailer does that automatically when offered).
  secure: port === 465,
  auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined,
  connectionTimeout: SMTP_TIMEOUT_MS,
  greetingTimeout: SMTP_TIMEOUT_MS,
  socketTimeout: SMTP_TIMEOUT_MS,
});

/**
 * An error message that is safe to store, log or show to an operator: the SMTP
 * password and username are masked, whitespace is collapsed, and it is capped.
 */
function safeError(err) {
  let message = String((err && err.message) || err || 'Unknown error');
  [process.env.SMTP_PASS, process.env.SMTP_USER].filter(Boolean).forEach((secret) => {
    message = message.split(secret).join('***');
  });
  return message.replace(/\s+/g, ' ').trim().slice(0, 400);
}

// Failures that mean "the mail service itself is unusable" (bad login, server
// unreachable, TLS/DNS problems), as opposed to a problem with one recipient.
const SYSTEMIC_CODES = new Set(['EAUTH', 'ECONNECTION', 'ETIMEDOUT', 'ESOCKET', 'ECONNREFUSED', 'EDNS', 'ENOTFOUND', 'ECONNRESET', 'ETLS']);
const isSystemic = (err) => Boolean(err && (SYSTEMIC_CODES.has(err.code) || err.responseCode === 535));

// Cached answer to "can this server currently log in to the mail provider?"
// It does not depend on any recipient, so reporting it cannot leak whether an
// account exists. Failures are re-checked quickly; successes less often.
let health = { ok: null, at: 0, error: null };
const OK_TTL_MS = 5 * 60 * 1000;
const FAIL_TTL_MS = 30 * 1000;

async function checkMailReady({ force = false } = {}) {
  if (!process.env.SMTP_HOST) return { ok: false, error: 'SMTP is not configured (SMTP_HOST is missing)' };
  const ttl = health.ok ? OK_TTL_MS : FAIL_TTL_MS;
  if (!force && health.ok !== null && Date.now() - health.at < ttl) return health;
  try {
    await transporter.verify(); // connects, upgrades to TLS and authenticates; sends nothing
    health = { ok: true, at: Date.now(), error: null };
  } catch (err) {
    health = { ok: false, at: Date.now(), error: safeError(err) };
  }
  return health;
}

/**
 * Sends one email and returns what the SMTP server said. It only returns
 * normally when the server ACCEPTED the recipient; otherwise it throws, so a
 * caller can never record "sent" for a message the server did not take.
 */
async function sendEmail({ to, subject, html }) {
  let info;
  try {
    info = await transporter.sendMail({
      from: process.env.SMTP_FROM || 'no-reply@apartmentcomplaints.local',
      to,
      subject,
      html,
    });
  } catch (err) {
    if (isSystemic(err)) health = { ok: false, at: Date.now(), error: safeError(err) };
    const safe = new Error(safeError(err));
    safe.code = err.code;
    safe.responseCode = err.responseCode;
    throw safe;
  }

  const accepted = (info.accepted || []).map((a) => String(a).toLowerCase());
  if (!accepted.includes(String(to).toLowerCase())) {
    const why = (info.rejected || []).length ? 'the server rejected the recipient address' : 'the server did not confirm the recipient';
    throw new Error(`Email not accepted: ${why}`);
  }
  health = { ok: true, at: Date.now(), error: null };
  return { messageId: info.messageId || null, accepted: info.accepted, response: info.response || null };
}

module.exports = sendEmail;
module.exports.checkMailReady = checkMailReady;
module.exports.safeError = safeError;
module.exports.transporter = transporter;
