const { Op } = require('sequelize');
const { Notification, NotificationPreference, User } = require('../models');
const sendLoggedEmail = require('./sendLoggedEmail');
const { renderEmail } = require('./emailTemplate');
const log = require('./logger');

const RECOVERY_DETAIL_PATH = {
  resident: '/resident/recovery-detail.html',
  admin: '/admin/recovery-detail.html',
};

const COMPLAINT_DETAIL_PATH = {
  resident: '/resident/complaint-detail.html',
  maintenance_staff: '/staff/complaint-detail.html',
  admin: '/admin/complaint-detail.html',
};

/** Builds the email link/label for a notification, based on the recipient's role. */
function emailLink(user, { complaintId, recoveryRequestId }) {
  const detailPath = COMPLAINT_DETAIL_PATH[user.role];
  const recoveryPath = RECOVERY_DETAIL_PATH[user.role];
  if (recoveryRequestId && recoveryPath) {
    return { ctaUrl: `${process.env.FRONTEND_URL}${recoveryPath}?id=${recoveryRequestId}`, ctaLabel: 'View recovery request' };
  }
  if (complaintId && detailPath) {
    return { ctaUrl: `${process.env.FRONTEND_URL}${detailPath}?id=${complaintId}`, ctaLabel: 'View complaint' };
  }
  return {};
}

/**
 * Creates the in-app notification and (if the user wants email) sends the email.
 * `user` and `prefs` can be passed in when the caller already loaded them, which
 * avoids two queries per recipient when notifying many people.
 *
 * Notifications are best-effort side effects of something that has already
 * happened (a complaint was filed, a status changed). A failure here is logged and
 * returns null — it must never turn a completed action into an error response,
 * because the client would retry and risk duplicating the action.
 */
async function notifyUser({ userId, complaintId = null, recoveryRequestId = null, type, title, message, priority = 'normal', user = null, prefs }) {
  try {
    const notification = await Notification.create({
      user_id: userId,
      complaint_id: complaintId,
      recovery_request_id: recoveryRequestId,
      notification_type: type,
      title,
      message,
      priority,
    });

    const prefRow = prefs === undefined ? await NotificationPreference.findByPk(userId) : prefs;
    const emailEnabled = !prefRow || prefRow.email_enabled;

    if (emailEnabled) {
      const recipient = user || (await User.findByPk(userId));
      if (recipient) {
        // Sent and logged truthfully (status "sent" only if the SMTP server accepted it).
        await sendLoggedEmail({
          userId,
          notificationId: notification.notification_id,
          to: recipient.email,
          subject: title,
          html: renderEmail({
            heading: title,
            bodyLines: [message],
            ...emailLink(recipient, { complaintId, recoveryRequestId }),
          }),
        });
      }
    }
    return notification;
  } catch (err) {
    log.error('Notification failed', { type, userId, error: log.mask(err && err.message) });
    return null;
  }
}

/** Notifies many users with 2 lookups in total (users + preferences) instead of 2 per user. */
async function notifyMany(users, payload) {
  if (!users.length) return [];
  const prefs = await NotificationPreference.findAll({ where: { user_id: users.map((u) => u.user_id) } });
  const prefById = new Map(prefs.map((p) => [p.user_id, p]));
  return Promise.all(users.map((u) => notifyUser({ ...payload, userId: u.user_id, user: u, prefs: prefById.get(u.user_id) || null })));
}

/** Sends the same notification to every active admin (e.g. "new complaint filed"). */
async function notifyAdmins({ complaintId = null, recoveryRequestId = null, type, title, message, priority = 'normal' }) {
  const admins = await User.findAll({ where: { role: 'admin', status: 'active' } });
  return notifyMany(admins, { complaintId, recoveryRequestId, type, title, message, priority });
}

/** Sends the same notification to every active user matching a role (or all roles). */
async function notifyByAudience({ audience, type, title, message, priority = 'normal' }) {
  const where = { status: 'active' };
  if (audience && audience !== 'all') where.role = audience;
  const users = await User.findAll({ where });
  return notifyMany(users, { type, title, message, priority });
}

/**
 * True if `userId` already has a notification of `type` for `complaintId`
 * created within the last `withinHours` — used to stop recurring checks
 * (e.g. an overdue sweep on every dashboard load) from re-notifying the
 * same thing over and over.
 */
async function hasRecentNotification({ userId, complaintId, type, withinHours = 24 }) {
  const since = new Date(Date.now() - withinHours * 60 * 60 * 1000);
  const existing = await Notification.findOne({
    where: { user_id: userId, complaint_id: complaintId, notification_type: type, created_at: { [Op.gt]: since } },
  });
  return Boolean(existing);
}

module.exports = { notifyUser, notifyAdmins, notifyByAudience, hasRecentNotification };
