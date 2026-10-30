import { catchAsync } from '../utils/catchAsync.js';
import { authService } from '../services/authService.js';
import { ApiResponse } from '../utils/ApiResponse.js';

export const register = catchAsync(async (req, res) => {
  // requireAdminCode has already verified the access code for role=ADMIN.
  const data = req.body.role === 'ADMIN'
    ? await authService.registerAdmin(req.body)
    : await authService.register(req.body);
  ApiResponse.created(res, data, 'Registration successful');
});

export const login = catchAsync(async (req, res) => {
  const data = await authService.login(req.body);
  ApiResponse.success(res, data, 'Login successful');
});

export const getMe = catchAsync(async (req, res) => {
  const data = await authService.getMe(req.user.id);
  ApiResponse.success(res, data, 'User profile fetched successfully');
});

export const forgotPassword = catchAsync(async (req, res) => {
  const data = await authService.forgotPassword(req.body.email);
  ApiResponse.success(res, data, 'Password reset email sent');
});

export const verifyResetToken = catchAsync(async (req, res) => {
  const data = await authService.verifyResetToken(req.body.token);
  ApiResponse.success(res, data, 'Reset link is valid');
});

export const resetPassword = catchAsync(async (req, res) => {
  const { token, newPassword } = req.body;
  const data = await authService.resetPassword(token, newPassword);
  ApiResponse.success(res, data, 'Password reset successfully');
});

