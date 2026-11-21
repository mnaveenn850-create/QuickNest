const router = require('express').Router();
const authController = require('../controllers/authController');
const { authenticate } = require('../middleware/auth');
const validate = require('../middleware/validate');
const ApiError = require('../utils/ApiError');
const { authLimiter, otpRequestLimiter } = require('../middleware/rateLimiter');
const {
  checkEmailRules, loginRules, forgotPasswordRules, resetPasswordRules, changePasswordRules,
  requestOtpRules, verifyOtpRules,
} = require('../validators/authValidators');

// Public self-registration is switched off: resident accounts are created by an admin
// (POST /api/users). The route is kept only to answer clearly instead of "not found".
router.post('/register', (req, res, next) => next(new ApiError(
  403, 'Accounts are created by the apartment office. Please contact them to get an account.', null, 'REGISTRATION_DISABLED',
)));
router.post('/check-email', authLimiter, checkEmailRules, validate, authController.checkEmail);
router.post('/login', authLimiter, loginRules, validate, authController.login);
router.post('/otp/request', otpRequestLimiter, requestOtpRules, validate, authController.requestLoginOtp);
router.post('/otp/verify', authLimiter, verifyOtpRules, validate, authController.verifyLoginOtp);
router.post('/logout', authenticate, authController.logout);
router.post('/forgot-password', authLimiter, forgotPasswordRules, validate, authController.forgotPassword);
router.post('/reset-password', authLimiter, resetPasswordRules, validate, authController.resetPassword);
router.get('/profile', authenticate, authController.getProfile);
router.put('/profile', authenticate, authController.updateProfile);
router.put('/change-password', authenticate, changePasswordRules, validate, authController.changePassword);

module.exports = router;
