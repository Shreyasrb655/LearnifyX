import { Router } from 'express';
import { authenticate } from '../middleware/authenticate.js';
import { validate } from '../middleware/validate.js';
import { steveChatValidator, steveHintValidator } from '../validators/steveValidators.js';
import { chat, hint } from '../controllers/steveController.js';

const router = Router();

router.post('/chat', authenticate, steveChatValidator, validate, chat);
router.post('/hint', authenticate, steveHintValidator, validate, hint);

export default router;
