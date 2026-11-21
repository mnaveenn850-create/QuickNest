const { body } = require('express-validator');

const checkEmailRules = [body('email').trim().isEmail().withMessage('Valid email required').normalizeEmail()];

const loginRules = [
  body('email').trim().isEmail().withMessage('Valid email required').normalizeEmail(),
  body('password').notEmpty().withMessage('Password is required'),
];

const requestOtpRules = [body('email').trim().isEmail().withMessage('Valid email required').normalizeEmail()];

const verifyOtpRules = [
  body('email').trim().isEmail().withMessage('Valid email required').normalizeEmail(),
  body('code').trim().matches(/^\d{6}$/).withMessage('Enter the 6-digit code'),
];

const forgotPasswordRules = [body('email').isEmail().withMessage('Valid email required').normalizeEmail()];

const resetPasswordRules = [
  body('token').notEmpty().withMessage('Reset token is required'),
  body('password')
    .isLength({ min: 8 }).withMessage('Password must be at least 8 characters')
    .matches(/[A-Z]/).withMessage('Password needs an uppercase letter')
    .matches(/[0-9]/).withMessage('Password needs a number'),
];

const changePasswordRules = [
  body('current_password').notEmpty(),
  body('new_password')
    .isLength({ min: 8 }).withMessage('Password must be at least 8 characters')
    .matches(/[A-Z]/).withMessage('Password needs an uppercase letter')
    .matches(/[0-9]/).withMessage('Password needs a number'),
];

module.exports = {
  checkEmailRules, loginRules, forgotPasswordRules, resetPasswordRules, changePasswordRules,
  requestOtpRules, verifyOtpRules,
};
