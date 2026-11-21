const { Op } = require('sequelize');
const { Announcement, AnnouncementRead, User } = require('../models');
const ApiError = require('../utils/ApiError');
const catchAsync = require('../utils/catchAsync');
const ApiResponse = require('../utils/ApiResponse');
const { notifyByAudience } = require('../utils/notify');
const { logAdminAction } = require('../utils/audit');

exports.listAnnouncements = catchAsync(async (req, res) => {
  const announcements = await Announcement.findAll({
    include: [{ model: User, as: 'admin', attributes: ['user_id', 'full_name'] }],
    order: [['created_at', 'DESC']],
    limit: 50,
  });
  return ApiResponse.success(res, 200, 'Announcements fetched', announcements);
});

exports.createAnnouncement = catchAsync(async (req, res) => {
  const { title, message, audience = 'all' } = req.body;

  const announcement = await Announcement.create({
    admin_id: req.user.user_id,
    title,
    message,
    audience,
  });

  await notifyByAudience({
    audience,
    type: audience === 'maintenance_staff' ? 'maintenance_notice' : 'announcement',
    title,
    message,
  });

  await logAdminAction({
    adminId: req.user.user_id,
    action: 'create_announcement',
    targetType: 'announcement',
    targetId: announcement.announcement_id,
    details: `audience=${audience}`,
  });

  return ApiResponse.success(res, 201, 'Announcement sent', announcement);
});

// ---------------------------------------------------------------------
// Per-user view (residents, staff, admin) with read / unread tracking
// ---------------------------------------------------------------------
const audiencesFor = (role) => (role === 'admin' ? ['all', 'resident', 'maintenance_staff'] : ['all', role]);

exports.listForUser = catchAsync(async (req, res) => {
  const rows = await Announcement.findAll({
    where: { audience: { [Op.in]: audiencesFor(req.user.role) } },
    include: [{ model: User, as: 'admin', attributes: ['user_id', 'full_name'] }],
    order: [['created_at', 'DESC']],
    limit: 100,
  });
  const reads = rows.length
    ? await AnnouncementRead.findAll({ where: { user_id: req.user.user_id, announcement_id: rows.map((r) => r.announcement_id) } })
    : [];
  const readIds = new Set(reads.map((r) => r.announcement_id));
  const data = rows.map((r) => ({ ...r.toJSON(), is_read: readIds.has(r.announcement_id) }));
  return ApiResponse.success(res, 200, 'Announcements fetched', data);
});

exports.unreadCount = catchAsync(async (req, res) => {
  const total = await Announcement.count({ where: { audience: { [Op.in]: audiencesFor(req.user.role) } } });
  const read = await AnnouncementRead.count({
    where: { user_id: req.user.user_id },
    include: [{ model: Announcement, required: true, where: { audience: { [Op.in]: audiencesFor(req.user.role) } } }],
  });
  return ApiResponse.success(res, 200, 'Unread count', { unread: Math.max(0, total - read) });
});

exports.markRead = catchAsync(async (req, res) => {
  const announcement = await Announcement.findOne({
    where: { announcement_id: req.params.id, audience: { [Op.in]: audiencesFor(req.user.role) } },
  });
  if (!announcement) throw new ApiError(404, 'Announcement not found');
  await AnnouncementRead.findOrCreate({
    where: { announcement_id: announcement.announcement_id, user_id: req.user.user_id },
  });
  return ApiResponse.success(res, 200, 'Marked as read');
});

exports.markAllRead = catchAsync(async (req, res) => {
  const rows = await Announcement.findAll({ where: { audience: { [Op.in]: audiencesFor(req.user.role) } }, attributes: ['announcement_id'] });
  // One INSERT IGNORE (the pair is the primary key, so already-read rows are skipped).
  await AnnouncementRead.bulkCreate(
    rows.map((r) => ({ announcement_id: r.announcement_id, user_id: req.user.user_id })),
    { ignoreDuplicates: true },
  );
  return ApiResponse.success(res, 200, 'All marked as read');
});

exports.updateAnnouncement = catchAsync(async (req, res) => {
  const announcement = await Announcement.findByPk(req.params.id);
  if (!announcement) throw new ApiError(404, 'Announcement not found');
  const { title, message, audience } = req.body;
  await announcement.update({
    title,
    message,
    audience: audience || announcement.audience,
    updated_at: new Date(),
    updated_by: req.user.user_id,
  });
  await logAdminAction({
    adminId: req.user.user_id,
    action: 'update_announcement',
    targetType: 'announcement',
    targetId: announcement.announcement_id,
    details: `audience=${announcement.audience}`,
  });
  return ApiResponse.success(res, 200, 'Announcement updated', announcement);
});
