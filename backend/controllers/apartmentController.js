const { Op } = require('sequelize');
const { Apartment, ResidentApartment, User } = require('../models');
const catchAsync = require('../utils/catchAsync');
const ApiError = require('../utils/ApiError');
const ApiResponse = require('../utils/ApiResponse');
const { logAdminAction } = require('../utils/audit');

exports.listApartments = catchAsync(async (req, res) => {
  // Residents and staff only need the unit list (e.g. to pick a block);
  // who lives where is admin-only information.
  if (req.user.role !== 'admin') {
    const units = await Apartment.findAll({
      where: { is_active: true },
      attributes: ['apartment_id', 'block', 'flat_number', 'floor', 'is_active'],
      order: [['block', 'ASC'], ['flat_number', 'ASC']],
    });
    return ApiResponse.success(res, 200, 'Apartments fetched', units);
  }
  const apartments = await Apartment.findAll({
    order: [['block', 'ASC'], ['flat_number', 'ASC']],
    include: [{
      model: ResidentApartment,
      where: { is_current: true },
      required: false,
      include: [{ model: User, attributes: ['user_id', 'full_name', 'email'] }],
    }],
  });
  return ApiResponse.success(res, 200, 'Apartments fetched', apartments);
});

exports.createApartment = catchAsync(async (req, res) => {
  const { block, flat_number, floor } = req.body;

  const existing = await Apartment.findOne({ where: { block, flat_number } });
  if (existing) throw new ApiError(409, 'An apartment with this block and flat number already exists');

  const apartment = await Apartment.create({ block, flat_number, floor });
  return ApiResponse.success(res, 201, 'Apartment created', apartment);
});

exports.updateApartment = catchAsync(async (req, res) => {
  const apartment = await Apartment.findByPk(req.params.id);
  if (!apartment) throw new ApiError(404, 'Apartment not found');

  const block = req.body.block !== undefined ? req.body.block : apartment.block;
  const flat = req.body.flat_number !== undefined ? req.body.flat_number : apartment.flat_number;
  const clash = await Apartment.findOne({
    where: { block, flat_number: flat, apartment_id: { [Op.ne]: apartment.apartment_id } },
  });
  if (clash) throw new ApiError(409, 'An apartment with this block and flat number already exists');

  const isActive = req.body.is_active === undefined ? apartment.is_active : req.body.is_active === true || req.body.is_active === 'true';
  if (apartment.is_active && !isActive) {
    const occupant = await ResidentApartment.findOne({ where: { apartment_id: apartment.apartment_id, is_current: true } });
    if (occupant) throw new ApiError(400, 'This apartment has a resident assigned. Move the resident out before deactivating it.');
  }

  await apartment.update({
    block,
    flat_number: flat,
    floor: req.body.floor !== undefined ? req.body.floor || null : apartment.floor,
    is_active: isActive,
  });
  await logAdminAction({
    adminId: req.user.user_id,
    action: 'update_apartment',
    targetType: 'apartment',
    targetId: apartment.apartment_id,
    details: `${block}-${flat}, active=${isActive}`,
  });
  return ApiResponse.success(res, 200, 'Apartment updated', apartment);
});
