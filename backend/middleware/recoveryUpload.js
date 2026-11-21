const multer = require('multer');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const ApiError = require('../utils/ApiError');
const { detectMime } = require('../utils/fileSignature');

// Item photos only: images, capped well below the general evidence limit.
const ALLOWED = {
  'image/jpeg': ['.jpg', '.jpeg'],
  'image/png': ['.png'],
  'image/webp': ['.webp'],
};
const MAX_SIZE = (Number(process.env.RECOVERY_MAX_PHOTO_MB) || 5) * 1024 * 1024;
const UPLOAD_DIR = path.join(__dirname, '..', 'uploads');

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, UPLOAD_DIR),
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    cb(null, `rec-${crypto.randomBytes(16).toString('hex')}${ext}`);
  },
});

const fileFilter = (req, file, cb) => {
  const exts = ALLOWED[file.mimetype];
  const ext = path.extname(file.originalname).toLowerCase();
  if (!exts || !exts.includes(ext)) {
    return cb(new ApiError(400, 'Only JPG, PNG or WEBP images are allowed'), false);
  }
  cb(null, true);
};

const upload = multer({ storage, fileFilter, limits: { fileSize: MAX_SIZE, files: 1 } });

// The MIME type and extension come from the client, so also check the real
// file signature before trusting the upload (shared with the complaint-evidence upload).
const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
function hasImageSignature(filePath) {
  return IMAGE_TYPES.includes(detectMime(filePath));
}

function removeUploaded(req) {
  if (req.file && req.file.path) fs.unlink(req.file.path, () => {});
}

/** Wraps multer.single(): friendly size error + magic-byte verification. */
const singlePhoto = (field) => (req, res, next) => {
  upload.single(field)(req, res, (err) => {
    if (err) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        return next(new ApiError(400, `Photo must be ${MAX_SIZE / 1024 / 1024} MB or smaller`));
      }
      if (err instanceof multer.MulterError) return next(new ApiError(400, 'Invalid file upload'));
      return next(err);
    }
    if (req.file && !hasImageSignature(req.file.path)) {
      removeUploaded(req);
      return next(new ApiError(400, 'The uploaded file is not a valid image'));
    }
    next();
  });
};

module.exports = { singlePhoto, removeUploaded };
