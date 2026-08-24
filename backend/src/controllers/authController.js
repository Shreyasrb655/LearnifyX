import { catchAsync } from '../utils/catchAsync.js';
import { authService } from '../services/authService.js';
import { ApiResponse } from '../utils/ApiResponse.js';

export const register = catchAsync(async (req, res) => {
  const data = await authService.register(req.body);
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

