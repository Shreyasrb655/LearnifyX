import { catchAsync } from '../utils/catchAsync.js';
import { ApiResponse } from '../utils/ApiResponse.js';
import { ApiError } from '../utils/ApiError.js';
import { videosForStudent, recordFeedback, adminVideoTopics, adminVideosForTopic, adminSetApproved } from '../services/videoService.js';

const positiveInt = (v, name) => {
  const n = Number(v);
  if (!Number.isInteger(n) || n < 1) throw ApiError.badRequest(`Invalid ${name}`);
  return n;
};

/** GET /api/students/me/videos?topicId= -> { learnerType, reason, videos[3] with whyLine } */
export const getMyVideos = catchAsync(async (req, res) => {
  const data = await videosForStudent(req.user.id, positiveInt(req.query.topicId, 'topicId'));
  ApiResponse.success(res, data, 'Videos fetched', 200);
});

/** POST /api/students/me/videos/:id/feedback { helpful: true|false } | { watched: true } */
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

/** PATCH /api/admin/videos/:id { approved: true|false } */
export const adminPatchVideo = catchAsync(async (req, res) => {
  if (typeof req.body?.approved !== 'boolean') throw ApiError.badRequest('Send { approved: true|false }');
  const data = await adminSetApproved(positiveInt(req.params.id, 'video id'), req.body.approved);
  ApiResponse.success(res, data, data.approved ? 'Video approved' : 'Video removed', 200);
});
