const router = require('express').Router();
const ctrl = require('../controllers/applicationController');
const { asyncHandler } = require('../middleware/errorHandler');
const { authenticate, authorize } = require('../middleware/auth');

// My applications — must be before /:id routes to avoid matching "my" as a UUID
router.get('/my', authenticate, authorize('user'), asyncHandler(ctrl.getMyApplications));

// User (candidate) actions
router.get('/lookup', authenticate, authorize('user'), asyncHandler(ctrl.lookupByEmail));
router.get('/:id/status', authenticate, authorize('user'), asyncHandler(ctrl.getStatus));
router.post('/:id/acknowledge', authenticate, authorize('user'), asyncHandler(ctrl.acknowledge));
router.post('/:id/withdraw', authenticate, authorize('user'), asyncHandler(ctrl.withdraw));

// Admin actions
router.post('/:id/reject', authenticate, authorize('admin'), asyncHandler(ctrl.reject));
router.post('/:id/hire', authenticate, authorize('admin'), asyncHandler(ctrl.hire));

// Both roles can view audit log
router.get('/:id/audit-log', authenticate, asyncHandler(ctrl.getApplicationAuditLog));

module.exports = router;
