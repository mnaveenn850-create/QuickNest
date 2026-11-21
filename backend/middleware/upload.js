const multer = require('multer');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const ApiError = require('../utils/ApiError');
const { detectMime } = require('../utils/fileSignature');

// Which file extensions are acceptable for each MIME type we know how to verify.
const EXTENSIONS = {
  'image/jpeg': ['.jpg', '.jpeg'],
  'image/png': ['.png'],
  'image/webp': ['.webp'],
  'video/mp4': ['.mp4', '.m4v'],
  'video/quicktime': ['.mov'],
};

// Env-driven so the allowlist and size ceiling can be tuned per deployment. Only
// types whose content we can actually verify are honoured, whatever the env says.
const ALLOWED_MIME = (process.env.UPLOAD_ALLOWED_MIME_TYPES || 'image/jpeg,image/png,image/webp,video/mp4,video/quicktime')
  .split(',')
  .map((t) => t.trim())
  .filter((t) => EXTENSIONS[t]);

const MAX_SIZE = (Number(process.env.MAX_UPLOAD_SIZE_MB) || 20) * 1024 * 1024;

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, path.join(__dirname, '..', 'uploads')),
  // Never trust the client-supplied filename — generate a random one and keep only
  // an extension that is on the allowlist (also blocks path-traversal filenames).
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    const safeExt = (EXTENSIONS[file.mimetype] || []).includes(ext) ? ext : '';
    cb(null, `${crypto.randomBytes(16).toString('hex')}${safeExt}`);
  },
});

// First gate: the claimed type and extension must be allowed and agree with each other.
const fileFilter = (req, file, cb) => {
  const ext = path.extname(file.originalname).toLowerCase();
  if (!ALLOWED_MIME.includes(file.mimetype) || !EXTENSIONS[file.mimetype].includes(ext)) {
    return cb(new ApiError(400, 'Unsupported file type', null, 'UPLOAD_NOT_ALLOWED'), false);
  }
  cb(null, true);
};

const multerUpload = multer({ storage, fileFilter, limits: { fileSize: MAX_SIZE, files: 1 } });

const discard = (file) => { if (file && file.path) fs.unlink(file.path, () => {}); };

/**
 * Drop-in replacement for multer's `.single(field)`: same req.file afterwards, plus
 *  - friendly errors (too large / bad type / malformed upload),
 *  - a second gate that opens the saved file and checks its REAL type from its first
 *    bytes, so a script or executable renamed to photo.jpg is rejected and deleted.
 */
const single = (field) => (req, res, next) => {
  multerUpload.single(field)(req, res, (err) => {
    if (err) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        return next(new ApiError(400, `File must be ${MAX_SIZE / 1024 / 1024} MB or smaller`, null, 'UPLOAD_TOO_LARGE'));
      }
      if (err instanceof multer.MulterError) return next(new ApiError(400, 'Invalid file upload', null, 'UPLOAD_INVALID'));
      return next(err);
    }
    if (req.file) {
      const real = detectMime(req.file.path);
      if (!real || real !== req.file.mimetype) {
        discard(req.file);
        return next(new ApiError(400, 'The file content does not match its file type', null, 'UPLOAD_NOT_ALLOWED'));
      }
    }
    return next();
  });
};

module.exports = { single };
