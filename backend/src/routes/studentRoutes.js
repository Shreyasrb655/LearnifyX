import { Router } from 'express';
import { getProfile, updateProfile } from '../controllers/studentController.js';
import { authenticate } from '../middleware/authenticate.js';
import { authorize } from '../middleware/authorize.js';

const router = Router();

router.get('/profile', authenticate, authorize('STUDENT'), getProfile);
router.put('/profile', authenticate, authorize('STUDENT'), updateProfile);

export default router;
