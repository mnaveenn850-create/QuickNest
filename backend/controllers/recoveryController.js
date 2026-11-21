const { Op } = require('sequelize');
const {
  sequelize, User, Apartment, ResidentApartment, AppSetting,
  RecoveryRequest, RecoveryDelivery, RecoveryPayment, RecoveryHistory,
} = require('../models');
const catchAsync = require('../utils/catchAsync');
const ApiError = require('../utils/ApiError');
const ApiResponse = require('../utils/ApiResponse');
const { parsePagination, pageMeta } = require('../utils/pagination');
const { notifyUser, notifyAdmins } = require('../utils/notify');
const { logAdminAction } = require('../utils/audit');
const { removeUploaded } = require('../middleware/recoveryUpload');
const { activeProvider } = require('../services/paymentProvider');

const CHARGE_KEY = 'recovery_courier_charge';

// Every legal status move. All status changes go through transition(), so
// this table is the single source of truth for the workflow.
const VALID_TRANSITIONS = {
  Submitted: ['Under Verification'],
  'Under Verification': ['Item Found', 'Item Not Found'],
  'Item Found': ['Collection Requested', 'Courier Requested'],
  'Item Not Found': ['Closed'],
  'Collection Requested': ['Delivered'],
  'Courier Requested': ['Payment Pending'],
  'Payment Pending': ['Payment Completed'],
  'Payment Completed': ['Courier Processing'],
  'Courier Processing': ['Shipped'],
  Shipped: ['Awaiting Resident Confirmation', 'Delivered'],
  'Awaiting Resident Confirmation': ['Delivered'],
  Delivered: ['Closed'],
  Closed: [],
};

const COURIER_ORDER = ['Not Started', 'Preparing Package', 'Shipped', 'In Transit', 'Delivered'];

// Which payment provider is active ('manual' = admin confirms receipt, the default;
// 'mock' = dev-only simulation). See services/paymentProvider.js for how a real
// gateway would be added. There is no online payment gateway today.
const paymentMode = () => activeProvider().name;

const notifySafe = (promise) => promise.catch((err) => console.error('Recovery notification failed:', err.message));

function notifyResident(request, type, title, message) {
  notifySafe(notifyUser({ userId: request.resident_id, recoveryRequestId: request.id, type, title, message }));
}

function notifyAdminsOf(request, type, title, message) {
  notifySafe(notifyAdmins({ recoveryRequestId: request.id, type, title, message }));
}

async function getCourierCharge() {
  const setting = await AppSetting.findByPk(CHARGE_KEY);
  const amount = setting ? Number(setting.setting_value) : NaN;
  return Number.isFinite(amount) && amount > 0 ? amount : null;
}

const fullInclude = [
  { model: User, as: 'resident', attributes: ['user_id', 'full_name', 'email', 'phone'] },
  { model: Apartment, attributes: ['apartment_id', 'block', 'flat_number'] },
  { model: RecoveryDelivery, as: 'delivery' },
  { model: RecoveryPayment, as: 'payment' },
];

async function loadFull(id) {
  const request = await RecoveryRequest.findByPk(id, {
    include: [
      ...fullInclude,
      { model: RecoveryHistory, as: 'history', include: [{ model: User, as: 'changer', attributes: ['full_name'] }] },
    ],
    order: [[{ model: RecoveryHistory, as: 'history' }, 'id', 'ASC']],
  });
  return request;
}

/**
 * Loads a request the caller is allowed to see. A resident asking for
 * someone else's request gets the same 404 as for a missing one, so ids
 * can't be probed.
 */
async function findAccessible(req, { transaction } = {}) {
  const where = { id: req.params.id };
  if (req.user.role === 'resident') where.resident_id = req.user.user_id;
  const request = await RecoveryRequest.findOne({ where, transaction });
  if (!request) throw new ApiError(404, 'Recovery request not found');
  return request;
}

