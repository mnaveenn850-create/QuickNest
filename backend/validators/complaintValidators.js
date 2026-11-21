const { body } = require('express-validator');

const LOCATION_AREAS = ['Bathroom', 'Kitchen', 'Bedroom', 'Living Room', 'Balcony', 'Corridor', 'Parking', 'Lift', 'Common Area', 'Other'];
const ACCESS_OPTIONS = ['Anytime', 'Morning (8am-12pm)', 'Afternoon (12pm-5pm)', 'Evening (5pm-8pm)', 'Only when I am home'];

const createComplaintRules = [
  body('title').trim().notEmpty().isLength({ max: 150 }),
  body('category_id').isInt(),
  body('problem_other').optional({ checkFalsy: true }).trim().isLength({ max: 150 }),
  body('priority').optional().isIn(['Low', 'Medium', 'High', 'Emergency']),
  body('description').trim().notEmpty().isLength({ max: 2000 }),
  body('location').optional({ checkFalsy: true }).trim().isLength({ max: 150 }),
  body('location_area').optional({ checkFalsy: true }).isIn(LOCATION_AREAS).withMessage('Choose a valid place'),
  body('location_block').optional({ checkFalsy: true }).trim().isLength({ max: 20 }),
  body('location_floor').optional({ checkFalsy: true }).trim().isLength({ max: 10 }),
  body('issue_started_at').optional({ checkFalsy: true }).isISO8601().withMessage('Enter a valid start date')
    .bail().custom((v) => {
      if (new Date(v).getTime() > Date.now() + 5 * 60 * 1000) throw new Error('Start date cannot be in the future');
      return true;
    }),
  body('is_recurring').optional({ nullable: true, checkFalsy: true }).isBoolean().withMessage('Recurring must be yes or no'),
  body('affected_area').optional({ checkFalsy: true }).trim().isLength({ max: 200 }),
  body('access_availability').optional({ checkFalsy: true }).isIn(ACCESS_OPTIONS).withMessage('Choose a valid access option'),
  body('permission_to_enter').optional({ nullable: true, checkFalsy: true }).isBoolean().withMessage('Permission must be yes or no'),
  body('additional_info').optional({ checkFalsy: true }).trim().isLength({ max: 2000 }),
];

const statusRules = [
  body('status').isIn(['Submitted', 'Verified', 'Assigned', 'In Progress', 'Resolved', 'Resident Confirmed', 'Closed']),
  body('remarks').optional().trim(),
];

const priorityRules = [body('priority').isIn(['Low', 'Medium', 'High', 'Emergency'])];

const assignRules = [body('staff_id').isInt()];

const remarkRules = [body('remarks').trim().notEmpty()];

const resolveRules = [body('resolution_description').trim().notEmpty(), body('remarks').optional().trim()];

const rejectRules = [body('reason').trim().notEmpty().withMessage('A rejection reason is required').isLength({ max: 500 })];

const reopenRules = [body('reason').trim().notEmpty().withMessage('A reason is required to reopen a complaint').isLength({ max: 500 })];

const rateRules = [
  body('rating').isInt({ min: 1, max: 5 }).withMessage('Rating must be between 1 and 5'),
  body('feedback').optional({ checkFalsy: true }).trim().isLength({ max: 1000 }),
];

module.exports = {
  LOCATION_AREAS, ACCESS_OPTIONS, createComplaintRules, statusRules, priorityRules, assignRules, remarkRules, resolveRules,
  rejectRules, reopenRules, rateRules,
};
