import { catchAsync } from '../utils/catchAsync.js';
import { ApiResponse } from '../utils/ApiResponse.js';
import { assessmentService } from '../services/assessmentService.js';

export const startEvaluation = catchAsync(async (req, res) => {
  const data = await assessmentService.startEvaluation(req.user.id);
  const send = data.resumed ? ApiResponse.success : ApiResponse.created;
  send(res, data, data.resumed ? 'Evaluation test resumed' : 'Evaluation test started');
});

export const startTopicTest = catchAsync(async (req, res) => {
  // pool: 'standard' (default, the text test) or 'visual' (the topic's scene questions).
  const data = await assessmentService.startTopicTest(req.user.id, req.params.topicId, req.body?.pool ?? 'standard');
  const send = data.resumed ? ApiResponse.success : ApiResponse.created;
  send(res, data, data.resumed ? 'Topic test resumed' : 'Topic test started');
});

export const getTopicTestPools = catchAsync(async (req, res) => {
  const data = await assessmentService.getTopicTestPools(req.params.topicId);
  ApiResponse.success(res, data, 'Topic test pools fetched successfully');
});

export const submitAttempt = catchAsync(async (req, res) => {
  const data = await assessmentService.submitAttempt(req.user.id, req.params.attemptId, req.body.answers);
  ApiResponse.success(res, data, 'Attempt graded');
});

export const getAttemptResult = catchAsync(async (req, res) => {
  const data = await assessmentService.getAttemptResult(req.user.id, req.params.attemptId);
  ApiResponse.success(res, data, 'Attempt result fetched successfully');
});

export const getMastery = catchAsync(async (req, res) => {
  const data = await assessmentService.getMasteryOverview(req.user.id);
  ApiResponse.success(res, data, 'Mastery fetched successfully');
});
