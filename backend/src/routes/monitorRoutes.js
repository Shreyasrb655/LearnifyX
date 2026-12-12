import { Router } from 'express';
import { numericIds } from '../utils/idParams.js';
import { authenticate } from '../middleware/authenticate.js';
import { authorize } from '../middleware/authorize.js';
import { getCohort, getStudent } from '../controllers/monitorController.js';

// Admin student-monitoring hub (Overview / Students / student detail).
const router = numericIds(Router());

router.use(authenticate, authorize('ADMIN'));
router.get('/cohort', getCohort);
router.get('/students/:studentId', getStudent);

export default router;
