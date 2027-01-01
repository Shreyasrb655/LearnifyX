import { Router } from 'express';
import { authenticate } from '../middleware/authenticate.js';
import { numericIds } from '../utils/idParams.js';
import { catchAsync } from '../utils/catchAsync.js';
import { ApiResponse } from '../utils/ApiResponse.js';
import { ApiError } from '../utils/ApiError.js';
import * as service from '../services/subjectEvaluationService.js';

// The new evaluation test. Mounted only with SUBJECT_EVALUATION=on (routes/index.js).
const router = Router();
numericIds(router, ['subjectId', 'id']);
router.use(authenticate, (req, res, next) => (req.user.role === 'STUDENT' ? next() : next(ApiError.forbidden('Only students take the evaluation test'))));
const send = (f) => catchAsync(async (req, res) => { ApiResponse.success(res, await f(req), 'OK'); service.afterCommit(req.user.id); });
router.get('/', send((req) => service.overview(req.user.id)));
router.post('/subject/:subjectId/start', send((req) => service.start(req.user.id, Number(req.params.subjectId))));
router.post('/:id/answer', send((req) => { const { answered, response, unsure } = req.body ?? {}; if (!Number.isInteger(answered)) throw ApiError.badRequest('answered is required'); return service.answer(req.user.id, Number(req.params.id), { answered, response, unsure }); }));
router.post('/:id/finish', send((req) => service.finish(req.user.id, Number(req.params.id))));
export default router;