async function transition(request, newStatus, user, remarks, transaction) {
  const allowed = VALID_TRANSITIONS[request.status] || [];
  if (!allowed.includes(newStatus)) {
    throw new ApiError(400, `Cannot move request from "${request.status}" to "${newStatus}"`);
  }
  const previous = request.status;
  request.status = newStatus;
  if (newStatus === 'Closed') request.closed_at = new Date();
  await request.save({ transaction });
  await RecoveryHistory.create({
    recovery_request_id: request.id,
    previous_status: previous,
    new_status: newStatus,
    changed_by: user.user_id,
    changed_by_role: user.role,
    remarks: remarks || null,
  }, { transaction });
  return previous;
}

function setAdminRemarks(request, remarks) {
  if (remarks) request.admin_remarks = remarks;
}

const send = async (res, id, status, message) => ApiResponse.success(res, status, message, await loadFull(id));

// ---------------------------------------------------------------------
// Resident
// ---------------------------------------------------------------------

const DUPLICATE_WINDOW_SECONDS = Number(process.env.RECOVERY_DUPLICATE_WINDOW_SECONDS) || 120;

exports.createRequest = catchAsync(async (req, res) => {
  const b = req.body;

  // The room comes from the resident's own assignment when there is one;
  // a resident who has already moved out may type it instead.
  const assignment = await ResidentApartment.findOne({
    where: { user_id: req.user.user_id, is_current: true },
    include: [Apartment],
  });
  let apartmentId = null;
  let roomNumber = (b.room_number || '').trim();
  if (assignment && assignment.Apartment) {
    apartmentId = assignment.apartment_id;
    roomNumber = `${assignment.Apartment.block}-${assignment.Apartment.flat_number}`;
  }
  if (!roomNumber) throw new ApiError(400, 'Validation failed', [{ field: 'room_number', message: 'Room / apartment number is required' }]);

  const year = new Date().getFullYear();
  let request = null;
  for (let attempt = 0; attempt < 5 && !request; attempt += 1) {
    try {
      // eslint-disable-next-line no-await-in-loop
      request = await sequelize.transaction(async (t) => {
        // Serialise this resident's submissions, then refuse an identical request made
        // moments ago (double-click / retry). Different items are never affected.
        await User.findByPk(req.user.user_id, { attributes: ['user_id'], transaction: t, lock: t.LOCK.UPDATE });
        const duplicate = await RecoveryRequest.findOne({
          where: {
            resident_id: req.user.user_id,
            item_name: b.item_name,
            item_description: b.item_description,
            last_seen_location: b.last_seen_location,
            created_at: { [Op.gt]: new Date(Date.now() - DUPLICATE_WINDOW_SECONDS * 1000) },
          },
          attributes: ['id', 'request_id'],
          transaction: t,
        });
        if (duplicate) {
          throw new ApiError(
            409,
            `You already submitted this request a moment ago (${duplicate.request_id}). Please check your requests.`,
            { request_id: duplicate.request_id },
            'DUPLICATE_RECOVERY_REQUEST',
          );
        }
        const last = await RecoveryRequest.findOne({
          where: { request_id: { [Op.like]: `REC-${year}-%` } },
          order: [['id', 'DESC']],
          transaction: t,
        });
        const next = last ? Number(last.request_id.split('-')[2]) + 1 : 1;
        const created = await RecoveryRequest.create({
          request_id: `REC-${year}-${String(next).padStart(4, '0')}`,
          resident_id: req.user.user_id,
          apartment_id: apartmentId,
          room_number: roomNumber,
          check_in_date: b.check_in_date,
          check_out_date: b.check_out_date,
          item_name: b.item_name,
          item_category: b.item_category,
          item_description: b.item_description,
          last_seen_location: b.last_seen_location,
          missing_date: b.missing_date,
          additional_info: b.additional_info || null,
          item_photo: req.file ? `/uploads/${req.file.filename}` : null,
        }, { transaction: t });
        await RecoveryHistory.create({
          recovery_request_id: created.id,
          previous_status: null,
          new_status: 'Submitted',
          changed_by: req.user.user_id,
          changed_by_role: req.user.role,
          remarks: 'Recovery request submitted',
        }, { transaction: t });
        return created;
      });
    } catch (err) {
      if (err.name !== 'SequelizeUniqueConstraintError') {
        removeUploaded(req);
        throw err;
      }
    }
  }
  if (!request) {
    removeUploaded(req);
    throw new ApiError(500, 'Could not generate a request ID, please try again');
  }

  notifyResident(request, 'recovery_submitted', 'Recovery request received',
    `Your item recovery request ${request.request_id} has been received.`);
  notifyAdminsOf(request, 'recovery_submitted', 'New item recovery request',
    `${req.user.full_name} reported a missing item (${request.request_id}): "${request.item_name}".`);

  return send(res, request.id, 201, 'Recovery request submitted');
});

