import { Router } from 'express';
import { register, login, getMe, forgotPassword, verifyResetToken, resetPassword, listSessions, logout, revokeSession, logoutOthers } from '../controllers/authController.js';
import {
  registerValidator,
  adminRegisterValidator,
  loginValidator,
  forgotPasswordValidator,
  verifyResetTokenValidator,
  resetPasswordValidator,
} from '../validators/authValidators.js';
import { validate } from '../middleware/validate.js';
import { authenticate } from '../middleware/authenticate.js';
import { requireAdminCode } from '../middleware/requireAdminCode.js';
import pool from '../config/database.js';
import { catchAsync } from '../utils/catchAsync.js';
import { loginLimiter, registerLimiter, passwordResetLimiter } from '../middleware/rateLimit.js';

const router = Router();

router.get('/subjects', catchAsync(async (req, res) => {
  const [subjects] = await pool.query('SELECT id, name FROM subjects ORDER BY name ASC');
  res.json({ success: true, data: subjects });
}));

const runRegisterValidator = catchAsync(async (req, res, next) => {
  const rules = req.body?.role === 'ADMIN' ? adminRegisterValidator : registerValidator;
  for (const rule of rules) await rule.run(req);
  next();
});

// The access code is checked first, so a request without it learns nothing from field or duplicate-email errors.
router.post('/register', registerLimiter, requireAdminCode, runRegisterValidator, validate, register);
router.post('/login', loginLimiter, loginValidator, validate, login);
router.get('/me', authenticate, getMe);
// Phase 13 A2: this account's signed-in devices
router.get('/sessions', authenticate, listSessions);
router.post('/logout', authenticate, logout);
router.post('/sessions/logout-others', authenticate, logoutOthers);
router.delete('/sessions/:sid', authenticate, revokeSession);
router.post('/forgot-password', passwordResetLimiter, forgotPasswordValidator, validate, forgotPassword);
router.post('/verify-reset-token', passwordResetLimiter, verifyResetTokenValidator, validate, verifyResetToken);
router.post('/reset-password', passwordResetLimiter, resetPasswordValidator, validate, resetPassword);

export default router;
