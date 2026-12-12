import { Router } from 'express';
import { numericIds } from '../utils/idParams.js';
import { getProfile, updateProfile } from '../controllers/studentController.js';
import { getMyVideos, postVideoFeedback, getVideoCheck, postVideoCheck } from '../controllers/videoController.js';
import { authenticate } from '../middleware/authenticate.js';
import { authorize } from '../middleware/authorize.js';
import { validate } from '../middleware/validate.js';
import { updateProfileValidator } from '../validators/authValidators.js';

const router = numericIds(Router());

router.get('/profile', authenticate, authorize('STUDENT'), getProfile);
router.put('/profile', authenticate, authorize('STUDENT'), updateProfileValidator, validate, updateProfile);

// Phase 12: personalised videos for a topic + feedback
router.get('/me/videos', authenticate, authorize('STUDENT'), getMyVideos);
router.post('/me/videos/:id/feedback', authenticate, authorize('STUDENT'), postVideoFeedback);
router.get('/me/videos/:id/check', authenticate, authorize('STUDENT'), getVideoCheck);
router.post('/me/videos/:id/check', authenticate, authorize('STUDENT'), postVideoCheck);

export default router;
