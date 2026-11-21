const { query } = require('express-validator');

// An empty value (`?page=`) is treated as "not provided", exactly like before.
const blankToUndefined = (v) => (v === '' ? undefined : v);
const opt = (name) => query(name).customSanitizer(blankToUndefined).optional();

const COMPLAINT_STATUSES = ['Submitted', 'Verified', 'Assigned', 'In Progress', 'Resolved', 'Resident Confirmed', 'Closed'];
const PRIORITIES = ['Low', 'Medium', 'High', 'Emergency'];
const ROLES = ['resident', 'admin', 'maintenance_staff'];
const USER_STATUSES = ['active', 'inactive', 'suspended'];

const page = opt('page').isInt({ min: 1, max: 100000 }).withMessage('page must be a whole number of 1 or more').toInt();
const limit = opt('limit').isInt({ min: 1 }).withMessage('limit must be a whole number of 1 or more').toInt();
const dateOnly = (name) => opt(name).isISO8601({ strict: true }).withMessage(`${name} must be a valid date (YYYY-MM-DD)`);
const text = (name, max = 100) => opt(name).isString().isLength({ max }).withMessage(`${name} must be at most ${max} characters`);

/** Just page + limit (notifications, recovery "mine", ...). */
const paginationRules = [page, limit];

const complaintListRules = [
  page, limit,
  opt('status').isIn(COMPLAINT_STATUSES).withMessage('Unknown status'),
  opt('priority').isIn(PRIORITIES).withMessage('Unknown priority'),
  opt('category_id').isInt({ min: 1 }).withMessage('category_id must be a positive whole number').toInt(),
  opt('sort').isIn(['newest', 'oldest', 'priority']).withMessage('sort must be newest, oldest or priority'),
];

const userListRules = [
  page, limit,
  opt('role').isIn(ROLES).withMessage('Unknown role'),
  opt('status').isIn(USER_STATUSES).withMessage('Unknown status'),
  text('search'),
];

const auditLogRules = [
  page, limit,
  text('action', 60), text('target_type', 60), text('q', 100),
  opt('admin_id').isInt({ min: 1 }).withMessage('admin_id must be a positive whole number'),
  dateOnly('from'), dateOnly('to'),
];

const reportRangeRules = [
  dateOnly('from'), dateOnly('to'),
  opt('type').isIn(['complaints', 'categories', 'staff']).withMessage('Unknown export type'),
];

module.exports = { paginationRules, complaintListRules, userListRules, auditLogRules, reportRangeRules };
