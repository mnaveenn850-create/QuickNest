const bcrypt = require('bcrypt');
const crypto = require('crypto');
const { Op } = require('sequelize');
const { User, PasswordResetToken, LoginOtp, Notification, ResidentApartment, Apartment } = require('../models');
const catchAsync = require('../utils/catchAsync');
const ApiError = require('../utils/ApiError');
const ApiResponse = require('../utils/ApiResponse');
const generateToken = require('../utils/generateToken');
const sendEmail = require('../utils/sendEmail');
const sendLoggedEmail = require('../utils/sendLoggedEmail');
const { renderEmail } = require('../utils/emailTemplate');
const { notifyUser } = require('../utils/notify');

const SALT_ROUNDS = Number(process.env.BCRYPT_SALT_ROUNDS) || 12;
const OTP_EXPIRY_MINUTES = Number(process.env.OTP_EXPIRY_MINUTES) || 10;
const OTP_MAX_ATTEMPTS = Number(process.env.OTP_MAX_ATTEMPTS) || 5;
const MAIL_UNAVAILABLE =
  'Email is temporarily unavailable, so we cannot send codes or reset links right now. Please sign in with your password, or try again later.';

/** Stops early (HTTP 503) when this server cannot currently log in to the mail provider. */
async function requireMailService() {
  const mail = await sendEmail.checkMailReady();
  if (!mail.ok) {
    console.error(`Email service unavailable: ${mail.error}`);
    throw new ApiError(503, MAIL_UNAVAILABLE);
  }
}

const hashOtp = (code) => crypto.createHash('sha256').update(code).digest('hex');

exports.checkEmail = catchAsync(async (req, res) => {
  const { email } = req.body;
  const user = await User.findOne({ where: { email }, attributes: ['user_id'] });
  return ApiResponse.success(res, 200, 'Email checked', { exists: Boolean(user) });
});

exports.login = catchAsync(async (req, res) => {
  const { email, password } = req.body;

  const user = await User.scope('withPassword').findOne({ where: { email } });

  if (!user) {
    throw new ApiError(404, 'Email address is not registered. Please check your email or register first.');
  }
  if (!(await bcrypt.compare(password, user.password_hash))) {
    throw new ApiError(401, 'Incorrect password. Please try again.');
  }
  if (user.status !== 'active') {
    throw new ApiError(403, 'Account is not active');
  }

  user.last_login = new Date();
  await user.save();

  const token = generateToken(user);

  return ApiResponse.success(res, 200, 'Login successful', {
    token,
    user: { user_id: user.user_id, full_name: user.full_name, role: user.role },
  });
});

exports.requestLoginOtp = catchAsync(async (req, res) => {
  await requireMailService();
  const { email } = req.body;
  const user = await User.findOne({ where: { email } });

  // Same account-enumeration guard as forgotPassword: always return the
  // generic success message, and only do the real work when a matching,
  // active account actually exists.
  if (user && user.status === 'active') {
    // Burn any still-live codes for this user so only the newest one works.
    await LoginOtp.update(
      { used: true },
      { where: { user_id: user.user_id, used: false, expires_at: { [Op.gt]: new Date() } } },
    );

    const code = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
    await LoginOtp.create({
      user_id: user.user_id,
      code_hash: hashOtp(code),
      expires_at: new Date(Date.now() + OTP_EXPIRY_MINUTES * 60 * 1000),
    });

    const subject = 'Your sign-in code';
    const sent = await sendLoggedEmail({
      userId: user.user_id,
      to: user.email,
      subject,
      html: renderEmail({
        heading: 'Your sign-in code',
        bodyLines: [
          `Hi ${user.full_name || 'there'}, use this code to sign in to your Smart Apartment account:`,
          `This code expires in ${OTP_EXPIRY_MINUTES} minutes and can only be used once.`,
          "If you didn't request this, you can safely ignore this email.",
        ],
        highlight: code,
      }),
    });
    if (!sent.ok) {
      // Nothing was delivered, so this code must not stay usable. The response stays
      // generic (it must not reveal whether the account exists); the real reason
      // is in email_logs and the server log.
      await LoginOtp.update({ used: true }, { where: { user_id: user.user_id, used: false } });
    }
  }

  return ApiResponse.success(res, 200, 'If that account exists, a sign-in code has been sent');
});

exports.verifyLoginOtp = catchAsync(async (req, res) => {
  const { email, code } = req.body;
  const user = await User.findOne({ where: { email } });
  if (!user) {
    throw new ApiError(401, 'Invalid or expired code');
  }

  const record = await LoginOtp.findOne({
    where: { user_id: user.user_id, used: false, expires_at: { [Op.gt]: new Date() } },
    order: [['created_at', 'DESC']],
  });
  if (!record) {
    throw new ApiError(401, 'Invalid or expired code');
  }
  if (record.attempts >= OTP_MAX_ATTEMPTS) {
    record.used = true;
    await record.save();
    throw new ApiError(401, 'Too many incorrect attempts. Request a new code.');
  }

  if (record.code_hash !== hashOtp(code)) {
    record.attempts += 1;
    await record.save();
    throw new ApiError(401, 'Invalid or expired code');
  }
  if (user.status !== 'active') {
    throw new ApiError(403, 'Account is not active');
  }

  record.used = true;
  await record.save();

  user.last_login = new Date();
  await user.save();

  const token = generateToken(user);

  return ApiResponse.success(res, 200, 'Login successful', {
    token,
    user: { user_id: user.user_id, full_name: user.full_name, role: user.role },
  });
});

