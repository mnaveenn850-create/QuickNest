const router = require('express').Router();
const complaintController = require('../controllers/complaintController');
const evidenceController = require('../controllers/evidenceController');
const { authenticate, authorize } = require('../middleware/auth');
const validate = require('../middleware/validate');
const upload = require('../middleware/upload');
const { complaintCreateLimiter, uploadLimiter } = require('../middleware/rateLimiter');
const { complaintListRules } = require('../validators/queryValidators');
const {
  createComplaintRules, statusRules, priorityRules, assignRules, remarkRules,
  rejectRules, reopenRules, rateRules,
} = require('../validators/complaintValidators');

router.use(authenticate);

router.post('/', authorize('resident'), complaintCreateLimiter, createComplaintRules, validate, complaintController.createComplaint);
router.get('/', complaintListRules, validate, complaintController.listComplaints);
router.get('/categories', complaintController.listCategories);
router.get('/:id', complaintController.getComplaint);
router.get('/:id/history', complaintController.getHistory);
router.get('/:id/work-log', complaintController.getWorkLog);
router.patch('/:id/status', authorize('admin', 'maintenance_staff'), statusRules, validate, complaintController.updateStatus);
router.patch('/:id/priority', authorize('admin'), priorityRules, validate, complaintController.updatePriority);
router.patch('/:id/assign', authorize('admin'), assignRules, validate, complaintController.assignStaff);
router.patch('/:id/reject', authorize('admin'), rejectRules, validate, complaintController.rejectComplaint);
router.patch('/:id/confirm', authorize('resident'), complaintController.confirmResolution);
router.patch('/:id/reopen', authorize('resident'), reopenRules, validate, complaintController.reopenComplaint);
router.post('/:id/rate', authorize('resident'), rateRules, validate, complaintController.rateComplaint);
router.post('/:id/remarks', remarkRules, validate, complaintController.addRemark);
router.post('/:id/evidence', uploadLimiter, upload.single('file'), evidenceController.uploadEvidence);
router.get('/:id/evidence', evidenceController.listEvidence);
router.delete('/evidence/:evidenceId', evidenceController.deleteEvidence);

module.exports = router;
