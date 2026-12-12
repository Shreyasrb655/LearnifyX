import { Router } from 'express';
import { numericIds } from '../utils/idParams.js';
import { getByTopic, getHistory, getById, startQuiz, submitQuiz, getAttemptResult } from '../controllers/quizController.js';
import { authenticate } from '../middleware/authenticate.js';
import { authorize } from '../middleware/authorize.js';
import { validate } from '../middleware/validate.js';
import { submitQuizValidator } from '../validators/quizValidators.js';

const router = numericIds(Router());

router.get('/', authenticate, getByTopic);
router.get('/history', authenticate, authorize('STUDENT'), getHistory);
router.get('/:id', authenticate, getById);
router.post('/:id/start', authenticate, authorize('STUDENT'), startQuiz);
router.post('/:id/submit', authenticate, authorize('STUDENT'), submitQuizValidator, validate, submitQuiz);
router.get('/attempts/:attemptId', authenticate, authorize('STUDENT'), getAttemptResult);

export default router;
