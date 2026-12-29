import { catchAsync } from '../utils/catchAsync.js';
import { ApiResponse } from '../utils/ApiResponse.js';
import { ApiError } from '../utils/ApiError.js';
import * as personalise from '../services/personalise/personaliseService.js';

// Phase 11: learner profile + approach selection for the scene lesson.

const topicId = (req) => {
  const id = Number(req.params.topicId);
  if (!Number.isInteger(id) || id <= 0) throw new ApiError(400, 'topicId must be a positive integer');
  return id;
};

// POST /api/personalise/topics/:topicId/start  { revision?: boolean }
export const start = catchAsync(async (req, res) => {
  const data = await personalise.startLesson(req.user.id, topicId(req), { revision: Boolean(req.body?.revision) });
  ApiResponse.success(res, data, 'Lesson personalised');
});

// PUT /api/personalise/topics/:topicId/approach  { approach }
export const switchApproach = catchAsync(async (req, res) => {
  const data = await personalise.switchApproach(req.user.id, topicId(req), req.body?.approach);
  ApiResponse.success(res, data, 'Approach switched');
});

// POST /api/personalise/topics/:topicId/missions  { approach, chapter_id, mission_id, outcome, duration_ms, wrong_moves, hints, event_id? }
export const mission = catchAsync(async (req, res) => {
  const data = await personalise.recordMission(req.user.id, topicId(req), req.body ?? {});
  ApiResponse.success(res, data, 'Mission recorded');
});

// POST /api/personalise/topics/:topicId/misconceptions  { misconception_id, mission_id?, approach?, event?: 'fired'|'remediated' }
export const misconception = catchAsync(async (req, res) => {
  const data = await personalise.recordMisconception(req.user.id, topicId(req), req.body ?? {});
  ApiResponse.success(res, data, 'Misconception recorded');
});

// GET /api/personalise/topics/:topicId/profile
export const profile = catchAsync(async (req, res) => {
  ApiResponse.success(res, await personalise.getProfile(req.user.id, topicId(req)), 'Learner profile');
});

// GET /api/personalise/topics/:topicId/next
export const next = catchAsync(async (req, res) => {
  ApiResponse.success(res, await personalise.nextStep(req.user.id, topicId(req)), 'Next step');
});

// GET /api/personalise/admin/students/:studentId  (ADMIN)
export const adminStudent = catchAsync(async (req, res) => {
  const id = Number(req.params.studentId);
  if (!Number.isInteger(id) || id <= 0) throw new ApiError(400, 'studentId must be a positive integer');
  ApiResponse.success(res, await personalise.studentOverview(id), 'Student personalisation');
});