exports.listMine = catchAsync(async (req, res) => {
  const base = {
    where: { resident_id: req.user.user_id },
    include: [{ model: RecoveryPayment, as: 'payment', attributes: ['payment_status', 'amount'] }],
    order: [['created_at', 'DESC']],
  };
  // Existing callers send no paging and expect a plain array: they still get one, but
  // capped (newest first) instead of unlimited. Callers that send page/limit get the
  // paged object with totals.
  if (req.query.page === undefined && req.query.limit === undefined) {
    const requests = await RecoveryRequest.findAll({ ...base, limit: 100 });
    return ApiResponse.success(res, 200, 'Recovery requests fetched', requests);
  }
  const paging = parsePagination(req.query);
  const { rows, count } = await RecoveryRequest.findAndCountAll({ ...base, limit: paging.limit, offset: paging.offset });
  return ApiResponse.success(res, 200, 'Recovery requests fetched', { requests: rows, ...pageMeta(count, paging) });
});

exports.getRequest = catchAsync(async (req, res) => {
  await findAccessible(req);
  const request = await loadFull(req.params.id);
  return ApiResponse.success(res, 200, 'Recovery request fetched', {
    request,
    payment_mode: paymentMode(),
    payment_instructions: activeProvider().instructions(),
    courier_charge: await getCourierCharge(),
  });
});

exports.getCourierCharge = catchAsync(async (req, res) => {
  // The same value for everyone and it changes rarely, so a browser may reuse it for a minute.
  res.setHeader('Cache-Control', 'private, max-age=60');
  return ApiResponse.success(res, 200, 'Courier charge fetched', { courier_charge: await getCourierCharge() });
});

exports.chooseDeliveryMethod = catchAsync(async (req, res) => {
  const { method, collection_date, collection_time, collection_remarks } = req.body;

  await sequelize.transaction(async (t) => {
    const request = await findAccessible(req, { transaction: t });
    if (request.status !== 'Item Found') {
      throw new ApiError(400, 'A delivery method can only be chosen once the item has been found');
    }
    if (method === 'Courier' && (await getCourierCharge()) === null) {
      throw new ApiError(400, 'Courier delivery is not available yet because the courier charge has not been set. Please contact the admin.');
    }

    const delivery = { recovery_request_id: request.id, delivery_method: method };
    if (method === 'Collection') {
      Object.assign(delivery, { collection_date, collection_time, collection_remarks: collection_remarks || null });
    }
    await RecoveryDelivery.create(delivery, { transaction: t });
    await transition(
      request,
      method === 'Collection' ? 'Collection Requested' : 'Courier Requested',
      req.user,
      method === 'Collection'
        ? `Resident will collect on ${collection_date} at ${collection_time}`
        : 'Resident chose courier delivery',
      t,
    );
  });

  const request = await RecoveryRequest.findByPk(req.params.id);
  notifyAdminsOf(request, 'recovery_delivery_chosen', 'Delivery method selected',
    method === 'Collection'
      ? `${req.user.full_name} will collect the item for ${request.request_id} on ${collection_date} at ${collection_time}.`
      : `${req.user.full_name} requested courier delivery for ${request.request_id}.`);

  return send(res, request.id, 200, 'Delivery method saved');
});

