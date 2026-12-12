import { catchAsync } from '../utils/catchAsync.js';
import pool from '../config/database.js';
import { userService } from '../services/userService.js';
import { subjectService } from '../services/subjectService.js';
import topicService from '../services/topicService.js';
import resourceService from '../services/resourceService.js';
import { quizService } from '../services/quizService.js';
import analyticsService from '../services/analyticsService.js';
import { ApiResponse } from '../utils/ApiResponse.js';
import { sqlInt } from '../utils/sqlInt.js';

// Student management
export const getStudents = catchAsync(async (req, res) => {
  const { page = 1, limit = 10 } = req.query;
  const data = await userService.getAllStudents(parseInt(page) || 1, Math.min(500, parseInt(limit) || 10));
  ApiResponse.success(res, data, 'Students fetched successfully');
});

export const getStudentById = catchAsync(async (req, res) => {
  const data = await userService.getStudentById(req.params.id);
  ApiResponse.success(res, data, 'Student fetched successfully');
});

export const createStudent = catchAsync(async (req, res) => {
  const { authService } = await import('../services/authService.js');
  const data = await authService.register(req.body);
  ApiResponse.created(res, data.user, 'Student created successfully');
});

export const deleteStudent = catchAsync(async (req, res) => {
  await userService.deleteStudent(req.params.id);
  ApiResponse.success(res, null, 'Student deleted successfully');
});

// Subject management
export const createSubject = catchAsync(async (req, res) => {
  const data = await subjectService.create(req.body);
  ApiResponse.success(res, data, 'Subject created successfully', 201);
});

export const updateSubject = catchAsync(async (req, res) => {
  const data = await subjectService.update(req.params.id, req.body);
  ApiResponse.success(res, data, 'Subject updated successfully');
});

export const deleteSubject = catchAsync(async (req, res) => {
  await subjectService.delete(req.params.id);
  ApiResponse.success(res, null, 'Subject deleted successfully');
});

// Topic management
export const getTopics = catchAsync(async (req, res) => {
  const [rows] = await pool.execute(`
    SELECT t.*, s.name as subject_name
    FROM topics t
    JOIN subjects s ON t.subject_id = s.id
    ORDER BY t.created_at DESC
  `);
  ApiResponse.success(res, rows, 'Topics fetched successfully');
});

export const createTopic = catchAsync(async (req, res) => {
  const data = await topicService.create(req.body);
  ApiResponse.success(res, data, 'Topic created successfully', 201);
});

export const updateTopic = catchAsync(async (req, res) => {
  const data = await topicService.update(req.params.id, req.body);
  ApiResponse.success(res, data, 'Topic updated successfully');
});

export const deleteTopic = catchAsync(async (req, res) => {
  await topicService.delete(req.params.id);
  ApiResponse.success(res, null, 'Topic deleted successfully');
});

// Resource management
export const getResources = catchAsync(async (req, res) => {
  const { page = 1, limit = 10 } = req.query;
  const lim = sqlInt(limit, { min: 1, max: 500, fallback: 10 });
  const offset = (sqlInt(page, { min: 1, fallback: 1 }) - 1) * lim;
  const [rows] = await pool.execute(`
    SELECT r.*, t.name as topic_name, s.name as subject_name
    FROM learning_resources r
    JOIN topics t ON r.topic_id = t.id
    JOIN subjects s ON t.subject_id = s.id
    ORDER BY r.created_at DESC
    LIMIT ${lim} OFFSET ${offset}
  `);
  ApiResponse.success(res, rows, 'Resources fetched successfully');
});

export const createResource = catchAsync(async (req, res) => {
  const data = await resourceService.create(req.body);
  ApiResponse.success(res, data, 'Resource created successfully', 201);
});

export const updateResource = catchAsync(async (req, res) => {
  const data = await resourceService.update(req.params.id, req.body);
  ApiResponse.success(res, data, 'Resource updated successfully');
});

export const deleteResource = catchAsync(async (req, res) => {
  await resourceService.delete(req.params.id);
  ApiResponse.success(res, null, 'Resource deleted successfully');
});

// Quiz management
export const getQuizzes = catchAsync(async (req, res) => {
  const [rows] = await pool.execute(`
    SELECT q.*, t.name as topic_name
    FROM quizzes q
    JOIN topics t ON q.topic_id = t.id
  `);
  ApiResponse.success(res, rows, 'Quizzes fetched successfully');
});

export const createQuiz = catchAsync(async (req, res) => {
  const data = await quizService.create(req.body);
  ApiResponse.success(res, data, 'Quiz created successfully', 201);
});

export const updateQuiz = catchAsync(async (req, res) => {
  const data = await quizService.update(req.params.id, req.body);
  ApiResponse.success(res, data, 'Quiz updated successfully');
});

export const deleteQuiz = catchAsync(async (req, res) => {
  await quizService.delete(req.params.id);
  ApiResponse.success(res, null, 'Quiz deleted successfully');
});

// Question management
export const getQuestions = catchAsync(async (req, res) => {
  if (req.query.quizId) {
    const data = await quizService.getQuestions(req.query.quizId);
    return ApiResponse.success(res, data, 'Questions fetched successfully');
  }
  const [rows] = await pool.execute(`
    SELECT q.*, qz.title as quiz_title
    FROM questions q
    JOIN quizzes qz ON q.quiz_id = qz.id
    ORDER BY q.created_at DESC
  `);
  ApiResponse.success(res, rows, 'All questions fetched successfully');
});

export const createQuestion = catchAsync(async (req, res) => {
  const data = await quizService.createQuestion(req.body);
  ApiResponse.success(res, data, 'Question created successfully', 201);
});

export const updateQuestion = catchAsync(async (req, res) => {
  const data = await quizService.updateQuestion(req.params.id, req.body);
  ApiResponse.success(res, data, 'Question updated successfully');
});

export const deleteQuestion = catchAsync(async (req, res) => {
  await quizService.deleteQuestion(req.params.id);
  ApiResponse.success(res, null, 'Question deleted successfully');
});

// Analytics
export const getAnalyticsOverview = catchAsync(async (req, res) => {
  const data = await analyticsService.getOverview();
  ApiResponse.success(res, data, 'Analytics overview fetched successfully');
});

export const getPerformanceAnalytics = catchAsync(async (req, res) => {
  const data = await analyticsService.getPerformanceAnalytics();
  ApiResponse.success(res, data, 'Performance analytics fetched successfully');
});

export const getTrends = catchAsync(async (req, res) => {
  const data = await analyticsService.getTrends();
  ApiResponse.success(res, data, 'Trends fetched successfully');
});

