import { Router } from 'express';
import { authenticate } from '../middleware/authenticate.js';
import { validate } from '../middleware/validate.js';
import { selectSkinValidator } from '../validators/rewardValidators.js';
import { getRewards, selectSkin } from '../controllers/rewardController.js';

const router = Router();

router.get('/', authenticate, getRewards);
router.post('/skin', authenticate, selectSkinValidator, validate, selectSkin);

export default router;
