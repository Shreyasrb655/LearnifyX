import { Router } from 'express';
import { authenticate } from '../middleware/authenticate.js';
import { authorize } from '../middleware/authorize.js';
import {
  getKtMetrics, getKtState, getKtTrajectory, getMlHealth, getMyKtState, getMyKtTrajectory,
} from '../controllers/mlController.js';

// Proxies to the internal Python ML service. Every route sits behind the normal JWT auth.
const router = Router();

router.get('/health', authenticate, authorize('ADMIN'), getMlHealth);

// Knowledge tracing, the signed-in student's own (Progress Report)
router.get('/kt/me/state', authenticate, authorize('STUDENT'), getMyKtState);
router.get('/kt/me/trajectory', authenticate, authorize('STUDENT'), getMyKtTrajectory);

// Knowledge tracing, any student (admin view)
router.get('/kt/metrics', authenticate, authorize('ADMIN'), getKtMetrics);
router.get('/kt/students/:studentId/state', authenticate, authorize('ADMIN'), getKtState);
router.get('/kt/students/:studentId/trajectory', authenticate, authorize('ADMIN'), getKtTrajectory);

export default router;
