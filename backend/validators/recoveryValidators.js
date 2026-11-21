const { body, param, query } = require('express-validator');

const CATEGORIES = ['Electronics', 'Clothing', 'Documents', 'Jewellery', 'Keys', 'Books', 'Personal Care', 'Other'];
const COURIER_STATUSES = ['Preparing Package', 'Shipped', 'In Transit', 'Delivered'];
const STATUSES = [
  'Submitted', 'Under Verification', 'Item Found', 'Item Not Found', 'Awaiting Resident Confirmation',
  'Collection Requested', 'Courier Requested', 'Payment Pending', 'Payment Completed',
  'Courier Processing', 'Shipped', 'Delivered', 'Closed',
];

const todayStr = () => {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

const isoDate = (field, { optional = false } = {}) => {
  const chain = body(field);
  if (optional) chain.optional({ checkFalsy: true });
  return chain.isISO8601({ strict: true, strictSeparator: true }).withMessage(`${field} must be a valid date (YYYY-MM-DD)`)
    .bail().matches(/^\d{4}-\d{2}-\d{2}$/).withMessage(`${field} must be a valid date (YYYY-MM-DD)`);
};

const idParam = param('id').isInt({ min: 1 }).withMessage('Invalid request id');

const createRecoveryRules = [
  body('room_number').optional({ checkFalsy: true }).trim().isLength({ max: 40 }),
  isoDate('check_in_date'),
  isoDate('check_out_date').custom((value, { req }) => {
    if (req.body.check_in_date && value < req.body.check_in_date) {
      throw new Error('Check-out date cannot be before check-in date');
    }
    return true;
  }),
  body('item_name').trim().notEmpty().withMessage('Item name is required').isLength({ max: 120 }),
  body('item_category').isIn(CATEGORIES).withMessage('Choose a valid item category'),
  body('item_description').trim().notEmpty().withMessage('Item description is required').isLength({ max: 2000 }),
  body('last_seen_location').trim().notEmpty().withMessage('Last seen location is required').isLength({ max: 150 }),
  isoDate('missing_date').custom((value) => {
    if (value > todayStr()) throw new Error('Missing date cannot be in the future');
    return true;
  }),
  body('additional_info').optional({ checkFalsy: true }).trim().isLength({ max: 2000 }),
];

const deliveryMethodRules = [
  body('method').isIn(['Collection', 'Courier']).withMessage('Choose Collection or Courier'),
  body('collection_date').if(body('method').equals('Collection'))
    .isISO8601({ strict: true }).withMessage('Choose a collection date')
    .bail().custom((v) => {
      if (v < todayStr()) throw new Error('Collection date cannot be in the past');
      return true;
    }),
  body('collection_time').if(body('method').equals('Collection'))
    .matches(/^([01]\d|2[0-3]):[0-5]\d$/).withMessage('Choose a collection time'),
  body('collection_remarks').optional({ checkFalsy: true }).trim().isLength({ max: 500 }),
];

const courierDetailsRules = [
  body('delivery_name').trim().notEmpty().withMessage('Delivery name is required').isLength({ max: 120 }),
  body('address').trim().notEmpty().withMessage('Delivery address is required').isLength({ max: 300 }),
  body('city').trim().notEmpty().withMessage('City is required').isLength({ max: 80 }),
  body('state').trim().notEmpty().withMessage('State is required').isLength({ max: 80 }),
  body('pincode').trim().matches(/^\d{6}$/).withMessage('Pincode must be 6 digits'),
  body('phone').trim().matches(/^\+?[0-9][0-9\s-]{6,17}$/).withMessage('Enter a valid phone number'),
];

const verifyRules = [
  body('result').isIn(['found', 'not_found']).withMessage('Result must be found or not_found'),
  body('remarks').trim().notEmpty().withMessage('Verification remarks are required').isLength({ max: 1000 }),
];

const remarksRules = [
  body('remarks').trim().notEmpty().withMessage('Remarks are required').isLength({ max: 1000 }),
];

const optionalRemarksRules = [body('remarks').optional({ checkFalsy: true }).trim().isLength({ max: 1000 })];

const paymentConfirmRules = [
  body('payment_reference').trim().notEmpty().withMessage('Payment reference is required').isLength({ max: 100 }),
  body('amount').isFloat({ gt: 0 }).withMessage('Amount must be a positive number'),
];

const mockPaymentRules = [body('outcome').isIn(['success', 'fail']).withMessage('Outcome must be success or fail')];

const courierRules = [
  body('courier_company').optional({ checkFalsy: true }).trim().isLength({ max: 100 }),
  body('tracking_number').optional({ checkFalsy: true }).trim().isLength({ max: 100 })
    .matches(/^[A-Za-z0-9\-_/ ]+$/).withMessage('Tracking number contains invalid characters'),
  isoDate('dispatch_date', { optional: true }),
  isoDate('expected_delivery_date', { optional: true }),
  body('courier_remarks').optional({ checkFalsy: true }).trim().isLength({ max: 500 }),
  body('delivery_status').isIn(COURIER_STATUSES).withMessage('Invalid courier status'),
];

const settingsRules = [
  body('courier_charge').isFloat({ gt: 0, max: 100000 }).withMessage('Courier charge must be between 0.01 and 100000'),
];

const adminListRules = [
  query('status').optional({ checkFalsy: true }).isIn(STATUSES),
  query('item_category').optional({ checkFalsy: true }).isIn(CATEGORIES),
  query('date_from').optional({ checkFalsy: true }).isISO8601({ strict: true }),
  query('date_to').optional({ checkFalsy: true }).isISO8601({ strict: true }),
];

module.exports = {
  CATEGORIES, STATUSES, idParam, createRecoveryRules, deliveryMethodRules, courierDetailsRules, verifyRules,
  remarksRules, optionalRemarksRules, paymentConfirmRules, mockPaymentRules, courierRules, settingsRules,
  adminListRules,
};
