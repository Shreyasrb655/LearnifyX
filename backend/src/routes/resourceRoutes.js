import { Router } from 'express';
import { numericIds } from '../utils/idParams.js';
import { authenticate } from '../middleware/authenticate.js';
import { authorize } from '../middleware/authorize.js';
import { getByTopic, getById, markComplete } from '../controllers/resourceController.js';

const router = numericIds(Router());

router.get('/', authenticate, getByTopic);
router.get('/:id', authenticate, getById);
router.post('/:id/complete', authenticate, authorize('STUDENT'), markComplete);

export default router;
