const { Op } = require('sequelize');
const { Complaint, ComplaintHistory, ComplaintEvidence, ComplaintWorkLog, User, Apartment, ComplaintCategory, ResidentApartment, sequelize } = require('../models');
const { parsePagination, pageMeta } = require('../utils/pagination');
const { summarize } = require('../utils/workTime');
const catchAsync = require('../utils/catchAsync');
const ApiError = require('../utils/ApiError');
const ApiResponse = require('../utils/ApiResponse');
const { notifyUser, notifyAdmins } = require('../utils/notify');
const { logAdminAction } = require('../utils/audit');

const VALID_TRANSITIONS = {
  // Closed from here = rejected before work started (see rejectComplaint).
  Submitted: ['Verified', 'Closed'],
  Verified: ['Assigned', 'Closed'],
  Assigned: ['In Progress'],
  'In Progress': ['Resolved'],
  // In Progress from here = reopened by the resident (see reopenComplaint).
  Resolved: ['Resident Confirmed', 'Closed', 'In Progress'],
  'Resident Confirmed': ['Closed'],
  Closed: [],
};

function scopeToRole(req) {
  const where = {};
  if (req.user.role === 'resident') where.resident_id = req.user.user_id;
  if (req.user.role === 'maintenance_staff') where.assigned_staff_id = req.user.user_id;
  return where;
}

// Every status transition in the app — admin verifying, admin assigning,
// staff accepting/resolving, the generic status endpoint, and the resident's
// own confirmation — funnels through this one function, so the resident
// notification lives here once instead of being duplicated (and forgotten)
// at each call site. `notifyOverride` lets a specific transition (e.g.
// "resolved") send a friendlier message than the generic
// "status changed from X to Y" default, without ever sending both.
async function transitionStatus(complaint, newStatus, userId, remarks, notifyOverride = null, { transaction } = {}) {
  const allowed = VALID_TRANSITIONS[complaint.status] || [];
  if (!allowed.includes(newStatus)) {
    throw new ApiError(400, `Cannot move complaint from "${complaint.status}" to "${newStatus}"`);
  }

  const run = async (t) => {
    // Lock the row and make sure nobody changed the status since this request read it
    // (a double-click or two admins acting at once), so a transition happens exactly once
    // and the history never records the same step twice.
    const current = await Complaint.findByPk(complaint.complaint_id, { attributes: ['complaint_id', 'status'], transaction: t, lock: t.LOCK.UPDATE });
    if (!current || current.status !== complaint.status) {
      throw new ApiError(409, 'This complaint was just updated by someone else. Please refresh and try again.', null, 'STATE_CONFLICT');
    }

    const previousStatus = complaint.status;
    complaint.status = newStatus;
    if (newStatus === 'Verified') complaint.verified_at = new Date();
    if (newStatus === 'Resolved') complaint.resolved_at = new Date();
    if (newStatus === 'Resident Confirmed') complaint.resident_confirmed_at = new Date();
    if (newStatus === 'Closed') complaint.closed_at = new Date();
    await complaint.save({ transaction: t });

    await ComplaintHistory.create({
      complaint_id: complaint.complaint_id,
      previous_status: previousStatus,
      new_status: newStatus,
      updated_by: userId,
      remarks,
    }, { transaction: t });

    // Don't notify residents about a transition they themselves triggered
    // (e.g. confirming the fix) — there's nothing to tell them they don't
    // already know. The notification (and its email) goes out only after the
    // transaction commits, so a rollback can never leave a "status updated" message behind.
    if (userId !== complaint.resident_id) {
      t.afterCommit(() => notifyUser({
        userId: complaint.resident_id,
        complaintId: complaint.complaint_id,
        type: 'status_changed',
        title: 'Complaint status updated',
        message: notifyOverride
          || `Your complaint ${complaint.complaint_code} status has been updated from ${previousStatus} to ${newStatus}.`,
        priority: complaint.priority === 'Emergency' ? 'emergency' : 'normal',
      }));
    }
    return previousStatus;
  };

  try {
    return await (transaction ? run(transaction) : sequelize.transaction(run));
  } catch (err) {
    // The in-memory object was mutated before the failure; put it back.
    if (!transaction) await complaint.reload().catch(() => {});
    throw err;
  }
}

