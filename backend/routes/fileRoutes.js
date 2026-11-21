const router = require('express').Router();
const fileController = require('../controllers/fileController');
const { authenticate } = require('../middleware/auth');
const { fileLimiter } = require('../middleware/rateLimiter');

// Protected downloads of complaint evidence and item-recovery photos.
router.get('/:name', authenticate, fileLimiter, fileController.serveFile);

module.exports = router;
