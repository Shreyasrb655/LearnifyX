import { Router } from 'express';
import { authenticate } from '../middleware/authenticate.js';
import { numericIds } from '../utils/idParams.js';
import { catchAsync } from '../utils/catchAsync.js';
import { ApiResponse } from '../utils/ApiResponse.js';
import { ApiError } from '../utils/ApiError.js';
import { storyLevels } from '../services/personalise/personaliseService.js';
import * as service from '../services/subjectEvaluationService.js';

// The new evaluation test. Mounted only with SUBJECT_EVALUATION=on (routes/index.js).
const router = Router();
numericIds(router, ['subjectId', 'id']);
router.use(authenticate, (req, res, next) => (req.user.role === 'STUDENT' ? next() : next(ApiError.forbidden('Only students take the evaluation test'))));
const send = (f) => catchAsync(async (req, res) => { ApiResponse.success(res, await f(req), 'OK'); service.afterCommit(req.user.id); });
/** How many answers the page showed when the student pressed the button. */
const seen = (req) => { const n = req.body?.answered; if (!Number.isInteger(n) || n < 0) throw ApiError.badRequest('answered is required'); return n; };
// The level a story lesson starts at now: the same teaching choice as the other lessons of its topic (personaliseService.js).
router.get('/story', send((req) => storyLevels(req.user.id)));
router.get('/', send((req) => service.overview(req.user.id)));
router.post('/subject/:subjectId/start', send((req) => service.start(req.user.id, Number(req.params.subjectId))));
router.post('/:id/answer', send((req) => service.answer(req.user.id, Number(req.params.id), { answered: seen(req), response: req.body.response, unsure: req.body.unsure })));
router.post('/:id/finish', send((req) => service.finish(req.user.id, Number(req.params.id), seen(req))));
export default router;
