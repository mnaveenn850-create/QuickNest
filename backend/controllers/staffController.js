const { Complaint, ComplaintWorkLog, sequelize } = require('../models');
const catchAsync = require('../utils/catchAsync');
const ApiError = require('../utils/ApiError');
const ApiResponse = require('../utils/ApiResponse');
const { notifyUser } = require('../utils/notify');
const { summarize } = require('../utils/workTime');
const { transitionStatus } = require('./complaintController');

exports.dashboard = catchAsync(async (req, res) => {
  const staffId = req.user.user_id;
  const base = { assigned_staff_id: staffId };

  const [total, pending, inProgress, resolved, emergency] = await Promise.all([
    Complaint.count({ where: base }),
    Complaint.count({ where: { ...base, status: 'Assigned' } }),
    Complaint.count({ where: { ...base, status: 'In Progress' } }),
    Complaint.count({ where: { ...base, status: ['Resolved', 'Resident Confirmed', 'Closed'] } }),
    Complaint.count({ where: { ...base, priority: 'Emergency', status: ['Assigned', 'In Progress'] } }),
  ]);

  return ApiResponse.success(res, 200, 'Dashboard fetched', { total, pending, inProgress, resolved, emergency });
});

async function loadOwnComplaint(req) {
  const complaint = await Complaint.findByPk(req.params.id);
  if (!complaint) throw new ApiError(404, 'Complaint not found');
  if (complaint.assigned_staff_id !== req.user.user_id) {
    throw new ApiError(403, 'This complaint is not assigned to you');
  }
  return complaint;
}

async function currentWork(complaintId) {
  const logs = await ComplaintWorkLog.findAll({ where: { complaint_id: complaintId } });
  return summarize(logs);
}

async function logAndReply(res, complaint, req, action, message, reason = null) {
  await ComplaintWorkLog.create({
    complaint_id: complaint.complaint_id, staff_id: req.user.user_id, action, reason,
  });
  const logs = await ComplaintWorkLog.findAll({ where: { complaint_id: complaint.complaint_id } });
  return ApiResponse.success(res, 200, message, { complaint, summary: summarize(logs) });
}

exports.acceptComplaint = catchAsync(async (req, res) => {
  const complaint = await loadOwnComplaint(req);
  if (complaint.status !== 'Assigned') {
    throw new ApiError(400, 'Only newly assigned complaints can be accepted');
  }

  await transitionStatus(complaint, 'In Progress', req.user.user_id, 'Work accepted');

  return ApiResponse.success(res, 200, 'Work accepted', complaint);
});

exports.startWork = catchAsync(async (req, res) => {
  const complaint = await loadOwnComplaint(req);
  if (complaint.status !== 'In Progress') throw new ApiError(400, 'Accept the job before starting work');
  const { state } = await currentWork(complaint.complaint_id);
  if (state === 'working' || state === 'paused') throw new ApiError(400, 'Work has already been started');

  await ComplaintWorkLog.create({ complaint_id: complaint.complaint_id, staff_id: req.user.user_id, action: 'start', reason: null });
  await notifyUser({
    userId: complaint.resident_id,
    complaintId: complaint.complaint_id,
    type: 'work_started',
    title: 'Work has started',
    message: `${req.user.full_name} has started work on complaint ${complaint.complaint_code}.`,
  });
  const logs = await ComplaintWorkLog.findAll({ where: { complaint_id: complaint.complaint_id } });
  return ApiResponse.success(res, 200, 'Work started', { complaint, summary: summarize(logs) });
});

exports.pauseWork = catchAsync(async (req, res) => {
  const complaint = await loadOwnComplaint(req);
  const { state } = await currentWork(complaint.complaint_id);
  if (state !== 'working') throw new ApiError(400, 'Only a job in progress can be paused');
  return logAndReply(res, complaint, req, 'pause', 'Work paused', req.body.reason || null);
});

exports.resumeWork = catchAsync(async (req, res) => {
  const complaint = await loadOwnComplaint(req);
  const { state } = await currentWork(complaint.complaint_id);
  if (state !== 'paused') throw new ApiError(400, 'Only a paused job can be resumed');
  return logAndReply(res, complaint, req, 'resume', 'Work resumed');
});

exports.resolveComplaint = catchAsync(async (req, res) => {
  const { resolution_description, remarks } = req.body;
  const complaint = await loadOwnComplaint(req);
  if (complaint.status !== 'In Progress') {
    throw new ApiError(400, 'Only in-progress complaints can be resolved');
  }
  const { state } = await currentWork(complaint.complaint_id);
  if (state === 'paused') throw new ApiError(400, 'Resume the job before completing it');

  await sequelize.transaction(async (t) => {
    await transitionStatus(
      complaint,
      'Resolved',
      req.user.user_id,
      remarks || resolution_description,
      `Your complaint ${complaint.complaint_code} has been resolved. Please confirm once you've checked the fix.`,
      { transaction: t },
    );
    // Only jobs that were actually timed get a completion event.
    if (state === 'working') {
      await ComplaintWorkLog.create({ complaint_id: complaint.complaint_id, staff_id: req.user.user_id, action: 'complete' }, { transaction: t });
    }
  });

  return ApiResponse.success(res, 200, 'Complaint marked resolved', complaint);
});
