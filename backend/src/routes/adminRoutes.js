import { Router } from 'express';
import { numericIds } from '../utils/idParams.js';
import { authenticate } from '../middleware/authenticate.js';
import { authorize } from '../middleware/authorize.js';
import { validate } from '../middleware/validate.js';
import { adminListVideos, adminPatchVideo, adminPostVideo, adminGetStudentVideos } from '../controllers/videoController.js';

import {
  getStudents, getStudentById, createStudent, deleteStudent,
  createSubject, updateSubject, deleteSubject,
  getTopics, createTopic, updateTopic, deleteTopic,
  getResources, createResource, updateResource, deleteResource,
  getQuizzes, createQuiz, updateQuiz, deleteQuiz,
  getQuestions, createQuestion, updateQuestion, deleteQuestion,
  getAnalyticsOverview, getPerformanceAnalytics, getTrends
} from '../controllers/adminController.js';

import {
  createSubjectValidator, updateSubjectValidator
} from '../validators/subjectValidators.js';
import {
  createTopicValidator, updateTopicValidator
} from '../validators/topicValidators.js';
import {
  createResourceValidator, updateResourceValidator
} from '../validators/resourceValidators.js';
import {
  createQuizValidator, updateQuizValidator
} from '../validators/quizValidators.js';
import {
  createQuestionValidator, updateQuestionValidator
} from '../validators/questionValidators.js';

import { registerValidator } from '../validators/authValidators.js';

import { catchAsync } from '../utils/catchAsync.js';
import { ApiResponse } from '../utils/ApiResponse.js';
import { deviceLockSettings, resetDevice, setDeviceLock } from '../services/deviceLockService.js';

const router = numericIds(Router());

router.use(authenticate, authorize('ADMIN'));

// Phase 12: video catalogue (list, approve / remove)
router.get('/videos', adminListVideos);
router.patch('/videos/:id', adminPatchVideo);
router.post('/videos', adminPostVideo);
router.get('/students/:id/videos', adminGetStudentVideos);

// logic-fixes 3.2: device lock (setting, recent refusals, per-student reset; resets are logged).
router.get('/device-lock', catchAsync(async (req, res) => ApiResponse.success(res, await deviceLockSettings(), 'Device lock settings')));
router.put('/device-lock', catchAsync(async (req, res) => ApiResponse.success(res, await setDeviceLock(req.user, req.body?.enabled), 'Device lock updated')));
router.post('/students/:id/reset-device', catchAsync(async (req, res) => ApiResponse.success(res, await resetDevice(req.user, req.params.id), 'Device reset')));

// Students
router.get('/students', getStudents);
router.get('/students/:id', getStudentById);
router.post('/students', registerValidator, validate, createStudent);
router.delete('/students/:id', deleteStudent);

// Subjects
router.post('/subjects', createSubjectValidator, validate, createSubject);
router.put('/subjects/:id', updateSubjectValidator, validate, updateSubject);
router.delete('/subjects/:id', deleteSubject);

// Topics
router.get('/topics', getTopics);
router.post('/topics', createTopicValidator, validate, createTopic);
router.put('/topics/:id', updateTopicValidator, validate, updateTopic);
router.delete('/topics/:id', deleteTopic);

// Resources
router.get('/resources', getResources);
router.post('/resources', createResourceValidator, validate, createResource);
router.put('/resources/:id', updateResourceValidator, validate, updateResource);
router.delete('/resources/:id', deleteResource);

// Quizzes
router.get('/quizzes', getQuizzes);
router.post('/quizzes', createQuizValidator, validate, createQuiz);
router.put('/quizzes/:id', updateQuizValidator, validate, updateQuiz);
router.delete('/quizzes/:id', deleteQuiz);

// Questions
router.get('/questions', getQuestions);
router.post('/questions', createQuestionValidator, validate, createQuestion);
router.put('/questions/:id', updateQuestionValidator, validate, updateQuestion);
router.delete('/questions/:id', deleteQuestion);

// Analytics
router.get('/analytics/overview', getAnalyticsOverview);
router.get('/analytics/performance', getPerformanceAnalytics);
router.get('/analytics/trends', getTrends);

export default router;
