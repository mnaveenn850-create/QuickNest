const router = require('express').Router();

router.use('/auth', require('./authRoutes'));
router.use('/users', require('./userRoutes'));
router.use('/apartments', require('./apartmentRoutes'));
router.use('/complaints', require('./complaintRoutes'));
router.use('/staff', require('./staffRoutes'));
router.use('/admin', require('./adminRoutes'));
router.use('/notifications', require('./notificationRoutes'));
router.use('/reports', require('./reportRoutes'));
router.use('/announcements', require('./announcementRoutes'));
router.use('/recovery', require('./recoveryRoutes'));
router.use('/files', require('./fileRoutes'));

module.exports = router;