exports.submitCourierDetails = catchAsync(async (req, res) => {
  const d = req.body;
  const charge = await getCourierCharge();
  if (charge === null) throw new ApiError(400, 'The courier charge has not been set yet. Please contact the admin.');

  let firstTime = false;
  await sequelize.transaction(async (t) => {
    const request = await findAccessible(req, { transaction: t });
    if (!['Courier Requested', 'Payment Pending'].includes(request.status)) {
      throw new ApiError(400, 'Courier details can only be entered before payment is made');
    }
    const delivery = await RecoveryDelivery.findOne({ where: { recovery_request_id: request.id }, transaction: t });
    if (!delivery || delivery.delivery_method !== 'Courier') throw new ApiError(400, 'Courier delivery has not been selected');

    await delivery.update({
      delivery_name: d.delivery_name, address: d.address, city: d.city,
      state: d.state, pincode: d.pincode, phone: d.phone,
    }, { transaction: t });

    // The amount is always set from the server-side setting, never from the client.
    let payment = await RecoveryPayment.findOne({ where: { recovery_request_id: request.id }, transaction: t });
    if (!payment) {
      payment = await RecoveryPayment.create({ recovery_request_id: request.id, amount: charge }, { transaction: t });
    } else if (['Payment Pending', 'Payment Failed', 'Payment Initiated'].includes(payment.payment_status)) {
      await payment.update({ amount: charge, payment_status: 'Payment Pending', payment_reference: null, failure_reason: null }, { transaction: t });
    }

    if (request.status === 'Courier Requested') {
      firstTime = true;
      await transition(request, 'Payment Pending', req.user, `Courier charge of ₹${charge.toFixed(2)} is due`, t);
    }
  });

  const request = await RecoveryRequest.findByPk(req.params.id);
  if (firstTime) {
    notifyResident(request, 'recovery_payment_required', 'Courier payment required',
      `Please pay the courier charge of ₹${charge.toFixed(2)} for request ${request.request_id} to have your item shipped.`);
  }
  return send(res, request.id, 200, 'Delivery details saved');
});

exports.initiatePayment = catchAsync(async (req, res) => {
  await sequelize.transaction(async (t) => {
    const request = await findAccessible(req, { transaction: t });
    if (request.status !== 'Payment Pending') throw new ApiError(400, 'No payment is due for this request');
    const payment = await RecoveryPayment.findOne({ where: { recovery_request_id: request.id }, transaction: t, lock: t.LOCK.UPDATE });
    if (!payment || !['Payment Pending', 'Payment Initiated', 'Payment Failed'].includes(payment.payment_status)) {
      throw new ApiError(400, 'This payment cannot be initiated');
    }
    // The provider creates the payment reference (and, for a future gateway, the order).
    const { reference } = await activeProvider().initiate({ request, payment });
    await payment.update({ payment_status: 'Payment Initiated', payment_reference: reference, failure_reason: null }, { transaction: t });
  });
  return send(res, req.params.id, 200, 'Payment initiated');
});

/**
 * Shared by every way a payment can succeed (admin confirmation today, a
 * gateway webhook later). It is the only place that moves a request into
 * courier processing, so processing can never start without a recorded payment.
 */
async function completePayment(request, payment, actor, reference, transaction) {
  await payment.update({
    payment_status: 'Payment Completed',
    payment_reference: reference || payment.payment_reference,
    paid_at: new Date(),
    failure_reason: null,
    confirmed_by: actor.role === 'admin' ? actor.user_id : null,
  }, { transaction });
  await transition(request, 'Payment Completed', actor, `Payment received (ref ${payment.payment_reference})`, transaction);
  await transition(request, 'Courier Processing', actor, 'Preparing the package for courier', transaction);
  await RecoveryDelivery.update({ delivery_status: 'Preparing Package' }, { where: { recovery_request_id: request.id }, transaction });
}

