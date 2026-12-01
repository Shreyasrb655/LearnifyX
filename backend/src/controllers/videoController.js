import { catchAsync } from '../utils/catchAsync.js';
import { ApiResponse } from '../utils/ApiResponse.js';
import { ApiError } from '../utils/ApiError.js';
import {
  videosForStudent, recordFeedback, adminVideoTopics, adminVideosForTopic, adminAddVideo, adminStudentVideos,
  adminUpdateVideo, checkQuestions, submitCheck,
} from '../services/videoService.js';

const positiveInt = (v, name) => {
  const n = Number(v);
  if (!Number.isInteger(n) || n < 1) throw ApiError.badRequest(`Invalid ${name}`);
  return n;
};

/** GET /api/students/me/videos?topicId=&limit= -> { approach, videos[<=3] with whyLine } */
export const getMyVideos = catchAsync(async (req, res) => {
  const limit = req.query.limit ? positiveInt(req.query.limit, 'limit') : undefined;
  const data = await videosForStudent(req.user.id, positiveInt(req.query.topicId, 'topicId'), { limit });
  ApiResponse.success(res, data, 'Videos fetched', 200);
});

/** POST /api/students/me/videos/:id/feedback { helpful } | { opened, context } | { watched, seconds, context } */
export const postVideoFeedback = catchAsync(async (req, res) => {
  const data = await recordFeedback(req.user.id, positiveInt(req.params.id, 'video id'), req.body || {});
  ApiResponse.success(res, data, 'Feedback saved', 200);
});

/** GET /api/admin/videos (topics with videos) or /api/admin/videos?topicId= (that topic's videos) */
export const adminListVideos = catchAsync(async (req, res) => {
  const data = req.query.topicId
    ? await adminVideosForTopic(positiveInt(req.query.topicId, 'topicId'))
    : await adminVideoTopics();
  ApiResponse.success(res, data, 'Videos fetched', 200);
});

/** PATCH /api/admin/videos/:id { approved?, level?, pace? } */
export const adminPatchVideo = catchAsync(async (req, res) => {
  const data = await adminUpdateVideo(positiveInt(req.params.id, 'video id'), req.body || {});
  ApiResponse.success(res, data, 'Video updated', 200);
});

/** GET /api/students/me/videos/:id/check -> 2 questions; POST with { answers } -> result (ungraded) */
export const getVideoCheck = catchAsync(async (req, res) => {
  ApiResponse.success(res, await checkQuestions(req.user.id, positiveInt(req.params.id, 'video id')), 'Check fetched', 200);
});
export const postVideoCheck = catchAsync(async (req, res) => {
  ApiResponse.success(res, await submitCheck(req.user.id, positiveInt(req.params.id, 'video id'), req.body || {}), 'Check saved', 200);
});

/** POST /api/admin/videos { topicId, url, kind, level, minutes?, misconceptionId? } (oEmbed-verified) */
export const adminPostVideo = catchAsync(async (req, res) => {
  const data = await adminAddVideo(positiveInt(req.body?.topicId, 'topicId'), req.body || {});
  ApiResponse.success(res, data, 'Video added', 201);
});

/** GET /api/admin/students/:id/videos -> videos the student watched or rated */
export const adminGetStudentVideos = catchAsync(async (req, res) => {
  const data = await adminStudentVideos(positiveInt(req.params.id, 'student id'));
  ApiResponse.success(res, data, 'Videos fetched', 200);
});
