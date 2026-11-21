const { body } = require('express-validator');

const createAnnouncementRules = [
  body('title').trim().notEmpty().withMessage('Title is required').isLength({ max: 150 }),
  body('message').trim().notEmpty().withMessage('Message is required').isLength({ max: 1000 }),
  body('audience').optional().isIn(['all', 'resident', 'maintenance_staff']),
];

module.exports = { createAnnouncementRules };
