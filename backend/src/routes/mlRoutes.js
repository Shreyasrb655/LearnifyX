import { Router } from 'express';
import { authenticate } from '../middleware/authenticate.js';
import { authorize } from '../middleware/authorize.js';
import { getMlHealth } from '../controllers/mlController.js';

// Proxies to the internal Python ML service. Every route sits behind the normal JWT auth.
const router = Router();

router.get('/health', authenticate, authorize('ADMIN'), getMlHealth);

export default router;
