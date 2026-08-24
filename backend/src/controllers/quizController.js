import { catchAsync } from '../utils/catchAsync.js';
import { quizService } from '../services/quizService.js';
import { ApiResponse } from '../utils/ApiResponse.js';

export const getByTopic = catchAsync(async (req, res) => {
  const { topicId } = req.query;
  const userId = req.user?.id;
  const data = await quizService.getByTopic(topicId, userId);
  ApiResponse.success(res, data, 'Quizzes fetched successfully');
});

export const getHistory = catchAsync(async (req, res) => {
  const userId = req.user.id;
  const { page, limit } = req.query;
  const data = await quizService.getHistory(userId, page, limit);
  ApiResponse.success(res, data, 'History fetched successfully');
});

export const getById = catchAsync(async (req, res) => {
  const { id } = req.params;
  const data = await quizService.getById(id);
  ApiResponse.success(res, data, 'Quiz fetched successfully');
});

export const startQuiz = catchAsync(async (req, res) => {
  const userId = req.user.id;
  const { id } = req.params;
  const data = await quizService.startQuiz(userId, id);
  ApiResponse.success(res, data, 'Quiz started successfully', 201);
});

export const submitQuiz = catchAsync(async (req, res) => {
  const userId = req.user.id;
  const { id } = req.params;
  const { attemptId, answers } = req.body;
  const data = await quizService.submitQuiz(userId, id, attemptId, answers);
  ApiResponse.success(res, data, 'Quiz submitted successfully');
});

export const getAttemptResult = catchAsync(async (req, res) => {
  const userId = req.user.id;
  const { attemptId } = req.params;
  const data = await quizService.getAttemptResult(attemptId, userId);
  ApiResponse.success(res, data, 'Attempt result fetched successfully');
});

