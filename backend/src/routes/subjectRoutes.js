import { Router } from 'express';
import { authenticate } from '../middleware/authenticate.js';
import { getAll, getById, getBySelection } from '../controllers/subjectController.js';
import { subjectsBySelectionValidator } from '../validators/subjectValidators.js';
import { validate } from '../middleware/validate.js';

const router = Router();

router.get('/', authenticate, getAll);
// Public, like /auth/subjects: needed during signup before the user has a token. Must stay above '/:id'.
router.get('/by-selection', subjectsBySelectionValidator, validate, getBySelection);
router.get('/:id', authenticate, getById);

export default router;
