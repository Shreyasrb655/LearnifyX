import { Router } from 'express';
import { register, login, getMe, forgotPassword, verifyResetToken, resetPassword } from '../controllers/authController.js';
import {
  registerValidator,
  loginValidator,
  forgotPasswordValidator,
  verifyResetTokenValidator,
  resetPasswordValidator,
} from '../validators/authValidators.js';
import { validate } from '../middleware/validate.js';
import { authenticate } from '../middleware/authenticate.js';
import pool from '../config/database.js';
import { catchAsync } from '../utils/catchAsync.js';

const router = Router();

router.get('/subjects', catchAsync(async (req, res) => {
  const [subjects] = await pool.query('SELECT id, name FROM subjects ORDER BY name ASC');
  res.json({ success: true, data: subjects });
}));

router.post('/register', registerValidator, validate, register);
router.post('/login', loginValidator, validate, login);
router.get('/me', authenticate, getMe);
router.post('/forgot-password', forgotPasswordValidator, validate, forgotPassword);
router.post('/verify-reset-token', verifyResetTokenValidator, validate, verifyResetToken);
router.post('/reset-password', resetPasswordValidator, validate, resetPassword);

export default router;
