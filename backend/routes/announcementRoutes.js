const router = require('express').Router();
const announcementController = require('../controllers/announcementController');
const { authenticate } = require('../middleware/auth');

// Every signed-in role reads the announcements addressed to it.
router.use(authenticate);

router.get('/', announcementController.listForUser);
router.get('/unread-count', announcementController.unreadCount);
router.post('/read-all', announcementController.markAllRead);
router.post('/:id/read', announcementController.markRead);

module.exports = router;
