const router = require('express').Router();
const ctrl = require('../controllers/authController');
const { asyncHandler } = require('../middleware/errorHandler');
const { authenticate } = require('../middleware/auth');

// Public routes (no auth required)
router.post('/register', asyncHandler(ctrl.register));
router.post('/login', asyncHandler(ctrl.login));

// Protected route (auth required)
router.get('/me', authenticate, asyncHandler(ctrl.getProfile));

module.exports = router;
