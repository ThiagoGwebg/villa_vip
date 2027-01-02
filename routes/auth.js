const express = require('express');
const router = express.Router();
const authMiddleware = require('../middlewares/authMiddleware');
const { loginLimiter, refreshLimiter } = require('../middlewares/rateLimits');
const { register, login, refresh, updateProfile } = require('../controllers/authController');

router.post('/register', loginLimiter, register);
router.post('/login', loginLimiter, login);
router.post('/refresh', refreshLimiter, refresh);
router.put('/profile', loginLimiter, authMiddleware, updateProfile);

module.exports = router;
