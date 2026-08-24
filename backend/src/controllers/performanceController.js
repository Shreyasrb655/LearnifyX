import { catchAsync } from '../utils/catchAsync.js';
import { performanceService } from '../services/performanceService.js';
import { ApiResponse } from '../utils/ApiResponse.js';

export const getOverview = catchAsync(async (req, res) => {
  const data = await performanceService.getOverview(req.user.id);
  ApiResponse.success(res, data, 'Performance overview fetched successfully');
});

export const getTopicPerformance = catchAsync(async (req, res) => {
  const data = await performanceService.getTopicPerformance(req.user.id);
  ApiResponse.success(res, data, 'Topic performance fetched successfully');
});

export const getTrends = catchAsync(async (req, res) => {
  const limit = parseInt(req.query.limit, 10) || 10;
  const data = await performanceService.getTrends(req.user.id, limit);
  ApiResponse.success(res, data, 'Performance trends fetched successfully');
});

