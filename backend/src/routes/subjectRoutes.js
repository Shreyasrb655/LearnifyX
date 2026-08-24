import { Router } from 'express';
import { authenticate } from '../middleware/authenticate.js';
import { getAll, getById } from '../controllers/subjectController.js';

const router = Router();

router.get('/', authenticate, getAll);
router.get('/:id', authenticate, getById);

export default router;
