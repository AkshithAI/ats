const router = require('express').Router();
const ctrl = require('../controllers/jobController');
const { asyncHandler } = require('../middleware/errorHandler');
const { authenticate, authorize } = require('../middleware/auth');

// Admin-only: create, update jobs
router.post('/', authenticate, authorize('admin'), asyncHandler(ctrl.createJob));
router.patch('/:id', authenticate, authorize('admin'), asyncHandler(ctrl.updateJob));

// Authenticated: view job details
router.get('/:id', authenticate, asyncHandler(ctrl.getJob));

// Admin-only: view full pipeline board
router.get('/:id/pipeline', authenticate, authorize('admin'), asyncHandler(ctrl.getPipeline));

// Both admin and user can apply to a job (admin uses Quick Apply from pipeline page)
router.post('/:id/apply', authenticate, authorize('admin', 'user'), asyncHandler(ctrl.applyToJob));

// Admin-only: view job audit log
router.get('/:id/audit-log', authenticate, authorize('admin'), asyncHandler(ctrl.getJobAuditLog));

module.exports = router;
