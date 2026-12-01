import { Router } from 'express';
import { getProfile, updateProfile } from '../controllers/studentController.js';
import { getMyVideos, postVideoFeedback } from '../controllers/videoController.js';
import { authenticate } from '../middleware/authenticate.js';
import { authorize } from '../middleware/authorize.js';

const router = Router();

router.get('/profile', authenticate, authorize('STUDENT'), getProfile);
router.put('/profile', authenticate, authorize('STUDENT'), updateProfile);

// Phase 12: personalised videos for a topic + feedback
router.get('/me/videos', authenticate, authorize('STUDENT'), getMyVideos);
router.post('/me/videos/:id/feedback', authenticate, authorize('STUDENT'), postVideoFeedback);

export default router;
