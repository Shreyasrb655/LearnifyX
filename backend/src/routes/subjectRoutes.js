import { Router } from 'express';
import { numericIds } from '../utils/idParams.js';
import { authenticate } from '../middleware/authenticate.js';
import { getAll, getById, getBySelection, getMine, getTopics } from '../controllers/subjectController.js';
import { subjectsBySelectionValidator } from '../validators/subjectValidators.js';
import { validate } from '../middleware/validate.js';

const router = numericIds(Router());

router.get('/', authenticate, getAll);
// Public, like /auth/subjects: needed during signup before the user has a token. Must stay above '/:id'.
router.get('/by-selection', subjectsBySelectionValidator, validate, getBySelection);
// The signed-in student's branch + semester subjects with per-topic content flags. Above '/:id'.
router.get('/mine', authenticate, getMine);
router.get('/:id', authenticate, getById);
router.get('/:id/topics', authenticate, getTopics);

export default router;
