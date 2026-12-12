import { Router } from 'express';
import { numericIds } from '../utils/idParams.js';
import { authenticate } from '../middleware/authenticate.js';
import { getBySubject, getById, getLesson } from '../controllers/topicController.js';

const router = numericIds(Router());

router.get('/', authenticate, getBySubject);
router.get('/:id', authenticate, getById);
router.get('/:id/lesson', authenticate, getLesson);

export default router;