const DUPLICATE_WINDOW_SECONDS = Number(process.env.COMPLAINT_DUPLICATE_WINDOW_SECONDS) || 120;

exports.createComplaint = catchAsync(async (req, res) => {
  const {
    title, category_id, problem_other, priority, description, location,
    location_area, location_block, location_floor, issue_started_at, is_recurring,
    affected_area, access_availability, permission_to_enter, additional_info,
  } = req.body;
  const toBool = (v) => (v === undefined || v === null || v === '' ? null : v === true || v === 'true');

  // resident_id and apartment_id are never taken from the request body —
  // they're derived from the authenticated user's own current assignment,
  // so a resident can never file a complaint against someone else's unit.
  const residentApartment = await ResidentApartment.findOne({
    where: { user_id: req.user.user_id, is_current: true },
  });
  if (!residentApartment) {
    throw new ApiError(400, 'No apartment is assigned to this account yet');
  }

  const fields = {
    resident_id: req.user.user_id,
    apartment_id: residentApartment.apartment_id,
    title,
    category_id,
    problem_other: problem_other || null,
    priority,
    description,
    location,
    location_area: location_area || null,
    location_block: location_block || null,
    location_floor: location_floor || null,
    issue_started_at: issue_started_at || null,
    is_recurring: toBool(is_recurring),
    affected_area: affected_area || null,
    access_availability: access_availability || null,
    permission_to_enter: toBool(permission_to_enter),
    additional_info: additional_info || null,
  };

  // The complaint and its first history row are written together or not at all.
  // Locking the resident's own row first makes two simultaneous identical requests
  // (a double-click, a retry) take turns, so the duplicate check below is reliable.
  // The random complaint code can, very rarely, collide with an existing one; that
  // is retried with a fresh code (safe: nothing was committed).
  let complaint;
  for (let attempt = 1; ; attempt += 1) {
    try {
      complaint = await sequelize.transaction(async (t) => {
        await User.findByPk(req.user.user_id, { attributes: ['user_id'], transaction: t, lock: t.LOCK.UPDATE });

        const since = new Date(Date.now() - DUPLICATE_WINDOW_SECONDS * 1000);
        const duplicate = await Complaint.findOne({
          where: {
            resident_id: req.user.user_id, title, description, category_id,
            created_at: { [Op.gt]: since },
          },
          attributes: ['complaint_id', 'complaint_code'],
          transaction: t,
        });
        if (duplicate) {
          throw new ApiError(
            409,
            `You already submitted this complaint a moment ago (${duplicate.complaint_code}). Please check your complaints list.`,
            { complaint_id: duplicate.complaint_id, complaint_code: duplicate.complaint_code },
            'DUPLICATE_COMPLAINT',
          );
        }

        const created = await Complaint.create(fields, { transaction: t });
        await ComplaintHistory.create({
          complaint_id: created.complaint_id,
          previous_status: null,
          new_status: 'Submitted',
          updated_by: req.user.user_id,
          remarks: 'Complaint submitted',
        }, { transaction: t });
        return created;
      });
      break;
    } catch (err) {
      const codeCollision = err.name === 'SequelizeUniqueConstraintError'
        && err.fields && Object.keys(err.fields).some((k) => /complaint_code/.test(k));
      if (codeCollision && attempt < 3) continue;
      throw err;
    }
  }

  // The complaint is saved. Notifications are best-effort from here on: a failure is
  // logged and never turns a saved complaint into an error (which would invite a
  // retry and a duplicate).
  await notifyUser({
    userId: req.user.user_id,
    complaintId: complaint.complaint_id,
    type: 'complaint_submitted',
    title: 'Complaint received',
    message: `Your complaint ${complaint.complaint_code} has been received and is awaiting review.`,
  });

  await notifyAdmins({
    complaintId: complaint.complaint_id,
    type: 'complaint_submitted',
    title: 'New complaint submitted',
    message: `${req.user.full_name} filed a new complaint (${complaint.complaint_code}): "${title}".`,
    priority: priority === 'Emergency' ? 'emergency' : 'normal',
  });

  return ApiResponse.success(res, 201, 'Complaint submitted', complaint);
});