exports.mockPaymentResult = catchAsync(async (req, res) => {
  if (!activeProvider().canSimulate) throw new ApiError(404, 'Route not found');
  let paid = false;
  await sequelize.transaction(async (t) => {
    const request = await findAccessible(req, { transaction: t });
    const payment = await RecoveryPayment.findOne({ where: { recovery_request_id: request.id }, transaction: t, lock: t.LOCK.UPDATE });
    if (request.status !== 'Payment Pending' || !payment || payment.payment_status !== 'Payment Initiated') {
      throw new ApiError(400, 'Start the payment first');
    }
    if (req.body.outcome === 'success') {
      paid = true;
      await completePayment(request, payment, req.user, payment.payment_reference, t);
    } else {
      await payment.update({ payment_status: 'Payment Failed', failure_reason: 'Payment was declined' }, { transaction: t });
    }
  });
  const request = await RecoveryRequest.findByPk(req.params.id);
  if (paid) afterPaymentNotifications(request);
  return send(res, request.id, 200, paid ? 'Payment completed' : 'Payment failed');
});

function afterPaymentNotifications(request) {
  notifyResident(request, 'recovery_payment_success', 'Payment successful',
    `Your courier payment has been successfully received for request ${request.request_id}.`);
  notifyAdminsOf(request, 'recovery_payment_success', 'Courier payment received',
    `Payment received for ${request.request_id}. Please prepare and dispatch the package.`);
}

exports.confirmReceived = catchAsync(async (req, res) => {
  await sequelize.transaction(async (t) => {
    const request = await findAccessible(req, { transaction: t });
    if (!['Shipped', 'Awaiting Resident Confirmation'].includes(request.status)) {
      throw new ApiError(400, 'The item can only be confirmed as received once it has been shipped');
    }
    const delivery = await RecoveryDelivery.findOne({ where: { recovery_request_id: request.id }, transaction: t });
    await delivery.update({
      delivery_status: 'Delivered',
      delivered_date: delivery.delivered_date || new Date(),
      resident_confirmed: true,
      resident_confirmed_at: new Date(),
    }, { transaction: t });
    await transition(request, 'Delivered', req.user, 'Resident confirmed the item was received', t);
    await transition(request, 'Closed', req.user, 'Request completed', t);
  });
  const request = await RecoveryRequest.findByPk(req.params.id);
  notifyResident(request, 'recovery_delivered', 'Item delivered',
    `Thank you for confirming. Request ${request.request_id} is now closed.`);
  notifyAdminsOf(request, 'recovery_delivered', 'Delivery confirmed',
    `${req.user.full_name} confirmed receipt of the item for ${request.request_id}.`);
  return send(res, request.id, 200, 'Receipt confirmed');
});

// ---------------------------------------------------------------------
// Admin
// ---------------------------------------------------------------------

exports.adminList = catchAsync(async (req, res) => {
  const { search, status, item_category, room, date_from, date_to } = req.query;
  const paging = parsePagination(req.query);
  const { page, limit } = paging;

  const where = {};
  if (status) where.status = status;
  if (item_category) where.item_category = item_category;
  if (room) where.room_number = { [Op.like]: `%${room}%` };
  if (date_from || date_to) {
    where.created_at = {};
    if (date_from) where.created_at[Op.gte] = new Date(`${date_from}T00:00:00`);
    if (date_to) where.created_at[Op.lte] = new Date(`${date_to}T23:59:59`);
  }
  if (search) {
    where[Op.or] = [
      { request_id: { [Op.like]: `%${search}%` } },
      { item_name: { [Op.like]: `%${search}%` } },
      { '$resident.full_name$': { [Op.like]: `%${search}%` } },
    ];
  }

  const { rows, count } = await RecoveryRequest.findAndCountAll({
    where,
    include: [{ model: User, as: 'resident', attributes: ['user_id', 'full_name'] }],
    order: [['created_at', 'DESC']],
    limit,
    offset: paging.offset,
  });
  return ApiResponse.success(res, 200, 'Recovery requests fetched', { requests: rows, ...pageMeta(count, paging) });
});

