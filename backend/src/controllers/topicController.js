import { catchAsync } from '../utils/catchAsync.js';
import topicService from '../services/topicService.js';
import { ApiResponse } from '../utils/ApiResponse.js';
import { ApiError } from '../utils/ApiError.js';

export const getBySubject = catchAsync(async (req, res) => {
  const { subjectId } = req.query;
  if (!subjectId) {
    throw new ApiError(400, 'subjectId query parameter is required');
  }
  const userId = req.user?.id;
  const data = await topicService.getBySubject(subjectId, userId);
  ApiResponse.success(res, data, 'Topics fetched successfully');
});

export const getById = catchAsync(async (req, res) => {
  const userId = req.user?.id;
  const data = await topicService.getById(req.params.id, userId);
  ApiResponse.success(res, data, 'Topic fetched successfully');
});

export const create = catchAsync(async (req, res) => {
  const data = await topicService.create(req.body);
  ApiResponse.success(res, data, 'Topic created successfully', 201);
});

export const update = catchAsync(async (req, res) => {
  const data = await topicService.update(req.params.id, req.body);
  ApiResponse.success(res, data, 'Topic updated successfully');
});

export const remove = catchAsync(async (req, res) => {
  await topicService.delete(req.params.id);
  ApiResponse.success(res, null, 'Topic deleted successfully');
});


export const getLesson = catchAsync(async (req, res) => {
  const data = await topicService.getLesson(req.params.id, req.user.id);
  ApiResponse.success(res, data, 'Lesson fetched successfully');
});