exports.listCategories = catchAsync(async (req, res) => {
  const categories = await ComplaintCategory.findAll({
    where: { is_active: true },
    order: [['name', 'ASC']],
  });
  // Same list for everyone and it rarely changes, so browsers may reuse it briefly.
  res.setHeader('Cache-Control', 'private, max-age=300');
  return ApiResponse.success(res, 200, 'Categories fetched', categories);
});

exports.listComplaints = catchAsync(async (req, res) => {
  const { status, priority, category_id, sort = 'newest' } = req.query;
  const paging = parsePagination(req.query);

  const where = { ...scopeToRole(req) };
  if (status) where.status = status;
  if (priority) where.priority = priority;
  if (category_id) where.category_id = category_id;

  const order =
    sort === 'oldest' ? [['created_at', 'ASC']]
    : sort === 'priority' ? [['priority', 'DESC']]
    : [['created_at', 'DESC']];

  const { rows, count } = await Complaint.findAndCountAll({
    where,
    include: [
      { model: User, as: 'resident', attributes: ['user_id', 'full_name'] },
      { model: User, as: 'assignedStaff', attributes: ['user_id', 'full_name'] },
      { model: ComplaintCategory, as: 'category' },
      { model: Apartment },
    ],
    limit: paging.limit,
    offset: paging.offset,
    order,
  });

  return ApiResponse.success(res, 200, 'Complaints fetched', { complaints: rows, ...pageMeta(count, paging) });
});

exports.getComplaint = catchAsync(async (req, res) => {
  const complaint = await Complaint.findByPk(req.params.id, {
    include: [
      { model: User, as: 'resident', attributes: ['user_id', 'full_name', 'phone'] },
      { model: User, as: 'assignedStaff', attributes: ['user_id', 'full_name'] },
      { model: ComplaintCategory, as: 'category' },
      { model: Apartment },
      { model: ComplaintEvidence, as: 'evidence' },
    ],
  });
  if (!complaint) throw new ApiError(404, 'Complaint not found');

  if (req.user.role === 'resident' && complaint.resident_id !== req.user.user_id) {
    throw new ApiError(403, 'You can only view your own complaints');
  }
  if (req.user.role === 'maintenance_staff' && complaint.assigned_staff_id !== req.user.user_id) {
    throw new ApiError(403, 'This complaint is not assigned to you');
  }

  return ApiResponse.success(res, 200, 'Complaint fetched', complaint);
});

/** Throws unless the signed-in user may see/act on this complaint. */
function assertCanAccess(req, complaint) {
  if (!complaint) throw new ApiError(404, 'Complaint not found');
  if (req.user.role === 'resident' && complaint.resident_id !== req.user.user_id) {
    throw new ApiError(403, 'You can only access your own complaints');
  }
  if (req.user.role === 'maintenance_staff' && complaint.assigned_staff_id !== req.user.user_id) {
    throw new ApiError(403, 'This complaint is not assigned to you');
  }
}
exports.assertCanAccess = assertCanAccess;

exports.getHistory = catchAsync(async (req, res) => {
  assertCanAccess(req, await Complaint.findByPk(req.params.id));
  const history = await ComplaintHistory.findAll({
    where: { complaint_id: req.params.id },
    include: [{ model: User, as: 'updater', attributes: ['user_id', 'full_name', 'role'] }],
    order: [['created_at', 'ASC']],
  });
  return ApiResponse.success(res, 200, 'History fetched', history);
});

exports.verifyComplaint = catchAsync(async (req, res) => {
  const complaint = await Complaint.findByPk(req.params.id);
  if (!complaint) throw new ApiError(404, 'Complaint not found');

  complaint.verified_by = req.user.user_id; // saved together with the status change
  await transitionStatus(complaint, 'Verified', req.user.user_id, req.body.remarks || 'Verified by admin');

  await logAdminAction({
    adminId: req.user.user_id,
    action: 'verify_complaint',
    targetType: 'complaint',
    targetId: complaint.complaint_id,
  });

  return ApiResponse.success(res, 200, 'Complaint verified', complaint);
});

