const router = require('express').Router();
const notificationController = require('../controllers/notificationController');
const { authenticate } = require('../middleware/auth');
const validate = require('../middleware/validate');
const { notificationWriteLimiter } = require('../middleware/rateLimiter');
const { paginationRules } = require('../validators/queryValidators');

router.use(authenticate);

router.get('/', paginationRules, validate, notificationController.listNotifications);
router.get('/unread', notificationController.listUnread);
router.get('/preferences', notificationController.getPreferences);
router.put('/preferences', notificationWriteLimiter, notificationController.updatePreferences);
router.patch('/:id/read', notificationWriteLimiter, notificationController.markRead);
router.patch('/read-all', notificationWriteLimiter, notificationController.markAllRead);
router.delete('/:id', notificationWriteLimiter, notificationController.deleteNotification);

module.exports = router;
