const router = require('express').Router();
const reportController = require('../controllers/reportController');
const { authenticate, authorize } = require('../middleware/auth');
const validate = require('../middleware/validate');
const { reportRangeRules } = require('../validators/queryValidators');

router.use(authenticate, authorize('admin'));

router.get('/complaints', reportController.getSummaryReport);
router.get('/category', reportController.getCategoryReport);
router.get('/status', reportController.getStatusReport);
router.get('/staff-performance', reportController.getStaffPerformance);
router.get('/trends', reportController.getTrends);
router.get('/resolution-time', reportController.getResolutionTime);
router.get('/overdue', reportController.getOverdue);
router.get('/export', reportRangeRules, validate, reportController.exportCsv);

module.exports = router;
