import { catchAsync } from '../utils/catchAsync.js';
import { ApiResponse } from '../utils/ApiResponse.js';
import sessionService from '../services/sessionService.js';
import { ApiError } from '../utils/ApiError.js';

export const startSession = catchAsync(async (req, res) => {
  const { topic_id } = req.body;
  if (!topic_id) {
    throw new ApiError(400, 'topic_id is required');
  }
  const sessionId = await sessionService.startSession(req.user.id, topic_id);
  ApiResponse.success(res, { session_id: sessionId }, 'Session started', 201);
});

export const endSession = catchAsync(async (req, res) => {
  const { id } = req.params;
  await sessionService.endSession(id, req.user.id);
  ApiResponse.success(res, null, 'Session ended successfully');
});

