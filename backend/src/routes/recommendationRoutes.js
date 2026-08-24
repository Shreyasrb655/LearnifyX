import { Router } from 'express';
import { authenticate } from '../middleware/authenticate.js';
import { authorize } from '../middleware/authorize.js';
import { getRecommendations, dismissRecommendation } from '../controllers/recommendationController.js';

const router = Router();

router.get('/', authenticate, authorize('STUDENT'), getRecommendations);
router.post('/:id/dismiss', authenticate, authorize('STUDENT'), dismissRecommendation);

export default router;
