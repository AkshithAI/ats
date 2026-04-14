const router = require('express').Router();
const ctrl = require('../controllers/companyController');
const { asyncHandler } = require('../middleware/errorHandler');
const { authenticate, authorize } = require('../middleware/auth');

// All company routes require authentication
router.post('/', authenticate, authorize('admin'), asyncHandler(ctrl.createCompany));
router.get('/:id', authenticate, asyncHandler(ctrl.getCompany));
router.get('/:id/jobs', authenticate, asyncHandler(ctrl.getCompanyJobs));

module.exports = router;
