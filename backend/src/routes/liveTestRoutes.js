import { Router } from 'express';
import { authenticate } from '../middleware/authenticate.js';
import { authorize } from '../middleware/authorize.js';
import { catchAsync } from '../utils/catchAsync.js';
import { ApiResponse } from '../utils/ApiResponse.js';
import { addTime, endTest, liveCards } from '../services/liveTestService.js';

// Phase 13 C: the admin "Live tests" page. Live updates come over Socket.IO; this restores the view
// after a reload and carries the two logged admin actions.
const router = Router();
router.use(authenticate, authorize('ADMIN'));

router.get('/', catchAsync(async (req, res) => {
  ApiResponse.success(res, { cards: await liveCards(), server_time: new Date() }, 'Live tests fetched');
}));

router.post('/:attemptId/add-time', catchAsync(async (req, res) => {
  ApiResponse.success(res, await addTime(req.user, req.params.attemptId, req.body?.minutes), 'Time added');
}));

router.post('/:attemptId/end', catchAsync(async (req, res) => {
  ApiResponse.success(res, await endTest(req.user, req.params.attemptId), 'Test ended');
}));

export default router;