exports.updateStatus = catchAsync(async (req, res) => {
  const { status, remarks } = req.body;
  const complaint = await Complaint.findByPk(req.params.id);
  if (!complaint) throw new ApiError(404, 'Complaint not found');

  if (req.user.role === 'maintenance_staff' && complaint.assigned_staff_id !== req.user.user_id) {
    throw new ApiError(403, 'This complaint is not assigned to you');
  }

  await transitionStatus(complaint, status, req.user.user_id, remarks);

  if (req.user.role === 'admin') {
    await logAdminAction({
      adminId: req.user.user_id,
      action: 'update_complaint_status',
      targetType: 'complaint',
      targetId: complaint.complaint_id,
      details: status,
    });
  }

  return ApiResponse.success(res, 200, 'Status updated', complaint);
});

exports.updatePriority = catchAsync(async (req, res) => {
  const { priority } = req.body;
  const complaint = await Complaint.findByPk(req.params.id);
  if (!complaint) throw new ApiError(404, 'Complaint not found');
  if (['Resolved', 'Resident Confirmed', 'Closed'].includes(complaint.status)) {
    throw new ApiError(400, 'Cannot change priority on a complaint that is resolved, confirmed, or closed');
  }

  const previousPriority = complaint.priority;
  complaint.priority = priority;
  await sequelize.transaction(async (t) => {
    await complaint.save({ transaction: t });
    await ComplaintHistory.create({
      complaint_id: complaint.complaint_id,
      previous_status: complaint.status,
      new_status: complaint.status,
      updated_by: req.user.user_id,
      remarks: `Priority changed to ${priority}`,
    }, { transaction: t });
  });

  await logAdminAction({
    adminId: req.user.user_id,
    action: 'update_complaint_priority',
    targetType: 'complaint',
    targetId: complaint.complaint_id,
    details: priority,
  });

  if (previousPriority !== priority) {
    const notifyPriority = priority === 'Emergency' ? 'emergency' : 'normal';
    await notifyUser({
      userId: complaint.resident_id,
      complaintId: complaint.complaint_id,
      type: 'priority_changed',
      title: 'Complaint priority updated',
      message: `Your complaint ${complaint.complaint_code} priority was changed from ${previousPriority} to ${priority}.`,
      priority: notifyPriority,
    });
    if (complaint.assigned_staff_id) {
      await notifyUser({
        userId: complaint.assigned_staff_id,
        complaintId: complaint.complaint_id,
        type: 'priority_changed',
        title: 'Assigned complaint priority updated',
        message: `Complaint ${complaint.complaint_code} priority was changed from ${previousPriority} to ${priority}.`,
        priority: notifyPriority,
      });
    }
  }

  return ApiResponse.success(res, 200, 'Priority updated', complaint);
});

exports.assignStaff = catchAsync(async (req, res) => {
  const { staff_id } = req.body;
  const complaint = await Complaint.findByPk(req.params.id);
  if (!complaint) throw new ApiError(404, 'Complaint not found');

  const staff = await User.findOne({ where: { user_id: staff_id, role: 'maintenance_staff' } });
  if (!staff) throw new ApiError(404, 'Maintenance staff member not found');

  const isReassign = ['Assigned', 'In Progress'].includes(complaint.status);
  const previousStaffId = complaint.assigned_staff_id;
  if (isReassign) {
    if (previousStaffId === Number(staff_id)) throw new ApiError(400, 'This complaint is already assigned to that staff member');
    const previousStaff = await User.findByPk(previousStaffId);
    const previousStatus = complaint.status;

    complaint.assigned_staff_id = staff_id;
    complaint.assigned_at = new Date();
    complaint.status = 'Assigned';
    await sequelize.transaction(async (t) => {
      // If the previous person was mid-job, close their open work segment so
      // their time stops counting.
      const logs = await ComplaintWorkLog.findAll({ where: { complaint_id: complaint.complaint_id }, transaction: t });
      if (summarize(logs).state === 'working') {
        await ComplaintWorkLog.create({
          complaint_id: complaint.complaint_id, staff_id: previousStaffId, action: 'pause', reason: 'Reassigned by admin',
        }, { transaction: t });
      }
      await complaint.save({ transaction: t });
      await ComplaintHistory.create({
        complaint_id: complaint.complaint_id,
        previous_status: previousStatus,
        new_status: 'Assigned',
        updated_by: req.user.user_id,
        remarks: `Reassigned from ${previousStaff ? previousStaff.full_name : 'previous staff'} to ${staff.full_name}`,
      }, { transaction: t });
    });
    if (previousStaffId) {
      await notifyUser({
        userId: previousStaffId,
        complaintId: complaint.complaint_id,
        type: 'complaint_reassigned',
        title: 'Complaint reassigned',
        message: `Complaint ${complaint.complaint_code} was reassigned to another staff member.`,
      });
    }
  } else {
    complaint.assigned_staff_id = staff_id;
    complaint.assigned_at = new Date();
    await transitionStatus(complaint, 'Assigned', req.user.user_id, `Assigned to ${staff.full_name}`);
  }

  await logAdminAction({
    adminId: req.user.user_id,
    action: 'assign_complaint',
    targetType: 'complaint',
    targetId: complaint.complaint_id,
    details: `staff_id=${staff_id}`,
  });

  await notifyUser({
    userId: staff_id,
    complaintId: complaint.complaint_id,
    type: 'complaint_assigned',
    title: 'New complaint assigned',
    message: `Complaint ${complaint.complaint_code} has been assigned to you`,
    priority: complaint.priority === 'Emergency' ? 'emergency' : 'normal',
  });

  return ApiResponse.success(res, 200, 'Staff assigned', complaint);
});

