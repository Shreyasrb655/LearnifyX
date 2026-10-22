import { Router } from 'express';
import { authenticate } from '../middleware/authenticate.js';
import { validate } from '../middleware/validate.js';
import { kojiChatValidator, kojiHintValidator } from '../validators/kojiValidators.js';
import { chat, hint } from '../controllers/kojiController.js';

const router = Router();

router.post('/chat', authenticate, kojiChatValidator, validate, chat);
router.post('/hint', authenticate, kojiHintValidator, validate, hint);

export default router;