exports.adminStats = catchAsync(async (req, res) => {
  const countStatus = (statuses) => RecoveryRequest.count({ where: { status: statuses } });
  const countEver = (status) => RecoveryHistory.count({ where: { new_status: status }, distinct: true, col: 'recovery_request_id' });

  const [total, pendingVerification, itemsFound, itemsNotFound, courierRequests, paymentPending, inTransit, delivered, closed] =
    await Promise.all([
      RecoveryRequest.count(),
      countStatus(['Submitted', 'Under Verification']),
      countEver('Item Found'),
      countEver('Item Not Found'),
      RecoveryDelivery.count({ where: { delivery_method: 'Courier' } }),
      countStatus(['Payment Pending']),
      countStatus(['Courier Processing', 'Shipped', 'Awaiting Resident Confirmation']),
      countEver('Delivered'),
      countStatus(['Closed']),
    ]);

  return ApiResponse.success(res, 200, 'Stats fetched', {
    total, pending_verification: pendingVerification, items_found: itemsFound, items_not_found: itemsNotFound,
    courier_requests: courierRequests, payment_pending: paymentPending, in_transit: inTransit,
    delivered, closed,
  });
});

exports.getSettings = catchAsync(async (req, res) =>
  ApiResponse.success(res, 200, 'Settings fetched', { courier_charge: await getCourierCharge(), payment_mode: paymentMode() }));

exports.updateSettings = catchAsync(async (req, res) => {
  const amount = Number(req.body.courier_charge).toFixed(2);
  await AppSetting.upsert({ setting_key: CHARGE_KEY, setting_value: amount, updated_by: req.user.user_id });
  await logAdminAction({
    adminId: req.user.user_id, action: 'recovery_courier_charge_updated', targetType: 'app_setting', targetId: 0, details: `Courier charge set to ${amount}`,
  });
  return ApiResponse.success(res, 200, 'Courier charge updated', { courier_charge: Number(amount) });
});

exports.startVerification = catchAsync(async (req, res) => {
  const remarks = req.body.remarks || 'Verification started';
  await sequelize.transaction(async (t) => {
    const request = await findAccessible(req, { transaction: t });
    await transition(request, 'Under Verification', req.user, remarks, t);
    request.verified_by = req.user.user_id;
    setAdminRemarks(request, req.body.remarks);
    await request.save({ transaction: t });
  });
  const request = await RecoveryRequest.findByPk(req.params.id);
  await logAdminAction({ adminId: req.user.user_id, action: 'recovery_verification_started', targetType: 'recovery_request', targetId: request.id });
  notifyResident(request, 'recovery_verification', 'Verification started',
    `We have started looking for your missing item (request ${request.request_id}).`);
  return send(res, request.id, 200, 'Verification started');
});

exports.verify = catchAsync(async (req, res) => {
  const found = req.body.result === 'found';
  try {
    await sequelize.transaction(async (t) => {
      const request = await findAccessible(req, { transaction: t });
      await transition(request, found ? 'Item Found' : 'Item Not Found', req.user, req.body.remarks, t);
      request.admin_remarks = req.body.remarks;
      request.verified_by = req.user.user_id;
      if (found && req.file) request.found_item_photo = `/uploads/${req.file.filename}`;
      await request.save({ transaction: t });
    });
  } catch (err) {
    removeUploaded(req);
    throw err;
  }
  const request = await RecoveryRequest.findByPk(req.params.id);
  await logAdminAction({
    adminId: req.user.user_id, action: found ? 'recovery_item_found' : 'recovery_item_not_found', targetType: 'recovery_request', targetId: request.id,
  });
  if (found) {
    notifyResident(request, 'recovery_item_found', 'Your item has been found',
      'Your missing item has been found. Please choose collection or courier delivery.');
  } else {
    notifyResident(request, 'recovery_item_not_found', 'Item not found',
      `We could not locate your item for request ${request.request_id}. ${req.body.remarks}`);
  }
  return send(res, request.id, 200, found ? 'Marked as found' : 'Marked as not found');
});

