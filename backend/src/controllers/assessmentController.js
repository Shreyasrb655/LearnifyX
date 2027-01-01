import { catchAsync } from '../utils/catchAsync.js';
import { ApiResponse } from '../utils/ApiResponse.js';
import { assessmentService } from '../services/assessmentService.js';
import { currentApproach } from '../services/personalise/personaliseService.js';
import { orderQuestions, testOrderFor } from '../services/personalise/profileRules.js';
import { handIn, onStarted, onSubmitted } from '../services/liveTestService.js';
import { SUBJECT_EVALUATION, hasSubjectEvaluation, levelsNow } from '../services/subjectEvaluationService.js';
import { evaluationGateStatus } from '../services/evaluationGate.js';
import { classTestResultsOpen, onClassTestSubmitted } from '../services/classTestService.js';
import { wakeMl } from '../services/mlService.js';

/** eval-gate: is this student through the evaluation gate? (admins always are) */
export const getEvaluationStatus = catchAsync(async (req, res) => {
  const data = await evaluationGateStatus(req.user.id, req.user.role);
  // The new evaluation (one test per subject) takes the place of this one when it is switched on and the student's semester has it.
  if (SUBJECT_EVALUATION && req.user.role === 'STUDENT' && await hasSubjectEvaluation(req.user.id)) { data.subject_tests = true; data.topic_levels = await levelsNow(req.user.id); }
  ApiResponse.success(res, data, 'Evaluation status fetched successfully');
});

/** What a page says about itself when it opens a test (assessmentService.takeOver). */
export const openingOf = (body) => ({ page: body?.page ?? null, drafts: body?.drafts ?? [], attemptId: body?.attempt_id ?? null });

export const startEvaluation = catchAsync(async (req, res) => {
  const data = await assessmentService.startEvaluation(req.user.id, openingOf(req.body));
  await onStarted(data.attempt_id, data.resumed); // Phase 13 C: live monitoring
  const send = data.resumed ? ApiResponse.success : ApiResponse.created;
  send(res, data, data.resumed ? 'Evaluation test resumed' : 'Evaluation test started');
});

export const startTopicTest = catchAsync(async (req, res) => {
  // logic-fixes: a topic test is always the interactive one, whatever the client asks for.
  const pool = 'visual';
  const data = await assessmentService.startTopicTest(req.user.id, req.params.topicId, pool, openingOf(req.body));
  // Phase 11 E: the visual test keeps its pool and grader; only the order follows the student's
  // approach (worked examples easy to hard, problem first hard to easy). Answers are keyed by
  // question_id, so the order never affects grading. Any lookup failure keeps the served order.
  if (pool === 'visual' && Array.isArray(data?.questions)) {
    const order = await currentApproach(req.user.id, Number(req.params.topicId)).then(testOrderFor).catch(() => 'as_served');
    data.questions = orderQuestions(data.questions, order);
    data.question_order = order;
  }
  if (data.monitored) await onStarted(data.attempt_id, data.resumed); // Phase 13 C: live monitoring
  const send = data.resumed ? ApiResponse.success : ApiResponse.created;
  send(res, data, data.resumed ? 'Topic test resumed' : 'Topic test started');
});

export const getTopicTestPools = catchAsync(async (req, res) => {
  const data = await assessmentService.getTopicTestPools(req.params.topicId);
  ApiResponse.success(res, data, 'Topic test pools fetched successfully');
});

/**
 * A graded attempt as its student may see it. A class test whose results are not open yet: that it is handed in, and nothing
 * that tells how it went. The teacher's view, the events and the saved score never come through here.
 */
const HANDED_IN = ['attempt_id', 'kind', 'class_test_id', 'total_questions', 'answered_count', 'late'];
async function forStudent(data) {
  if (data.kind !== 'class_test' || await classTestResultsOpen(data.class_test_id).catch(() => false)) return data;
  return Object.fromEntries(HANDED_IN.filter((k) => k in data).map((k) => [k, data[k]]));
}

export const submitAttempt = catchAsync(async (req, res) => {
  const { result: data, ended } = await handIn(req.user.id, req.params.attemptId, req.body.answers, req.body.use_saved ?? [],
    { page: req.body.page ?? null, savedOnly: req.body.saved_only === true, timeLimit: req.body.time_limit ?? null, no: req.body.no ?? null });
  // personalise-fixes 5: the ML service often slept through the evaluation; wake it before the dashboard asks.
  if (data.kind === 'evaluation') wakeMl();
  if (!ended) await onSubmitted(req.params.attemptId, data); // Phase 13 C: no-op for unmonitored tests
  if (data.kind === 'class_test') await onClassTestSubmitted(req.params.attemptId).catch(() => {});
  ApiResponse.success(res, await forStudent(data), 'Attempt graded');
});

export const getAttemptResult = catchAsync(async (req, res) => {
  const data = await assessmentService.getAttemptResult(req.user.id, req.params.attemptId);
  ApiResponse.success(res, await forStudent(data), 'Attempt result fetched successfully');
});

export const getMastery = catchAsync(async (req, res) => {
  const data = await assessmentService.getMasteryOverview(req.user.id);
  ApiResponse.success(res, data, 'Mastery fetched successfully');
});