exports.logout = catchAsync(async (req, res) => {
  return ApiResponse.success(res, 200, 'Logged out');
});

exports.forgotPassword = catchAsync(async (req, res) => {
  await requireMailService();
  const { email } = req.body;
  const user = await User.findOne({ where: { email } });

  if (user) {
    const rawToken = crypto.randomBytes(32).toString('hex');
    const token_hash = crypto.createHash('sha256').update(rawToken).digest('hex');

    const expiryMinutes = Number(process.env.PASSWORD_RESET_TOKEN_EXPIRY_MINUTES) || 30;
    await PasswordResetToken.create({
      user_id: user.user_id,
      token_hash,
      expires_at: new Date(Date.now() + expiryMinutes * 60 * 1000),
    });

    // A real, clickable reset link only makes sense by email, so this stays
    // a direct sendEmail (not notifyUser, which would fire its own generic
    // email and end up sending two). The in-app bell entry is separate and
    // always created, regardless of whether the email itself goes through.
    try {
      await Notification.create({
        user_id: user.user_id,
        notification_type: 'password_reset_requested',
        title: 'Password reset requested',
        message: "A password reset was requested for your account. If this wasn't you, you can ignore the email that follows.",
      });
    } catch (err) {
      console.error('Failed to create password-reset notification:', err.message);
    }

    const resetLink = `${process.env.FRONTEND_URL}/reset-password.html?token=${rawToken}`;
    await sendLoggedEmail({
      userId: user.user_id,
      to: user.email,
      subject: 'Reset your password',
      html: renderEmail({
        heading: 'Reset your password',
        bodyLines: [
          `Hi ${user.full_name || 'there'}, we received a request to reset the password for your Smart Apartment account.`,
          `This link will expire in ${expiryMinutes} minutes for your account's safety.`,
          "If you didn't request this, you can safely ignore this email — your password will stay unchanged.",
        ],
        ctaLabel: 'Reset password',
        ctaUrl: resetLink,
      }),
    });
  }

  return ApiResponse.success(res, 200, 'If that account exists, a reset link has been sent');
});

exports.resetPassword = catchAsync(async (req, res) => {
  const { token, password } = req.body;
  const token_hash = crypto.createHash('sha256').update(token).digest('hex');

  const record = await PasswordResetToken.findOne({
    where: { token_hash, used: false, expires_at: { [Op.gt]: new Date() } },
  });
  if (!record) {
    throw new ApiError(400, 'Reset link is invalid or has expired');
  }

  const password_hash = await bcrypt.hash(password, SALT_ROUNDS);
  const user = await User.findByPk(record.user_id);
  user.password_hash = password_hash;
  await user.save();

  record.used = true;
  await record.save();

  try {
    await Notification.create({
      user_id: user.user_id,
      notification_type: 'password_changed',
      title: 'Password changed',
      message: 'Your password was just changed. Contact your building admin immediately if this was not you.',
    });
  } catch (err) {
    console.error('Failed to create password-changed notification:', err.message);
  }

  await sendLoggedEmail({
    userId: user.user_id,
    to: user.email,
    subject: 'Your password was changed',
    html: renderEmail({
      heading: 'Your password was changed',
      bodyLines: [
        `Hi ${user.full_name || 'there'}, this confirms the password for your Smart Apartment account was just changed.`,
        'If you made this change, no further action is needed.',
        "If you didn't do this, please contact your building admin immediately — your account may be compromised.",
      ],
    }),
  });

  return ApiResponse.success(res, 200, 'Password has been reset');
});

exports.getProfile = catchAsync(async (req, res) => {
  const profile = req.user.toJSON();

  // Residents' current unit is surfaced here so pages like "New complaint"
  // can show it read-only, straight from the authenticated user's own
  // record — never something the client can supply itself.
  if (req.user.role === 'resident') {
    const residentApartment = await ResidentApartment.findOne({
      where: { user_id: req.user.user_id, is_current: true },
      include: [{ model: Apartment }],
    });
    profile.apartment = residentApartment ? residentApartment.Apartment : null;
  }

  return ApiResponse.success(res, 200, 'Profile fetched', profile);
});

exports.updateProfile = catchAsync(async (req, res) => {
  const { full_name, phone } = req.body;
  await req.user.update({ full_name, phone });
  return ApiResponse.success(res, 200, 'Profile updated', req.user);
});

exports.changePassword = catchAsync(async (req, res) => {
  const { current_password, new_password } = req.body;
  const user = await User.scope('withPassword').findByPk(req.user.user_id);

  if (!(await bcrypt.compare(current_password, user.password_hash))) {
    // 400, not 401: a 401 tells the browser the session expired and signs the user out.
    throw new ApiError(400, 'Current password is incorrect');
  }

  user.password_hash = await bcrypt.hash(new_password, SALT_ROUNDS);
  await user.save();

  return ApiResponse.success(res, 200, 'Password changed successfully');
});
