import { Router } from 'express';
import { authenticate } from '../middleware/authenticate.js';
import { authorize } from '../middleware/authorize.js';
import { getOverview, getTopicPerformance, getTrends } from '../controllers/performanceController.js';

const router = Router();

router.get('/overview', authenticate, authorize('STUDENT'), getOverview);
router.get('/topics', authenticate, authorize('STUDENT'), getTopicPerformance);
router.get('/trends', authenticate, authorize('STUDENT'), getTrends);

export default router;
