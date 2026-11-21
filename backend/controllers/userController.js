const bcrypt = require('bcrypt');
const { Op, QueryTypes } = require('sequelize');
const { User, Apartment, ResidentApartment, Complaint, sequelize } = require('../models');
const catchAsync = require('../utils/catchAsync');
const ApiError = require('../utils/ApiError');
const ApiResponse = require('../utils/ApiResponse');
const { logAdminAction } = require('../utils/audit');
const { parsePagination, pageMeta } = require('../utils/pagination');

const SALT_ROUNDS = 12;

exports.listUsers = catchAsync(async (req, res) => {
  const { role, status, search } = req.query;
  // The admin screens load a whole residents dropdown at once, hence the higher ceiling here.
  const paging = parsePagination(req.query, { maxLimit: 200 });
  const where = {};
  if (role) where.role = role;
  if (status) where.status = status;
  if (search) {
    where[Op.or] = [
      { full_name: { [Op.like]: `%${search}%` } },
      { email: { [Op.like]: `%${search}%` } },
      { phone: { [Op.like]: `%${search}%` } },
    ];
  }

  const { rows, count } = await User.findAndCountAll({
    where,
    limit: paging.limit,
    offset: paging.offset,
    order: [['created_at', 'DESC']],
  });

  return ApiResponse.success(res, 200, 'Users fetched', { users: rows, ...pageMeta(count, paging) });
});

exports.getUser = catchAsync(async (req, res) => {
  const user = await User.findByPk(req.params.id);
  if (!user) throw new ApiError(404, 'User not found');
  return ApiResponse.success(res, 200, 'User fetched', user);
});

exports.createUser = catchAsync(async (req, res) => {
  const { full_name, email, phone, password, role, staff_category } = req.body;

  const existing = await User.findOne({ where: { [Op.or]: [{ email }, { phone }] } });
  if (existing) throw new ApiError(409, 'A user with this email or phone already exists');

  const password_hash = await bcrypt.hash(password, SALT_ROUNDS);
  // One transaction: the staff code is derived from the new user_id, so it
  // must be written together with the row. The unique indexes on email, phone
  // and staff_code also stop two simultaneous requests from creating twins
  // (the error handler turns that into a 409).
  const user = await User.sequelize.transaction(async (t) => {
    const created = await User.create({ full_name, email, phone, password_hash, role, staff_category }, { transaction: t });
    if (role === 'maintenance_staff') {
      await created.update({ staff_code: `STF-${String(created.user_id).padStart(4, '0')}` }, { transaction: t });
    }
    return created;
  });

  await logAdminAction({
    adminId: req.user.user_id,
    action: 'create_user',
    targetType: 'user',
    targetId: user.user_id,
  });

  return ApiResponse.success(res, 201, 'User created', user);
});

exports.updateUser = catchAsync(async (req, res) => {
  const user = await User.findByPk(req.params.id);
  if (!user) throw new ApiError(404, 'User not found');

  const { full_name, phone, staff_category } = req.body;
  await user.update({ full_name, phone, staff_category });

  return ApiResponse.success(res, 200, 'User updated', user);
});

exports.updateUserStatus = catchAsync(async (req, res) => {
  const { status } = req.body;

  if (Number(req.params.id) === req.user.user_id) {
    throw new ApiError(400, 'You cannot change the status of your own account');
  }

  const user = await User.findByPk(req.params.id);
  if (!user) throw new ApiError(404, 'User not found');

  const previousStatus = user.status;
  user.status = status;
  await user.save();

  await logAdminAction({
    adminId: req.user.user_id,
    action: 'update_user_status',
    targetType: 'user',
    targetId: user.user_id,
    details: `${previousStatus} -> ${status}`,
  });

  return ApiResponse.success(res, 200, 'User status updated', user);
});

