import { catchAsync } from '../utils/catchAsync.js';
import resourceService from '../services/resourceService.js';
import { ApiResponse } from '../utils/ApiResponse.js';
import { ApiError } from '../utils/ApiError.js';

export const getByTopic = catchAsync(async (req, res) => {
  const { topicId } = req.query;
  if (!topicId) {
    throw new ApiError(400, 'topicId query parameter is required');
  }
  const userId = req.user?.id;
  const data = await resourceService.getByTopic(topicId, userId);
  ApiResponse.success(res, data, 'Resources fetched successfully');
});

export const getById = catchAsync(async (req, res) => {
  const data = await resourceService.getById(req.params.id);
  ApiResponse.success(res, data, 'Resource fetched successfully');
});

export const markComplete = catchAsync(async (req, res) => {
  const userId = req.user?.id;
  await resourceService.markComplete(userId, req.params.id);
  ApiResponse.success(res, null, 'Resource marked as complete');
});

export const create = catchAsync(async (req, res) => {
  const data = await resourceService.create(req.body);
  ApiResponse.success(res, data, 'Resource created successfully', 201);
});

export const update = catchAsync(async (req, res) => {
  const data = await resourceService.update(req.params.id, req.body);
  ApiResponse.success(res, data, 'Resource updated successfully');
});

export const remove = catchAsync(async (req, res) => {
  await resourceService.delete(req.params.id);
  ApiResponse.success(res, null, 'Resource deleted successfully');
});

