const path = require('path');
const fs = require('fs');
const { ComplaintEvidence, Complaint, RecoveryRequest } = require('../models');
const { Op } = require('sequelize');
const catchAsync = require('../utils/catchAsync');
const ApiError = require('../utils/ApiError');

const UPLOADS_DIR = path.join(__dirname, '..', 'uploads');
// Names we generate are hex (optionally prefixed "rec-") plus a short extension.
const SAFE_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;

const notFound = () => new ApiError(404, 'File not found', null, 'FILE_NOT_FOUND');
const denied = () => new ApiError(403, 'You do not have access to this file', null, 'FILE_ACCESS_DENIED');

/**
 * Serves a protected upload — only after BOTH checks pass:
 *   1. authentication (the route is behind authenticate), and
 *   2. authorization for the record the file belongs to:
 *        complaint evidence  -> the resident who owns the complaint, the staff member it
 *                               is assigned to, or an admin;
 *        recovery photos     -> the resident who filed the request, or an admin.
 * A file that no database record points to is never served, so stray or planted files
 * in the uploads folder stay unreachable.
 */
exports.serveFile = catchAsync(async (req, res) => {
  const { name } = req.params;
  if (!SAFE_NAME.test(name) || name.includes('..')) throw notFound();

  const filePath = path.join(UPLOADS_DIR, name);
  if (path.dirname(filePath) !== UPLOADS_DIR) throw notFound(); // path-traversal guard
  const storedAs = `/uploads/${name}`;
  const { role, user_id: userId } = req.user;

  let mime = null;
  let found = false;
  let allowed = false;

  const evidence = await ComplaintEvidence.findOne({ where: { file_path: storedAs } });
  if (evidence) {
    found = true;
    mime = evidence.file_type;
    const complaint = await Complaint.findByPk(evidence.complaint_id, { attributes: ['complaint_id', 'resident_id', 'assigned_staff_id'] });
    if (complaint) {
      allowed = role === 'admin'
        || (role === 'resident' && complaint.resident_id === userId)
        || (role === 'maintenance_staff' && complaint.assigned_staff_id === userId);
    }
  }

  if (!found) {
    const recovery = await RecoveryRequest.findOne({
      where: { [Op.or]: [{ item_photo: storedAs }, { found_item_photo: storedAs }] },
      attributes: ['id', 'resident_id'],
    });
    if (recovery) {
      found = true;
      allowed = role === 'admin' || (role === 'resident' && recovery.resident_id === userId);
    }
  }

  if (!found) throw notFound();
  if (!allowed) throw denied();
  if (!fs.existsSync(filePath)) throw notFound();

  // Personal files: usable only by this browser, revalidated (not reused blindly) each time.
  res.setHeader('Cache-Control', 'private, no-cache');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (mime) res.type(mime);
  // sendFile adds ETag / Last-Modified and byte-range support (video seeking).
  res.sendFile(filePath, { dotfiles: 'deny', headers: { 'Content-Disposition': 'inline' } }, (err) => {
    if (err && !res.headersSent) res.status(404).json({ success: false, message: 'File not found', error: { code: 'FILE_NOT_FOUND', requestId: req.id } });
  });
});