// Every table that keeps a record pointing at a user. A person who appears in any of
// them is part of the building's history (complaints, evidence, audit trail, recovery
// requests, notifications, residency...) and must never be hard-deleted — several of
// these foreign keys would even CASCADE and silently erase that history.
const USER_REFERENCES = [
  ['complaints', 'resident_id'], ['complaints', 'assigned_staff_id'], ['complaints', 'verified_by'],
  ['complaint_history', 'updated_by'], ['complaint_evidence', 'uploaded_by'], ['complaint_work_logs', 'staff_id'],
  ['audit_logs', 'admin_id'], ['announcements', 'admin_id'], ['announcements', 'updated_by'],
  ['item_recovery_requests', 'resident_id'], ['item_recovery_requests', 'verified_by'],
  ['item_recovery_history', 'changed_by'], ['item_recovery_payment', 'confirmed_by'],
  ['notifications', 'user_id'], ['email_logs', 'user_id'], ['resident_apartment', 'user_id'],
  ['announcement_reads', 'user_id'], ['app_settings', 'updated_by'],
];

async function hasHistory(userId, transaction) {
  const checks = USER_REFERENCES.map(([table, column]) => `EXISTS (SELECT 1 FROM \`${table}\` WHERE \`${column}\` = :id)`);
  const [row] = await sequelize.query(`SELECT (${checks.join(' OR ')}) AS used`, {
    replacements: { id: userId }, type: QueryTypes.SELECT, transaction,
  });
  return Number(row.used) === 1;
}

exports.deleteUser = catchAsync(async (req, res) => {
  if (Number(req.params.id) === req.user.user_id) {
    throw new ApiError(400, 'You cannot delete your own account');
  }

  const user = await User.findByPk(req.params.id);
  if (!user) throw new ApiError(404, 'User not found');

  // Decide and act under one transaction with the user row locked, so the answer can't
  // change between "has no history" and the delete.
  const outcome = await sequelize.transaction(async (t) => {
    await User.findByPk(user.user_id, { attributes: ['user_id'], transaction: t, lock: t.LOCK.UPDATE });
    if (await hasHistory(user.user_id, t)) {
      if (user.status !== 'inactive') await user.update({ status: 'inactive' }, { transaction: t });
      return 'deactivated';
    }
    await user.destroy({ transaction: t });
    return 'deleted';
  });

  await logAdminAction({
    adminId: req.user.user_id,
    action: outcome === 'deleted' ? 'delete_user' : 'deactivate_user',
    targetType: 'user',
    targetId: req.params.id,
  });

  if (outcome === 'deactivated') {
    return ApiResponse.success(
      res, 200,
      'This account has history (complaints, records or notifications), so it was deactivated instead of deleted. Its records are kept and the person can no longer sign in.',
      { deleted: false, deactivated: true, user_id: user.user_id },
    );
  }
  return ApiResponse.success(res, 200, 'User deleted', { deleted: true, deactivated: false, user_id: user.user_id });
});

exports.getUserComplaints = catchAsync(async (req, res) => {
  const complaints = await Complaint.findAll({
    where: { resident_id: req.params.id },
    order: [['created_at', 'DESC']],
  });
  return ApiResponse.success(res, 200, 'Complaints fetched', complaints);
});

exports.assignApartment = catchAsync(async (req, res) => {
  const { apartment_id } = req.body;

  const user = await User.findByPk(req.params.id);
  if (!user) throw new ApiError(404, 'User not found');

  const apartment = await Apartment.findByPk(apartment_id);
  if (!apartment) throw new ApiError(404, 'Apartment not found');
  if (apartment.is_active === false) throw new ApiError(400, 'This apartment is inactive and cannot be assigned');

  await ResidentApartment.sequelize.transaction(async (t) => {
    // Clear the *previous* occupant of this apartment, and clear *this*
    // user's previous apartment (if any) — without the second update, a
    // resident who gets reassigned ends up with two rows marked current,
    // and ResidentApartment.findOne({ where: { is_current: true } }) in
    // complaintController picks whichever the DB happens to return first.
    await ResidentApartment.update(
      { is_current: false },
      { where: { apartment_id, is_current: true }, transaction: t },
    );
    await ResidentApartment.update(
      { is_current: false },
      { where: { user_id: user.user_id, is_current: true }, transaction: t },
    );
    await ResidentApartment.create({ user_id: user.user_id, apartment_id }, { transaction: t });
    await apartment.update({ occupancy_status: 'occupied' }, { transaction: t });
  });

  await logAdminAction({
    adminId: req.user.user_id,
    action: 'assign_apartment',
    targetType: 'user',
    targetId: user.user_id,
    details: `apartment_id=${apartment_id}`,
  });

  return ApiResponse.success(res, 200, 'Apartment assigned');
});
