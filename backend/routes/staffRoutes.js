const router = require('express').Router();
const staffController = require('../controllers/staffController');
const complaintController = require('../controllers/complaintController');
const authController = require('../controllers/authController');
const { authenticate, authorize } = require('../middleware/auth');
const { resolveRules } = require('../validators/complaintValidators');
const validate = require('../middleware/validate');
const { complaintListRules } = require('../validators/queryValidators');

router.use(authenticate, authorize('maintenance_staff'));

router.get('/dashboard', staffController.dashboard);
router.get('/complaints', complaintListRules, validate, complaintController.listComplaints);
router.get('/complaints/:id', complaintController.getComplaint);
router.patch('/complaints/:id/accept', staffController.acceptComplaint);
router.post('/complaints/:id/start-work', staffController.startWork);
router.post('/complaints/:id/pause-work', staffController.pauseWork);
router.post('/complaints/:id/resume-work', staffController.resumeWork);
router.patch('/complaints/:id/resolve', resolveRules, validate, staffController.resolveComplaint);
router.get('/profile', authController.getProfile);

module.exports = router;
