/**
 * Shared pagination for list endpoints.
 *
 * Validation (validators/queryValidators.js) rejects page=0, negative or
 * non-numeric values with HTTP 400. This helper is the second line of defence and
 * the place where the ceiling is applied: a limit above the maximum is not an
 * error, it is clamped, so a client asking for "everything" gets one safe page.
 */
const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 100;
const MAX_PAGE = 100000;

function toPositiveInt(value, fallback) {
  const n = Number.parseInt(value, 10);
  return Number.isFinite(n) && n >= 1 ? n : fallback;
}

/**
 * @param {object} query            req.query
 * @param {{defaultLimit?:number,maxLimit?:number}} [opts]
 * @returns {{page:number, limit:number, offset:number}}
 */
function parsePagination(query = {}, { defaultLimit = DEFAULT_LIMIT, maxLimit = MAX_LIMIT } = {}) {
  const page = Math.min(toPositiveInt(query.page, 1), MAX_PAGE);
  const limit = Math.min(toPositiveInt(query.limit, defaultLimit), maxLimit);
  return { page, limit, offset: (page - 1) * limit };
}

/** The pagination fields every paged response carries. */
function pageMeta(total, { page, limit }) {
  return { total, page, limit, pages: Math.max(Math.ceil(total / limit), 1) };
}

module.exports = { parsePagination, pageMeta, DEFAULT_LIMIT, MAX_LIMIT };
