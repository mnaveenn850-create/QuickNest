const { body } = require('express-validator');

const createUserRules = [
  body('full_name').trim().notEmpty().isLength({ max: 120 }),
  body('email').isEmail().normalizeEmail(),
  body('phone').trim().matches(/^[0-9+\-\s]{7,20}$/),
  body('password').isLength({ min: 8 }),
  body('role').isIn(['resident', 'admin', 'maintenance_staff']),
];

const updateUserRules = [
  body('full_name').trim().notEmpty().withMessage('Full name is required').isLength({ max: 120 }),
  body('phone').trim().matches(/^[0-9+\-\s]{7,20}$/).withMessage('Valid phone number required'),
  body('staff_category').optional({ checkFalsy: true }).trim().isLength({ max: 60 }),
];

const statusRules = [body('status').isIn(['active', 'inactive', 'suspended'])];

const assignApartmentRules = [body('apartment_id').isInt()];

module.exports = { createUserRules, updateUserRules, statusRules, assignApartmentRules };
