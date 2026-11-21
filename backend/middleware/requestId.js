const crypto = require('crypto');

// A caller-supplied ID is accepted only if it is short and made of safe characters
// (it ends up in logs and a response header).
const SAFE_ID = /^[A-Za-z0-9._-]{8,64}$/;

module.exports = (req, res, next) => {
  const incoming = req.headers['x-request-id'];
  req.id = typeof incoming === 'string' && SAFE_ID.test(incoming) ? incoming : crypto.randomUUID();
  res.setHeader('X-Request-Id', req.id);
  next();
};
