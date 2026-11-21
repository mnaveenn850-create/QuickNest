const { body } = require('express-validator');

const createApartmentRules = [
  body('block').trim().notEmpty().withMessage('Block is required').isLength({ max: 20 }),
  body('flat_number').trim().notEmpty().withMessage('Flat number is required').isLength({ max: 20 }),
  body('floor').optional({ checkFalsy: true }).trim().isLength({ max: 10 }),
];

const updateApartmentRules = [
  body('block').optional().trim().notEmpty().withMessage('Block cannot be empty').isLength({ max: 20 }),
  body('flat_number').optional().trim().notEmpty().withMessage('Flat number cannot be empty').isLength({ max: 20 }),
  body('floor').optional({ checkFalsy: true }).trim().isLength({ max: 10 }),
  body('is_active').optional().isBoolean().withMessage('is_active must be true or false'),
];

module.exports = { createApartmentRules, updateApartmentRules };
