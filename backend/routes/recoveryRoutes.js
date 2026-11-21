const router = require('express').Router();
const controller = require('../controllers/recoveryController');
const { authenticate, authorize } = require('../middleware/auth');
const validate = require('../middleware/validate');
const { singlePhoto, removeUploaded } = require('../middleware/recoveryUpload');
const v = require('../validators/recoveryValidators');
const { recoveryCreateLimiter, uploadLimiter } = require('../middleware/rateLimiter');
const { paginationRules } = require('../validators/queryValidators');

// validate(), but also deletes any file multer already saved when the
// request is rejected, so failed submissions don't leave orphan uploads.
const validateAndCleanup = (req, res, next) => validate(req, res, (err) => {
  if (err) removeUploaded(req);
  next(err);
});

router.use(authenticate);

// --- Shared (any signed-in user) ---
router.get('/courier-charge', controller.getCourierCharge);

// --- Admin (declared before /:id so these static paths win) ---
router.get('/admin/list', authorize('admin'), paginationRules, v.adminListRules, validate, controller.adminList);
router.get('/admin/stats', authorize('admin'), controller.adminStats);
router.get('/admin/settings', authorize('admin'), controller.getSettings);
router.put('/admin/settings', authorize('admin'), v.settingsRules, validate, controller.updateSettings);

// --- Resident ---
router.post('/', authorize('resident'), recoveryCreateLimiter, singlePhoto('item_photo'), v.createRecoveryRules, validateAndCleanup, controller.createRequest);
router.get('/mine', authorize('resident'), paginationRules, validate, controller.listMine);

router.get('/:id', v.idParam, validate, authorize('resident', 'admin'), controller.getRequest);

router.post('/:id/delivery-method', authorize('resident'), v.idParam, v.deliveryMethodRules, validate, controller.chooseDeliveryMethod);
router.put('/:id/courier-details', authorize('resident'), v.idParam, v.courierDetailsRules, validate, controller.submitCourierDetails);
router.post('/:id/payment/initiate', authorize('resident'), v.idParam, validate, controller.initiatePayment);
router.post('/:id/payment/mock-result', authorize('resident'), v.idParam, v.mockPaymentRules, validate, controller.mockPaymentResult);
router.post('/:id/confirm-received', authorize('resident'), v.idParam, validate, controller.confirmReceived);

// --- Admin actions on a request ---
router.patch('/:id/start-verification', authorize('admin'), v.idParam, v.optionalRemarksRules, validate, controller.startVerification);
router.patch('/:id/verify', authorize('admin'), singlePhoto('found_photo'), v.idParam, v.verifyRules, validateAndCleanup, controller.verify);
router.post('/:id/found-photo', authorize('admin'), uploadLimiter, singlePhoto('found_photo'), v.idParam, validateAndCleanup, controller.uploadFoundPhoto);
router.patch('/:id/remarks', authorize('admin'), v.idParam, v.remarksRules, validate, controller.addRemarks);
router.patch('/:id/payment/confirm', authorize('admin'), v.idParam, v.paymentConfirmRules, validate, controller.confirmPayment);
router.patch('/:id/courier', authorize('admin'), v.idParam, v.courierRules, validate, controller.updateCourier);
router.patch('/:id/mark-collected', authorize('admin'), v.idParam, v.optionalRemarksRules, validate, controller.markCollected);
router.patch('/:id/close', authorize('admin'), v.idParam, v.optionalRemarksRules, validate, controller.closeRequest);

module.exports = router;
