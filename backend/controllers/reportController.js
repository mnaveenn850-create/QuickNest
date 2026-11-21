const { Op } = require('sequelize');
const { QueryTypes } = require('sequelize');
const { Complaint, User, ComplaintCategory, sequelize } = require('../models');
const { findOverdueComplaints } = require('../utils/overdue');
const catchAsync = require('../utils/catchAsync');
const ApiResponse = require('../utils/ApiResponse');
const ApiError = require('../utils/ApiError');

// A CSV export is a snapshot, not an unbounded dump.
const MAX_EXPORT_ROWS = Number(process.env.MAX_EXPORT_ROWS) || 10000;

exports.getSummaryReport = catchAsync(async (req, res) => {
  const [total, pending, inProgress, resolved, closed, highPriority, emergency] = await Promise.all([
    Complaint.count(),
    Complaint.count({ where: { status: ['Submitted', 'Verified', 'Assigned'] } }),
    Complaint.count({ where: { status: 'In Progress' } }),
    Complaint.count({ where: { status: ['Resolved', 'Resident Confirmed'] } }),
    Complaint.count({ where: { status: 'Closed' } }),
    Complaint.count({ where: { priority: 'High' } }),
    Complaint.count({ where: { priority: 'Emergency' } }),
  ]);
  return ApiResponse.success(res, 200, 'Summary report', {
    total, pending, inProgress, resolved, closed, highPriority, emergency,
  });
});

exports.getCategoryReport = catchAsync(async (req, res) => {
  const rows = await Complaint.findAll({
    attributes: ['category_id', [sequelize.fn('COUNT', sequelize.col('Complaint.complaint_id')), 'count']],
    include: [{ model: ComplaintCategory, as: 'category', attributes: ['name'] }],
    group: ['category_id', 'category.category_id'],
  });
  return ApiResponse.success(res, 200, 'Category report', rows);
});

exports.getStatusReport = catchAsync(async (req, res) => {
  const rows = await Complaint.findAll({
    attributes: ['status', [sequelize.fn('COUNT', sequelize.col('complaint_id')), 'count']],
    group: ['status'],
  });
  return ApiResponse.success(res, 200, 'Status report', rows);
});

exports.getStaffPerformance = catchAsync(async (req, res) => {
  const rows = await Complaint.findAll({
    attributes: [
      'assigned_staff_id',
      [sequelize.fn('COUNT', sequelize.col('Complaint.complaint_id')), 'total_assigned'],
      [
        sequelize.fn(
          'SUM',
          sequelize.literal("CASE WHEN `Complaint`.`status` IN ('Resolved','Resident Confirmed','Closed') THEN 1 ELSE 0 END")
        ),
        'resolved',
      ],
    ],
    include: [{ model: User, as: 'assignedStaff', attributes: ['full_name'] }],
    where: { assigned_staff_id: { [Op.ne]: null } },
    group: ['assigned_staff_id', 'assignedStaff.user_id'],
  });
  return ApiResponse.success(res, 200, 'Staff performance', rows);
});

/** Last 12 calendar months: complaints raised vs resolved. */
exports.getTrends = catchAsync(async (req, res) => {
  const since = "DATE_SUB(DATE_FORMAT(CURDATE(), '%Y-%m-01'), INTERVAL 11 MONTH)";
  const [created, resolved] = await Promise.all([
    sequelize.query(`SELECT DATE_FORMAT(created_at, '%Y-%m') AS m, COUNT(*) AS c FROM complaints WHERE created_at >= ${since} GROUP BY m`, { type: QueryTypes.SELECT }),
    sequelize.query(`SELECT DATE_FORMAT(resolved_at, '%Y-%m') AS m, COUNT(*) AS c FROM complaints WHERE resolved_at IS NOT NULL AND resolved_at >= ${since} GROUP BY m`, { type: QueryTypes.SELECT }),
  ]);
  const createdMap = Object.fromEntries(created.map((r) => [r.m, Number(r.c)]));
  const resolvedMap = Object.fromEntries(resolved.map((r) => [r.m, Number(r.c)]));
  const months = [];
  const now = new Date();
  for (let i = 11; i >= 0; i -= 1) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    months.push({ month: key, created: createdMap[key] || 0, resolved: resolvedMap[key] || 0 });
  }
  return ApiResponse.success(res, 200, 'Monthly trend', months);
});