exports.addRemark = catchAsync(async (req, res) => {
  const { remarks } = req.body;
  const complaint = await Complaint.findByPk(req.params.id);
  assertCanAccess(req, complaint);

  await ComplaintHistory.create({
    complaint_id: complaint.complaint_id,
    previous_status: complaint.status,
    new_status: complaint.status,
    updated_by: req.user.user_id,
    remarks,
  });

  return ApiResponse.success(res, 201, 'Remark added');
});

exports.confirmResolution = catchAsync(async (req, res) => {
  const complaint = await Complaint.findByPk(req.params.id);
  if (!complaint) throw new ApiError(404, 'Complaint not found');

  if (complaint.resident_id !== req.user.user_id) {
    throw new ApiError(403, 'You can only confirm your own complaints');
  }
  if (complaint.status !== 'Resolved') {
    throw new ApiError(400, 'Only resolved complaints can be confirmed');
  }

  await transitionStatus(complaint, 'Resident Confirmed', req.user.user_id, 'Resident confirmed the fix');

  const confirmMessage = `${req.user.full_name} confirmed complaint ${complaint.complaint_code} is resolved.`;
  await notifyAdmins({ complaintId: complaint.complaint_id, type: 'complaint_confirmed', title: 'Resolution confirmed', message: confirmMessage });
  if (complaint.assigned_staff_id) {
    await notifyUser({
      userId: complaint.assigned_staff_id,
      complaintId: complaint.complaint_id,
      type: 'complaint_confirmed',
      title: 'Resolution confirmed',
      message: confirmMessage,
    });
  }

  return ApiResponse.success(res, 200, 'Complaint confirmed', complaint);
});

exports.rejectComplaint = catchAsync(async (req, res) => {
  const { reason } = req.body;
  const complaint = await Complaint.findByPk(req.params.id);
  if (!complaint) throw new ApiError(404, 'Complaint not found');

  if (!['Submitted', 'Verified'].includes(complaint.status)) {
    throw new ApiError(400, 'Only unassigned complaints can be rejected');
  }

  await transitionStatus(
    complaint,
    'Closed',
    req.user.user_id,
    `Rejected: ${reason}`,
    `Your complaint ${complaint.complaint_code} was not accepted. Reason: ${reason}`,
  );

  await logAdminAction({
    adminId: req.user.user_id,
    action: 'reject_complaint',
    targetType: 'complaint',
    targetId: complaint.complaint_id,
    details: reason,
  });

  return ApiResponse.success(res, 200, 'Complaint rejected', complaint);
});

