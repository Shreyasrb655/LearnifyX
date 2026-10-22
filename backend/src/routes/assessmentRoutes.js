import { Router } from 'express';
import { authenticate } from '../middleware/authenticate.js';
import { validate } from '../middleware/validate.js';
import { attemptIdParamValidator, topicIdParamValidator, submitAttemptValidator } from '../validators/assessmentValidators.js';
import { startEvaluation, startTopicTest, submitAttempt, getMastery } from '../controllers/assessmentController.js';

const router = Router();

router.post('/evaluation/start', authenticate, startEvaluation);
router.post('/topic/:topicId/start', authenticate, topicIdParamValidator, validate, startTopicTest);
router.post('/:attemptId/submit', authenticate, attemptIdParamValidator, submitAttemptValidator, validate, submitAttempt);
router.get('/mastery', authenticate, getMastery);

export default router;