/** Average time from filing to resolution, overall / by category / by staff (minutes). */
exports.getResolutionTime = catchAsync(async (req, res) => {
  const diff = 'TIMESTAMPDIFF(MINUTE, c.created_at, c.resolved_at)';
  const [overall, byCategory, byStaff] = await Promise.all([
    sequelize.query(`SELECT AVG(${diff}) AS avg_minutes, COUNT(*) AS n FROM complaints c WHERE c.resolved_at IS NOT NULL`, { type: QueryTypes.SELECT }),
    sequelize.query(`SELECT cat.name AS name, AVG(${diff}) AS avg_minutes, COUNT(*) AS n FROM complaints c JOIN complaint_categories cat ON cat.category_id = c.category_id WHERE c.resolved_at IS NOT NULL GROUP BY cat.name ORDER BY avg_minutes DESC`, { type: QueryTypes.SELECT }),
    sequelize.query(`SELECT u.full_name AS name, AVG(${diff}) AS avg_minutes, COUNT(*) AS n FROM complaints c JOIN users u ON u.user_id = c.assigned_staff_id WHERE c.resolved_at IS NOT NULL GROUP BY u.user_id, u.full_name ORDER BY avg_minutes ASC`, { type: QueryTypes.SELECT }),
  ]);
  const num = (v) => (v === null || v === undefined ? null : Math.round(Number(v)));
  return ApiResponse.success(res, 200, 'Resolution time', {
    overall: { avg_minutes: num(overall[0].avg_minutes), n: Number(overall[0].n) },
    by_category: byCategory.map((r) => ({ name: r.name, avg_minutes: num(r.avg_minutes), n: Number(r.n) })),
    by_staff: byStaff.map((r) => ({ name: r.name, avg_minutes: num(r.avg_minutes), n: Number(r.n) })),
  });
});

exports.getOverdue = catchAsync(async (req, res) => {
  const rows = await findOverdueComplaints({
    include: [
      { model: User, as: 'assignedStaff', attributes: ['user_id', 'full_name'] },
      { model: ComplaintCategory, as: 'category', attributes: ['name'] },
    ],
    order: [['created_at', 'ASC']],
  });
  return ApiResponse.success(res, 200, 'Overdue complaints', rows);
});

// CSV cells that start with = + - @ are treated as formulas by spreadsheet
// apps; prefix them so exported text can never execute.
const csvCell = (value) => {
  let s = value === null || value === undefined ? '' : String(value);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const toCsv = (header, rows) => [header, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n');

exports.exportCsv = catchAsync(async (req, res) => {
  const { type = 'complaints', from, to } = req.query;
  let csv;
  if (type === 'complaints') {
    const where = {};
    if (from || to) {
      where.created_at = {};
      if (from) where.created_at[Op.gte] = new Date(`${from}T00:00:00`);
      if (to) where.created_at[Op.lte] = new Date(`${to}T23:59:59`);
    }
    const rows = await Complaint.findAll({
      where,
      include: [
        { model: User, as: 'resident', attributes: ['full_name'] },
        { model: User, as: 'assignedStaff', attributes: ['full_name'] },
        { model: ComplaintCategory, as: 'category', attributes: ['name'] },
      ],
      order: [['created_at', 'DESC']],
      limit: MAX_EXPORT_ROWS,
    });
    csv = toCsv(
      ['Complaint ID', 'Title', 'Category', 'Priority', 'Status', 'Resident', 'Assigned staff', 'Location', 'Created', 'Resolved', 'Closed', 'Rating'],
      rows.map((c) => [c.complaint_code, c.title, c.category && c.category.name, c.priority, c.status, c.resident && c.resident.full_name,
        c.assignedStaff && c.assignedStaff.full_name, c.location_area || c.location, c.created_at && c.created_at.toISOString(),
        c.resolved_at && c.resolved_at.toISOString(), c.closed_at && c.closed_at.toISOString(), c.rating]),
    );
  } else if (type === 'categories') {
    const rows = await sequelize.query('SELECT cat.name AS name, COUNT(*) AS n FROM complaints c JOIN complaint_categories cat ON cat.category_id = c.category_id GROUP BY cat.name ORDER BY n DESC', { type: QueryTypes.SELECT });
    csv = toCsv(['Category', 'Complaints'], rows.map((r) => [r.name, r.n]));
  } else if (type === 'staff') {
    const rows = await sequelize.query("SELECT u.full_name AS name, COUNT(*) AS total, SUM(CASE WHEN c.status IN ('Resolved','Resident Confirmed','Closed') THEN 1 ELSE 0 END) AS resolved FROM complaints c JOIN users u ON u.user_id = c.assigned_staff_id GROUP BY u.user_id, u.full_name", { type: QueryTypes.SELECT });
    csv = toCsv(['Staff', 'Assigned', 'Resolved'], rows.map((r) => [r.name, r.total, r.resolved]));
  } else {
    throw new ApiError(400, 'Unknown export type', null, 'VALIDATION_ERROR');
  }
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${type}-report.csv"`);
  return res.send(`\uFEFF${csv}`);
});
