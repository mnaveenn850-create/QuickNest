const router = require('express').Router();
const apartmentController = require('../controllers/apartmentController');
const { authenticate, authorize } = require('../middleware/auth');
const validate = require('../middleware/validate');
const { createApartmentRules, updateApartmentRules } = require('../validators/apartmentValidators');

router.get('/', authenticate, apartmentController.listApartments);
router.post('/', authenticate, authorize('admin'), createApartmentRules, validate, apartmentController.createApartment);
router.put('/:id', authenticate, authorize('admin'), updateApartmentRules, validate, apartmentController.updateApartment);

module.exports = router;
