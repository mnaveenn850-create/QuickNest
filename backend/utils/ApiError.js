const { codeFor } = require('./errorCodes');

class ApiError extends Error {
  /**
   * @param {number} statusCode HTTP status
   * @param {string} message    safe, user-facing message
   * @param {*} details         optional extra info (e.g. field errors) — kept for backward compatibility
   * @param {string} [code]     stable error code; derived from the message/status when omitted
   */
  constructor(statusCode, message, details = null, code = null) {
    super(message);
    this.statusCode = statusCode;
    this.details = details;
    this.code = code || codeFor(statusCode, message);
    this.isOperational = true;
    Error.captureStackTrace(this, this.constructor);
  }
}

module.exports = ApiError;
