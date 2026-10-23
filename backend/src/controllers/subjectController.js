import { catchAsync } from '../utils/catchAsync.js';
import { subjectService } from '../services/subjectService.js';
import { ApiResponse } from '../utils/ApiResponse.js';

export const getAll = catchAsync(async (req, res) => {
  const userId = req.user?.role === 'STUDENT' ? req.user.id : null;
  const data = await subjectService.getAll(userId);
  ApiResponse.success(res, data, 'Subjects fetched successfully');
});

export const getBySelection = catchAsync(async (req, res) => {
  const { branch, semester, cycle } = req.query;
  const data = await subjectService.getBySelection({ branch, semester, cycle });
  ApiResponse.success(res, data, 'Subjects fetched successfully');
});

export const getMine = catchAsync(async (req, res) => {
  const data = await subjectService.getMine(req.user.id);
  ApiResponse.success(res, data, 'Subjects fetched successfully');
});

export const getTopics = catchAsync(async (req, res) => {
  const data = await subjectService.getWithTopics(req.params.id);
  ApiResponse.success(res, data, 'Topics fetched successfully');
});

export const getById = catchAsync(async (req, res) => {
  const userId = req.user?.role === 'STUDENT' ? req.user.id : null;
  const data = await subjectService.getById(req.params.id, userId);
  ApiResponse.success(res, data, 'Subject fetched successfully');
});

export const create = catchAsync(async (req, res) => {
  const data = await subjectService.create(req.body);
  ApiResponse.created(res, data, 'Subject created successfully');
});

export const update = catchAsync(async (req, res) => {
  const data = await subjectService.update(req.params.id, req.body);
  ApiResponse.success(res, data, 'Subject updated successfully');
});

export const remove = catchAsync(async (req, res) => {
  await subjectService.delete(req.params.id);
  ApiResponse.success(res, null, 'Subject deleted successfully');
});

