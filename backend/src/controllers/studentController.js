import { catchAsync } from '../utils/catchAsync.js';
import { userService } from '../services/userService.js';
import { ApiResponse } from '../utils/ApiResponse.js';

export const getProfile = catchAsync(async (req, res) => {
  const data = await userService.getProfile(req.user.id);
  ApiResponse.success(res, data, 'Profile fetched successfully', 200);
});

export const updateProfile = catchAsync(async (req, res) => {
  const data = await userService.updateProfile(req.user.id, req.body);
  ApiResponse.success(res, data, 'Profile updated successfully', 200);
});