exports.reopenComplaint = catchAsync(async (req, res) => {
  const { reason } = req.body;
  const complaint = await Complaint.findByPk(req.params.id);
  if (!complaint) throw new ApiError(404, 'Complaint not found');

  if (complaint.resident_id !== req.user.user_id) {
    throw new ApiError(403, 'You can only reopen your own complaints');
  }
  if (complaint.status !== 'Resolved') {
    throw new ApiError(400, 'Only resolved complaints can be reopened');
  }

  // The resident is the actor, so transitionStatus's own auto-notify skips
  // them (correctly — no need to tell them about their own action). The
  // people who actually need to hear about a reopen are whoever's working
  // it and whoever's overseeing it, so those go out explicitly here.
  await transitionStatus(
    complaint,
    'In Progress',
    req.user.user_id,
    `Reopened by resident: ${reason}`,
  );

  const reopenMessage = `Complaint ${complaint.complaint_code} was reopened by the resident. Reason: ${reason}`;
  if (complaint.assigned_staff_id) {
    await notifyUser({
      userId: complaint.assigned_staff_id,
      complaintId: complaint.complaint_id,
      type: 'complaint_reopened',
      title: 'Complaint reopened',
      message: reopenMessage,
      priority: complaint.priority === 'Emergency' ? 'emergency' : 'high',
    });
  }
  await notifyAdmins({
    complaintId: complaint.complaint_id,
    type: 'complaint_reopened',
    title: 'Complaint reopened',
    message: reopenMessage,
    priority: complaint.priority === 'Emergency' ? 'emergency' : 'high',
  });

  return ApiResponse.success(res, 200, 'Complaint reopened', complaint);
});

exports.rateComplaint = catchAsync(async (req, res) => {
  const { rating, feedback } = req.body;
  const found = await Complaint.findByPk(req.params.id);
  if (!found) throw new ApiError(404, 'Complaint not found');

  if (found.resident_id !== req.user.user_id) {
    throw new ApiError(403, 'You can only rate your own complaints');
  }

  // Checked again under a row lock: two simultaneous requests would otherwise both see
  // "not rated yet" and the second would silently overwrite the first.
  const complaint = await sequelize.transaction(async (t) => {
    const locked = await Complaint.findByPk(req.params.id, { transaction: t, lock: t.LOCK.UPDATE });
    if (!['Resident Confirmed', 'Closed'].includes(locked.status)) {
      throw new ApiError(400, 'You can only rate a confirmed or closed complaint');
    }
    if (locked.rating != null) {
      throw new ApiError(409, 'This complaint has already been rated', null, 'ALREADY_RATED');
    }
    locked.rating = rating;
    locked.feedback = feedback || null;
    await locked.save({ transaction: t });
    return locked;
  });

  const ratingMessage = `${req.user.full_name} rated complaint ${complaint.complaint_code} ${rating}/5${feedback ? `: "${feedback}"` : '.'}`;
  await notifyAdmins({
    complaintId: complaint.complaint_id,
    type: 'complaint_rated',
    title: 'Resident feedback received',
    message: ratingMessage,
  });
  if (complaint.assigned_staff_id) {
    await notifyUser({
      userId: complaint.assigned_staff_id,
      complaintId: complaint.complaint_id,
      type: 'complaint_rated',
      title: 'Resident feedback received',
      message: ratingMessage,
    });
  }

  return ApiResponse.success(res, 200, 'Thanks for your feedback', complaint);
});

/** Work-time events + computed durations. Same access rules as getComplaint. */
exports.getWorkLog = catchAsync(async (req, res) => {
  const complaint = await Complaint.findByPk(req.params.id);
  if (!complaint) throw new ApiError(404, 'Complaint not found');
  if (req.user.role === 'resident' && complaint.resident_id !== req.user.user_id) {
    throw new ApiError(403, 'You can only view your own complaints');
  }
  if (req.user.role === 'maintenance_staff' && complaint.assigned_staff_id !== req.user.user_id) {
    throw new ApiError(403, 'This complaint is not assigned to you');
  }
  const logs = await ComplaintWorkLog.findAll({
    where: { complaint_id: complaint.complaint_id },
    include: [{ model: User, as: 'staff', attributes: ['user_id', 'full_name'] }],
    order: [['created_at', 'ASC'], ['log_id', 'ASC']],
  });
  return ApiResponse.success(res, 200, 'Work log fetched', { logs, summary: summarize(logs) });
});

exports.transitionStatus = transitionStatus;
