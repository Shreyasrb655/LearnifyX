import { Router } from 'express';
import { numericIds } from '../utils/idParams.js';
import { authenticate } from '../middleware/authenticate.js';
import { validate } from '../middleware/validate.js';
import { attemptIdParamValidator, topicIdParamValidator, topicTestPoolValidator, openTestValidator, submitAttemptValidator } from '../validators/assessmentValidators.js';
import { startEvaluation, startTopicTest, getTopicTestPools, submitAttempt, getAttemptResult, getMastery, getEvaluationStatus } from '../controllers/assessmentController.js';

const router = numericIds(Router());

router.get('/evaluation/status', authenticate, getEvaluationStatus);
router.post('/evaluation/start', authenticate, openTestValidator, validate, startEvaluation);
router.post('/topic/:topicId/start', authenticate, topicIdParamValidator, topicTestPoolValidator, openTestValidator, validate, startTopicTest);
router.get('/topic/:topicId/pools', authenticate, topicIdParamValidator, validate, getTopicTestPools);
router.post('/:attemptId/submit', authenticate, attemptIdParamValidator, submitAttemptValidator, validate, submitAttempt);
router.get('/mastery', authenticate, getMastery);
// After /mastery so that path isn't read as an attempt id.
router.get('/:attemptId', authenticate, attemptIdParamValidator, validate, getAttemptResult);

export default router;
