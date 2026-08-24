import { catchAsync } from '../utils/catchAsync.js';
import { ApiResponse } from '../utils/ApiResponse.js';
import { progressService } from '../services/progressService.js';

export const getOverallProgress = catchAsync(async (req, res) => {
  const data = await progressService.getOverallProgress(req.user.id);
  ApiResponse.success(res, data, 'Overall progress fetched successfully');
});

export const getTopicProgress = catchAsync(async (req, res) => {
  const data = await progressService.getTopicProgress(req.user.id);
  ApiResponse.success(res, data, 'Topic progress fetched successfully');
});

