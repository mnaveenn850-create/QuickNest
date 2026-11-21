const { logRequestError } = require('../utils/logger');
const { BY_STATUS } = require('../utils/errorCodes');

const INTERNAL_MESSAGE = 'The server hit an unexpected problem. Please try again; if it keeps happening, quote the request ID.';

/**
 * Turns any error into the standard envelope:
 *   { success:false, message, details?, error:{ code, requestId } }
 * `message` and `details` are unchanged from before (the frontend reads them);
 * `error.code` is the new stable code. Internal errors (SQL, stack traces, paths)
 * are never sent to the client — they are logged server-side with the request ID.
 */
module.exports = (err, req, res, next) => { // eslint-disable-line no-unused-vars
  let status = err.statusCode;
  let message = err.message;
  let code = err.code && /^[A-Z][A-Z0-9_]+$/.test(err.code) ? err.code : null; // ApiError codes only
  let details = err.details;

  if (err.name === 'SequelizeUniqueConstraintError') {
    status = 409; message = 'A record with these details already exists'; code = 'DUPLICATE_RECORD';
  } else if (err.name === 'SequelizeValidationError') {
    status = 400; message = err.errors.map((e) => e.message).join(', '); code = 'VALIDATION_ERROR';
  } else if (err.name === 'SequelizeForeignKeyConstraintError') {
    status = 400; message = 'Referenced record does not exist'; code = 'INVALID_REFERENCE';
  } else if (/^Sequelize(Connection|HostNotFound|HostNotReachable|AccessDenied)/.test(err.name)) {
    status = 503; message = 'The service is temporarily unavailable. Please try again shortly.'; code = 'DATABASE_UNAVAILABLE';
  } else if (err instanceof URIError) {
    status = 400; message = 'The request URL is not valid'; code = 'BAD_REQUEST';
  } else if (err.type === 'entity.parse.failed') {
    status = 400; message = 'The request body is not valid JSON'; code = 'INVALID_JSON';
  } else if (err.type === 'entity.too.large') {
    status = 413; message = 'The request is too large'; code = 'PAYLOAD_TOO_LARGE';
  } else if (err.message === 'Origin not allowed by CORS') {
    status = 403; message = 'This origin is not allowed'; code = 'CORS_NOT_ALLOWED';
  } else if (err.name === 'MulterError') {
    status = 400; code = err.code === 'LIMIT_FILE_SIZE' ? 'UPLOAD_TOO_LARGE' : 'UPLOAD_INVALID';
    message = err.code === 'LIMIT_FILE_SIZE' ? 'The file is too large' : 'Invalid file upload';
  } else if (!status || !(err.isOperational || (err.expose && status < 500))) {
    // Anything we did not raise ourselves is an internal fault: never leak its text.
    status = 500; message = INTERNAL_MESSAGE; code = 'INTERNAL_SERVER_ERROR'; details = undefined;
  }

  if (!code) code = BY_STATUS[status] || (status >= 500 ? 'INTERNAL_SERVER_ERROR' : 'BAD_REQUEST');

  logRequestError(req, { status, code, err });

  res.status(status).json({
    success: false,
    message,
    ...(details ? { details } : {}),
    error: { code, requestId: req.id },
  });
};
