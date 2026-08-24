import { Router } from 'express';
import { authenticate } from '../middleware/authenticate.js';
import { authorize } from '../middleware/authorize.js';
import { getOverallProgress, getTopicProgress } from '../controllers/progressController.js';

const router = Router();

router.get('/', authenticate, authorize('STUDENT'), getOverallProgress);
router.get('/topics', authenticate, authorize('STUDENT'), getTopicProgress);

export default router;
