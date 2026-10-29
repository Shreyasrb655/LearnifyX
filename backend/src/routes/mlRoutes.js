import { Router } from 'express';
import { authenticate } from '../middleware/authenticate.js';
import { authorize } from '../middleware/authorize.js';
import {
  getAtRiskCohort, getAtRiskMetrics, getAtRiskStudent, getAtRiskTraining, getKtMetrics, getKtState, getKtTrajectory,
  getMlHealth, getMyKtState, getMyKtTrajectory, startAtRiskTraining,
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

// At-risk early warning (#4) and its feature selection (#8), admin only
router.get('/atrisk/metrics', authenticate, authorize('ADMIN'), getAtRiskMetrics);
router.get('/atrisk/cohort', authenticate, authorize('ADMIN'), getAtRiskCohort);
router.get('/atrisk/students/:studentId', authenticate, authorize('ADMIN'), getAtRiskStudent);
router.get('/atrisk/train', authenticate, authorize('ADMIN'), getAtRiskTraining);
router.post('/atrisk/train', authenticate, authorize('ADMIN'), startAtRiskTraining);

export default router;