exports.uploadFoundPhoto = catchAsync(async (req, res) => {
  if (!req.file) throw new ApiError(400, 'A photo is required');
  try {
    const request = await findAccessible(req);
    if (!['Under Verification', 'Item Found'].includes(request.status)) {
      throw new ApiError(400, 'A found-item photo can only be added during verification or once the item is found');
    }
    request.found_item_photo = `/uploads/${req.file.filename}`;
    await request.save();
    await logAdminAction({ adminId: req.user.user_id, action: 'recovery_found_photo_uploaded', targetType: 'recovery_request', targetId: request.id });
  } catch (err) {
    removeUploaded(req);
    throw err;
  }
  return send(res, req.params.id, 200, 'Photo uploaded');
});

exports.addRemarks = catchAsync(async (req, res) => {
  const request = await findAccessible(req);
  request.admin_remarks = req.body.remarks;
  await request.save();
  await logAdminAction({ adminId: req.user.user_id, action: 'recovery_remarks_updated', targetType: 'recovery_request', targetId: request.id, details: req.body.remarks });
  return send(res, request.id, 200, 'Remarks saved');
});

exports.confirmPayment = catchAsync(async (req, res) => {
  await sequelize.transaction(async (t) => {
    const request = await findAccessible(req, { transaction: t });
    const payment = await RecoveryPayment.findOne({ where: { recovery_request_id: request.id }, transaction: t, lock: t.LOCK.UPDATE });
    if (request.status !== 'Payment Pending' || !payment) throw new ApiError(400, 'No payment is pending for this request');
    if (payment.payment_status === 'Payment Completed') throw new ApiError(400, 'Payment is already completed');
    // The admin must key in the amount actually received; it has to match what the server charged.
    if (Math.round(Number(req.body.amount) * 100) !== Math.round(Number(payment.amount) * 100)) {
      throw new ApiError(400, `Amount does not match the courier charge of ₹${Number(payment.amount).toFixed(2)}`);
    }
    await completePayment(request, payment, req.user, req.body.payment_reference, t);
  });
  const request = await RecoveryRequest.findByPk(req.params.id);
  await logAdminAction({ adminId: req.user.user_id, action: 'recovery_payment_confirmed', targetType: 'recovery_request', targetId: request.id, details: `ref ${req.body.payment_reference}` });
  afterPaymentNotifications(request);
  return send(res, request.id, 200, 'Payment confirmed');
});

