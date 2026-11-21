const { Notification, NotificationPreference, Complaint, RecoveryRequest } = require('../models');
const catchAsync = require('../utils/catchAsync');
const ApiError = require('../utils/ApiError');
const ApiResponse = require('../utils/ApiResponse');
const { parsePagination, pageMeta } = require('../utils/pagination');

exports.listNotifications = catchAsync(async (req, res) => {
  const paging = parsePagination(req.query);

  const { rows, count } = await Notification.findAndCountAll({
    where: { user_id: req.user.user_id },
    include: [
      { model: Complaint, attributes: ['complaint_id', 'complaint_code'] },
      { model: RecoveryRequest, attributes: ['id', 'request_id'] },
    ],
    order: [['created_at', 'DESC']],
    limit: paging.limit,
    offset: paging.offset,
  });
  return ApiResponse.success(res, 200, 'Notifications fetched', { notifications: rows, ...pageMeta(count, paging) });
});

exports.listUnread = catchAsync(async (req, res) => {
  const notifications = await Notification.findAll({
    where: { user_id: req.user.user_id, is_read: false },
    order: [['created_at', 'DESC']],
  });
  return ApiResponse.success(res, 200, 'Unread notifications fetched', notifications);
});

exports.markRead = catchAsync(async (req, res) => {
  const notification = await Notification.findOne({
    where: { notification_id: req.params.id, user_id: req.user.user_id },
  });
  if (!notification) throw new ApiError(404, 'Notification not found');

  notification.is_read = true;
  notification.read_at = new Date();
  await notification.save();

  return ApiResponse.success(res, 200, 'Notification marked read');
});

exports.markAllRead = catchAsync(async (req, res) => {
  await Notification.update(
    { is_read: true, read_at: new Date() },
    { where: { user_id: req.user.user_id, is_read: false } }
  );
  return ApiResponse.success(res, 200, 'All notifications marked read');
});

exports.deleteNotification = catchAsync(async (req, res) => {
  const notification = await Notification.findOne({
    where: { notification_id: req.params.id, user_id: req.user.user_id },
  });
  if (!notification) throw new ApiError(404, 'Notification not found');
  await notification.destroy();
  return ApiResponse.success(res, 200, 'Notification deleted');
});

exports.getPreferences = catchAsync(async (req, res) => {
  const prefs = await NotificationPreference.findByPk(req.user.user_id);
  return ApiResponse.success(res, 200, 'Preferences fetched', prefs || { email_enabled: true });
});

exports.updatePreferences = catchAsync(async (req, res) => {
  const { email_enabled, notify_status_change, notify_assignment, notify_resolution } = req.body;
  const [prefs] = await NotificationPreference.upsert({
    user_id: req.user.user_id,
    email_enabled,
    notify_status_change,
    notify_assignment,
    notify_resolution,
  });
  return ApiResponse.success(res, 200, 'Preferences updated', prefs);
});
