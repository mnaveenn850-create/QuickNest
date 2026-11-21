const { Op } = require('sequelize');
const { Complaint, User, AuditLog, sequelize } = require('../models');
const catchAsync = require('../utils/catchAsync');
const ApiResponse = require('../utils/ApiResponse');
const { parsePagination, pageMeta } = require('../utils/pagination');
const { checkOverdueComplaints, findOverdueComplaints } = require('../utils/overdue');

exports.dashboard = catchAsync(async (req, res) => {
  // Best-effort: there's no cron/scheduler in this project, so this piggybacks
  // on the one page every admin loads regularly. A failure here (or it just
  // being slow) should never break the dashboard itself.
  checkOverdueComplaints().catch((err) => console.error('Overdue complaint check failed:', err.message));

  const [total, pending, inProgress, resolved, closed, highPriority, emergency, totalResidents, totalStaff] =
    await Promise.all([
      Complaint.count(),
      Complaint.count({ where: { status: ['Submitted', 'Verified', 'Assigned'] } }),
      Complaint.count({ where: { status: 'In Progress' } }),
      Complaint.count({ where: { status: ['Resolved', 'Resident Confirmed'] } }),
      Complaint.count({ where: { status: 'Closed' } }),
      Complaint.count({ where: { priority: 'High' } }),
      Complaint.count({ where: { priority: 'Emergency' } }),
      User.count({ where: { role: 'resident' } }),
      User.count({ where: { role: 'maintenance_staff' } }),
    ]);

  return ApiResponse.success(res, 200, 'Dashboard fetched', {
    total, pending, inProgress, resolved, closed, highPriority, emergency, totalResidents, totalStaff,
    overdue: (await findOverdueComplaints({ attributes: ['complaint_id'] })).length,
  });
});

exports.getAuditLogs = catchAsync(async (req, res) => {
  const adminInclude = [{ model: User, as: 'admin', attributes: ['user_id', 'full_name', 'role'] }];

  // Original behaviour, kept for existing callers: latest 100, plain array.
  if (!req.query.page) {
    const logs = await AuditLog.findAll({ include: adminInclude, order: [['created_at', 'DESC']], limit: 100 });
    return ApiResponse.success(res, 200, 'Audit logs fetched', logs);
  }

  const paging = parsePagination(req.query, { defaultLimit: 25 });
  const { page, limit } = paging;
  const { action, target_type, admin_id, from, to, q } = req.query;

  const where = {};
  if (action) where.action = action;
  if (target_type) where.target_type = target_type;
  if (admin_id) where.admin_id = Number(admin_id);
  if (from || to) {
    where.created_at = {};
    if (from) where.created_at[Op.gte] = new Date(`${from}T00:00:00`);
    if (to) where.created_at[Op.lte] = new Date(`${to}T23:59:59`);
  }
  if (q) where.details = { [Op.like]: `%${q}%` };

  const { rows, count } = await AuditLog.findAndCountAll({
    where, include: adminInclude, order: [['created_at', 'DESC']], limit, offset: paging.offset,
  });
  const [actions, targets] = await Promise.all([
    AuditLog.findAll({ attributes: [[sequelize.fn('DISTINCT', sequelize.col('action')), 'action']], raw: true }),
    AuditLog.findAll({ attributes: [[sequelize.fn('DISTINCT', sequelize.col('target_type')), 'target_type']], raw: true }),
  ]);
  return ApiResponse.success(res, 200, 'Audit logs fetched', {
    logs: rows, ...pageMeta(count, paging),
    actions: actions.map((a) => a.action).sort(),
    target_types: targets.map((t) => t.target_type).sort(),
  });
});
