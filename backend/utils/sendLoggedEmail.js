const sendEmail = require('./sendEmail');
const { EmailLog } = require('../models');

/**
 * Sends an email AND records the outcome in email_logs, truthfully:
 *   - status "sent" (with the provider's message ID) only after the SMTP
 *     server accepted the recipient;
 *   - status "failed" (with a credential-free error) in every other case.
 * Never throws: callers get { ok, messageId } or { ok:false, error } and decide
 * what the user sees. Writing the log row is separate from sending, so a
 * logging problem can never turn an accepted email into a "failed" one.
 */
module.exports = async function sendLoggedEmail({ userId, to, subject, html, notificationId = null }) {
  let result;
  try {
    const info = await sendEmail({ to, subject, html });
    result = { ok: true, messageId: info.messageId };
  } catch (err) {
    const error = sendEmail.safeError(err);
    console.error(`Email "${subject}" was not sent: ${error}`);
    result = { ok: false, error };
  }

  try {
    await EmailLog.create({
      user_id: userId,
      notification_id: notificationId,
      email_address: to,
      subject,
      status: result.ok ? 'sent' : 'failed',
      message_id: result.ok && result.messageId ? String(result.messageId).slice(0, 255) : null,
      error_message: result.ok ? null : result.error.slice(0, 500),
      sent_at: result.ok ? new Date() : null,
    });
  } catch (logErr) {
    console.error('Could not write the email log row:', logErr.message);
  }
  return result;
};
