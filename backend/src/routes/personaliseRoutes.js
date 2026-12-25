import { Router } from 'express';
import { numericIds } from '../utils/idParams.js';
import { authenticate } from '../middleware/authenticate.js';
import { authorize } from '../middleware/authorize.js';
import { adminStudent, mission, misconception, next, profile, start, switchApproach } from '../controllers/personaliseController.js';

const router = numericIds(Router());

router.post('/topics/:topicId/start', authenticate, authorize('STUDENT'), start);
router.put('/topics/:topicId/approach', authenticate, authorize('STUDENT'), switchApproach);
router.post('/topics/:topicId/missions', authenticate, authorize('STUDENT'), mission);
router.post('/topics/:topicId/misconceptions', authenticate, authorize('STUDENT'), misconception);
router.get('/topics/:topicId/next', authenticate, authorize('STUDENT'), next);
router.get('/topics/:topicId/profile', authenticate, authorize('STUDENT'), profile);
router.get('/admin/students/:studentId', authenticate, authorize('ADMIN'), adminStudent);

export default router;
