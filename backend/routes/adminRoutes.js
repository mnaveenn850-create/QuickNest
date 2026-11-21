const router = require('express').Router();
const adminController = require('../controllers/adminController');
const complaintController = require('../controllers/complaintController');
const userController = require('../controllers/userController');
const reportController = require('../controllers/reportController');
const { authenticate, authorize } = require('../middleware/auth');
const { assignRules, priorityRules, rejectRules } = require('../validators/complaintValidators');
const validate = require('../middleware/validate');
const { complaintListRules, userListRules, auditLogRules } = require('../validators/queryValidators');
const announcementController = require('../controllers/announcementController');
const { createAnnouncementRules } = require('../validators/announcementValidators');

router.use(authenticate, authorize('admin'));

router.get('/dashboard', adminController.dashboard);
router.get('/complaints', complaintListRules, validate, complaintController.listComplaints);
router.patch('/complaints/:id/verify', complaintController.verifyComplaint);
router.patch('/complaints/:id/assign', assignRules, validate, complaintController.assignStaff);
router.patch('/complaints/:id/priority', priorityRules, validate, complaintController.updatePriority);
router.patch('/complaints/:id/reject', rejectRules, validate, complaintController.rejectComplaint);
router.get('/users', userListRules, validate, userController.listUsers);
router.get('/staff', userListRules, validate, (req, res, next) => { req.query.role = 'maintenance_staff'; next(); }, userController.listUsers);
router.get('/reports', reportController.getSummaryReport);
router.get('/audit-logs', auditLogRules, validate, adminController.getAuditLogs);
router.get('/announcements', announcementController.listAnnouncements);
router.post('/announcements', createAnnouncementRules, validate, announcementController.createAnnouncement);
router.put('/announcements/:id', createAnnouncementRules, validate, announcementController.updateAnnouncement);

module.exports = router;