exports.updateCourier = catchAsync(async (req, res) => {
  const c = req.body;
  let dispatched = false;
  let trackingAdded = false;
  let deliveredNow = false;

  await sequelize.transaction(async (t) => {
    const request = await findAccessible(req, { transaction: t });
    if (!['Courier Processing', 'Shipped'].includes(request.status)) {
      throw new ApiError(400, 'Courier details can only be updated while the package is being processed or shipped');
    }
    const delivery = await RecoveryDelivery.findOne({ where: { recovery_request_id: request.id }, transaction: t });
    if (!delivery || delivery.delivery_method !== 'Courier') throw new ApiError(400, 'This request is not a courier delivery');

    if (COURIER_ORDER.indexOf(c.delivery_status) < COURIER_ORDER.indexOf(delivery.delivery_status)) {
      throw new ApiError(400, 'The courier status cannot move backwards');
    }
    const company = c.courier_company || delivery.courier_company;
    const tracking = c.tracking_number || delivery.tracking_number;
    const dispatchDate = c.dispatch_date || delivery.dispatch_date;
    if (c.delivery_status !== 'Preparing Package' && (!company || !tracking || !dispatchDate)) {
      throw new ApiError(400, 'Courier company, tracking number and dispatch date are required once the package is shipped');
    }
    trackingAdded = Boolean(tracking) && tracking !== delivery.tracking_number;
    await delivery.update({
      courier_company: company,
      tracking_number: tracking,
      dispatch_date: dispatchDate,
      expected_delivery_date: c.expected_delivery_date || delivery.expected_delivery_date,
      courier_remarks: c.courier_remarks !== undefined ? c.courier_remarks || null : delivery.courier_remarks,
      delivery_status: c.delivery_status,
      delivered_date: c.delivery_status === 'Delivered' ? (delivery.delivered_date || new Date()) : delivery.delivered_date,
      admin_delivery_remarks: c.courier_remarks || delivery.admin_delivery_remarks,
    }, { transaction: t });

    if (request.status === 'Courier Processing' && ['Shipped', 'In Transit', 'Delivered'].includes(c.delivery_status)) {
      dispatched = true;
      await transition(request, 'Shipped', req.user, `Dispatched via ${company}, tracking ${tracking}`, t);
    }
    if (c.delivery_status === 'Delivered' && request.status === 'Shipped') {
      deliveredNow = true;
      await transition(request, 'Awaiting Resident Confirmation', req.user, 'Courier reports the package as delivered', t);
    }
    setAdminRemarks(request, c.courier_remarks);
    await request.save({ transaction: t });
  });

  const request = await RecoveryRequest.findByPk(req.params.id);
  const delivery = await RecoveryDelivery.findOne({ where: { recovery_request_id: request.id } });
  await logAdminAction({ adminId: req.user.user_id, action: 'recovery_courier_updated', targetType: 'recovery_request', targetId: request.id, details: c.delivery_status });

  if (dispatched) {
    notifyResident(request, 'recovery_dispatched', 'Your item has been dispatched',
      `Your item has been dispatched. Tracking Number: ${delivery.tracking_number}.`);
  } else if (trackingAdded) {
    notifyResident(request, 'recovery_tracking', 'Tracking information added',
      `Tracking information for request ${request.request_id} has been updated. Tracking Number: ${delivery.tracking_number}.`);
  }
  if (deliveredNow) {
    notifyResident(request, 'recovery_delivered', 'Item delivered',
      `Your item for request ${request.request_id} has been delivered. Please confirm that you received it.`);
  }
  return send(res, request.id, 200, 'Courier details updated');
});

exports.markCollected = catchAsync(async (req, res) => {
  await sequelize.transaction(async (t) => {
    const request = await findAccessible(req, { transaction: t });
    if (request.status !== 'Collection Requested') throw new ApiError(400, 'This request is not waiting for collection');
    await RecoveryDelivery.update(
      { delivered_date: new Date(), delivery_status: 'Delivered', admin_delivery_remarks: req.body.remarks || null },
      { where: { recovery_request_id: request.id }, transaction: t },
    );
    await transition(request, 'Delivered', req.user, req.body.remarks || 'Item collected by resident', t);
    await transition(request, 'Closed', req.user, 'Request completed', t);
    setAdminRemarks(request, req.body.remarks);
    await request.save({ transaction: t });
  });
  const request = await RecoveryRequest.findByPk(req.params.id);
  await logAdminAction({ adminId: req.user.user_id, action: 'recovery_collected', targetType: 'recovery_request', targetId: request.id });
  notifyResident(request, 'recovery_delivered', 'Item collected',
    `Your item for request ${request.request_id} has been handed over. The request is now closed.`);
  return send(res, request.id, 200, 'Marked as collected and closed');
});

exports.closeRequest = catchAsync(async (req, res) => {
  await sequelize.transaction(async (t) => {
    const request = await findAccessible(req, { transaction: t });
    if (request.status !== 'Item Not Found') throw new ApiError(400, 'Only requests marked "Item Not Found" can be closed here');
    await transition(request, 'Closed', req.user, req.body.remarks || 'Request closed', t);
    setAdminRemarks(request, req.body.remarks);
    await request.save({ transaction: t });
  });
  const request = await RecoveryRequest.findByPk(req.params.id);
  await logAdminAction({ adminId: req.user.user_id, action: 'recovery_closed', targetType: 'recovery_request', targetId: request.id });
  return send(res, request.id, 200, 'Request closed');
});

