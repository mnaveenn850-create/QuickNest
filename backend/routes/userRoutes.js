const router = require('express').Router();
const userController = require('../controllers/userController');
const { authenticate, authorize } = require('../middleware/auth');
const validate = require('../middleware/validate');
const { userListRules } = require('../validators/queryValidators');
const { createUserRules, updateUserRules, statusRules, assignApartmentRules } = require('../validators/userValidators');

router.use(authenticate, authorize('admin'));

router.get('/', userListRules, validate, userController.listUsers);
router.get('/:id', userController.getUser);
router.post('/', createUserRules, validate, userController.createUser);
router.put('/:id', updateUserRules, validate, userController.updateUser);
router.patch('/:id/status', statusRules, validate, userController.updateUserStatus);
router.delete('/:id', userController.deleteUser);
router.get('/:id/complaints', userController.getUserComplaints);
router.put('/:id/apartment', assignApartmentRules, validate, userController.assignApartment);

module.exports = router;
