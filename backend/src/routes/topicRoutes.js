import { Router } from 'express';
import { authenticate } from '../middleware/authenticate.js';
import { getBySubject, getById } from '../controllers/topicController.js';

const router = Router();

router.get('/', authenticate, getBySubject);
router.get('/:id', authenticate, getById);

export default router;
