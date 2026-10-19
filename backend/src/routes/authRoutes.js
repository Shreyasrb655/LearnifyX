import { Router } from 'express';
import { register, login, getMe, forgotPassword, verifyResetCode, resetPassword } from '../controllers/authController.js';
import {
  registerValidator,
  loginValidator,
  forgotPasswordValidator,
  verifyResetCodeValidator,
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
router.post('/verify-reset-code', verifyResetCodeValidator, validate, verifyResetCode);
router.post('/reset-password', resetPasswordValidator, validate, resetPassword);

export default router;
