/**
 * Stable, machine-readable error codes. The human `message` stays as it was
 * (the frontend shows it); `error.code` is what clients and tests can rely on.
 *
 * ApiError accepts an explicit code. When none is given, the code is looked up
 * from the message (so existing `new ApiError(404, 'Complaint not found')` calls
 * get COMPLAINT_NOT_FOUND without touching every call site), and otherwise falls
 * back to a default for the HTTP status.
 */
const BY_STATUS = {
  400: 'BAD_REQUEST',
  401: 'AUTH_REQUIRED',
  403: 'FORBIDDEN',
  404: 'NOT_FOUND',
  409: 'CONFLICT',
  413: 'PAYLOAD_TOO_LARGE',
  422: 'VALIDATION_ERROR',
  429: 'RATE_LIMITED',
  500: 'INTERNAL_SERVER_ERROR',
  503: 'SERVICE_UNAVAILABLE',
};

// [pattern tested against the message, code] — first match wins.
const BY_MESSAGE = [
  [/^Validation failed$/i, 'VALIDATION_ERROR'],
  [/^Authentication required$/i, 'AUTH_REQUIRED'],
  [/^Invalid or expired token$/i, 'TOKEN_INVALID'],
  [/^Account not found or inactive$/i, 'ACCOUNT_INACTIVE'],
  [/^Account is not active$/i, 'ACCOUNT_INACTIVE'],
  [/^Invalid or expired code$/i, 'OTP_INVALID'],
  [/^Too many incorrect attempts/i, 'OTP_TOO_MANY_ATTEMPTS'],
  [/^Incorrect password/i, 'INVALID_CREDENTIALS'],
  [/^Invalid email or password/i, 'INVALID_CREDENTIALS'],
  [/^Email is temporarily unavailable/i, 'EMAIL_SERVICE_UNAVAILABLE'],
  [/^You do not have permission/i, 'FORBIDDEN'],
  [/^Route not found$/i, 'ROUTE_NOT_FOUND'],
  [/^Complaint not found$/i, 'COMPLAINT_NOT_FOUND'],
  [/^User not found$/i, 'USER_NOT_FOUND'],
  [/^Maintenance staff member not found$/i, 'STAFF_NOT_FOUND'],
  [/^Notification not found$/i, 'NOTIFICATION_NOT_FOUND'],
  [/^Apartment not found$/i, 'APARTMENT_NOT_FOUND'],
  [/^Announcement not found$/i, 'ANNOUNCEMENT_NOT_FOUND'],
  [/^Evidence not found$/i, 'EVIDENCE_NOT_FOUND'],
  [/^Recovery request not found$/i, 'RECOVERY_NOT_FOUND'],
  [/^File not found$/i, 'FILE_NOT_FOUND'],
  [/^This complaint has already been rated$/i, 'ALREADY_RATED'],
  [/already exists/i, 'DUPLICATE_RECORD'],
  [/^Unsupported file type$/i, 'UPLOAD_NOT_ALLOWED'],
  [/Only JPG, PNG or WEBP/i, 'UPLOAD_NOT_ALLOWED'],
  [/not a valid image|does not match its file type/i, 'UPLOAD_NOT_ALLOWED'],
  [/must be .* MB or smaller|too large/i, 'UPLOAD_TOO_LARGE'],
  [/^Invalid file upload$/i, 'UPLOAD_INVALID'],
  [/not assigned to you|only .* your own|can only (view|access|add|rate|confirm|reopen)/i, 'FORBIDDEN'],
];

function codeFor(statusCode, message) {
  const hit = BY_MESSAGE.find(([re]) => re.test(message || ''));
  if (hit) return hit[1];
  return BY_STATUS[statusCode] || (statusCode >= 500 ? 'INTERNAL_SERVER_ERROR' : 'BAD_REQUEST');
}

module.exports = { codeFor, BY_STATUS };
