const { Op } = require('sequelize');
const { Complaint, User } = require('../models');
const { notifyUser, hasRecentNotification } = require('./notify');

// How long a complaint can sit in a non-terminal status before it's flagged
// as needing attention, scaled by how urgent it was reported as.
const OVERDUE_HOURS_BY_PRIORITY = {
  Emergency: 4,
  High: 24,
  Medium: 72,
  Low: 168,
};

const ACTIVE_STATUSES = ['Submitted', 'Verified', 'Assigned', 'In Progress'];

/** Active complaints older than their priority's allowance. */
function findOverdueComplaints(extra = {}) {
  return Complaint.findAll({
    ...extra,
    where: {
      status: { [Op.in]: ACTIVE_STATUSES },
      [Op.or]: Object.entries(OVERDUE_HOURS_BY_PRIORITY).map(([priority, hours]) => ({
        priority,
        created_at: { [Op.lt]: new Date(Date.now() - hours * 60 * 60 * 1000) },
      })),
    },
  });
}

/**
 * Finds complaints that have sat too long for their priority and notifies
 * admins — called opportunistically from the admin dashboard load rather
 * than a cron job, since this project has no scheduler. Re-notifying is
 * capped at once per admin per complaint per day (hasRecentNotification),
 * so refreshing the dashboard repeatedly doesn't spam the bell.
 */
async function checkOverdueComplaints() {
  const overdue = await findOverdueComplaints();

  if (!overdue.length) return;

  const admins = await User.findAll({ where: { role: 'admin', status: 'active' } });

  for (const complaint of overdue) {
    const ageHours = Math.floor((Date.now() - new Date(complaint.created_at).getTime()) / (60 * 60 * 1000));
    const message = `Complaint ${complaint.complaint_code} (${complaint.priority}) has been "${complaint.status}" for ${ageHours}h and needs attention.`;

    for (const admin of admins) {
      // eslint-disable-next-line no-await-in-loop
      const alreadyNotified = await hasRecentNotification({
        userId: admin.user_id,
        complaintId: complaint.complaint_id,
        type: 'complaint_overdue',
        withinHours: 24,
      });
      if (alreadyNotified) continue;

      // eslint-disable-next-line no-await-in-loop
      await notifyUser({
        userId: admin.user_id,
        complaintId: complaint.complaint_id,
        type: 'complaint_overdue',
        title: 'Complaint needs attention',
        message,
        priority: complaint.priority === 'Emergency' ? 'emergency' : 'high',
      });
    }
  }
}

module.exports = { checkOverdueComplaints, findOverdueComplaints, OVERDUE_HOURS_BY_PRIORITY };
