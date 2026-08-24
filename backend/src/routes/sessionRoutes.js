import { Router } from 'express';
import { authenticate } from '../middleware/authenticate.js';
import { authorize } from '../middleware/authorize.js';
import { startSession, endSession } from '../controllers/sessionController.js';

const router = Router();

router.post('/start', authenticate, authorize('STUDENT'), startSession);
router.post('/:id/end', authenticate, authorize('STUDENT'), endSession);

export default router;
