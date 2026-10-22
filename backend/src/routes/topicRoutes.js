import { Router } from 'express';
import { authenticate } from '../middleware/authenticate.js';
import { getBySubject, getById, getLesson } from '../controllers/topicController.js';

const router = Router();

router.get('/', authenticate, getBySubject);
router.get('/:id', authenticate, getById);
router.get('/:id/lesson', authenticate, getLesson);

export default router;
