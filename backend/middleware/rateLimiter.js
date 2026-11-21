const rateLimit = require('express-rate-limit');
const ApiError = require('../utils/ApiError');

// All limiters hand over to the central error handler so a 429 has the same
// envelope as every other error ({ success, message, error:{ code:'RATE_LIMITED' } }).
// Values are env-driven so they can be tuned per environment without a code change.
const make = ({ windowEnv, maxEnv, windowDefault = 15, maxDefault, message, keyByUser = false, skip }) =>
  rateLimit({
    windowMs: (Number(process.env[windowEnv]) || windowDefault) * 60 * 1000,
    max: Number(process.env[maxEnv]) || maxDefault,
    standardHeaders: true,
    legacyHeaders: false,
    ...(skip ? { skip } : {}),
    // Authenticated write limits are per account, so one noisy user behind a shared
    // building router can't lock out neighbours (and vice versa).
    ...(keyByUser ? { keyGenerator: (req) => (req.user ? `u${req.user.user_id}` : req.ip) } : {}),
    handler: (req, res, next) => next(new ApiError(429, message, null, 'RATE_LIMITED')),
  });

// Login attempts, registration-style endpoints, password reset.
const authLimiter = make({
  windowEnv: 'AUTH_RATE_LIMIT_WINDOW_MINUTES', maxEnv: 'AUTH_RATE_LIMIT_MAX', maxDefault: 10,
  message: 'Too many attempts, please try again later',
});

// Looser general ceiling for everything under /api.
const apiLimiter = make({
  windowEnv: 'API_RATE_LIMIT_WINDOW_MINUTES', maxEnv: 'API_RATE_LIMIT_MAX', maxDefault: 300,
  message: 'Too many requests, please slow down and try again shortly',
  skip: (req) => req.path.startsWith('/files/'), // downloads have their own limiter below
});

// Each request sends a real email, so this caps inbox flooding independently of authLimiter.
const otpRequestLimiter = make({
  windowEnv: 'OTP_RATE_LIMIT_WINDOW_MINUTES', maxEnv: 'OTP_RATE_LIMIT_MAX', maxDefault: 5,
  message: 'Too many code requests, please try again later',
});

// Abuse-prone writes. Generous enough for real use (a resident files a handful of
// complaints a day), tight enough to stop scripts. All are per signed-in user.
const complaintCreateLimiter = make({
  windowEnv: 'COMPLAINT_RATE_LIMIT_WINDOW_MINUTES', maxEnv: 'COMPLAINT_RATE_LIMIT_MAX', maxDefault: 10, keyByUser: true,
  message: 'You are submitting complaints too quickly. Please wait a few minutes and try again.',
});
const uploadLimiter = make({
  windowEnv: 'UPLOAD_RATE_LIMIT_WINDOW_MINUTES', maxEnv: 'UPLOAD_RATE_LIMIT_MAX', maxDefault: 40, keyByUser: true,
  message: 'Too many file uploads. Please wait a few minutes and try again.',
});
const recoveryCreateLimiter = make({
  windowEnv: 'RECOVERY_RATE_LIMIT_WINDOW_MINUTES', maxEnv: 'RECOVERY_RATE_LIMIT_MAX', maxDefault: 10, keyByUser: true,
  message: 'You are submitting recovery requests too quickly. Please wait a few minutes and try again.',
});
const notificationWriteLimiter = make({
  windowEnv: 'NOTIFICATION_RATE_LIMIT_WINDOW_MINUTES', maxEnv: 'NOTIFICATION_RATE_LIMIT_MAX', maxDefault: 120, keyByUser: true,
  message: 'Too many notification updates. Please try again shortly.',
});

// Photo/video downloads: a gallery page can request many files at once, so this is
// much higher than the general limit — but still per signed-in user.
const fileLimiter = make({
  windowEnv: 'FILE_RATE_LIMIT_WINDOW_MINUTES', maxEnv: 'FILE_RATE_LIMIT_MAX', maxDefault: 600, keyByUser: true,
  message: 'Too many file requests. Please wait a moment and try again.',
});

module.exports = {
  fileLimiter,
  authLimiter, apiLimiter, otpRequestLimiter,
  complaintCreateLimiter, uploadLimiter, recoveryCreateLimiter, notificationWriteLimiter,
};
