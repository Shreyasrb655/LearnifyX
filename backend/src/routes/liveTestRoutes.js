import { Router } from 'express';
import { numericIds } from '../utils/idParams.js';
import { authenticate } from '../middleware/authenticate.js';
import { authorize } from '../middleware/authorize.js';
import { catchAsync } from '../utils/catchAsync.js';
import { ApiResponse } from '../utils/ApiResponse.js';
import { addTime, endTest, liveCards, resetWarnings, sendMessage } from '../services/liveTestService.js';
import { onClassTestSubmitted } from '../services/classTestService.js';

// Phase 13 C: the admin "Live tests" page. Live updates come over Socket.IO; this restores the view
// after a reload and carries the two logged admin actions.
const router = numericIds(Router());
router.use(authenticate, authorize('ADMIN'));

router.get('/', catchAsync(async (req, res) => {
  ApiResponse.success(res, { cards: await liveCards(), server_time: new Date() }, 'Live tests fetched');
}));

// logic-fixes 3.4: { body, attempt_id } for one student, or { body, class_test_id } for everyone in it.
router.post('/messages', catchAsync(async (req, res) => {
  const { attempt_id: attemptId, class_test_id: classTestId, body } = req.body ?? {};
  ApiResponse.success(res, await sendMessage(req.user, { attemptId, classTestId, body }), 'Message sent');
}));

router.post('/:attemptId/add-time', catchAsync(async (req, res) => {
  ApiResponse.success(res, await addTime(req.user, req.params.attemptId, req.body?.minutes), 'Time added');
}));

router.post('/:attemptId/end', catchAsync(async (req, res) => {
  const card = await endTest(req.user, req.params.attemptId);
  if (card?.kind === 'class_test') await onClassTestSubmitted(card.attempt_id).catch(() => {});
  ApiResponse.success(res, card, 'Test ended');
}));

// class-fix Part 4: "Reset warnings" on a class-test card (logged as an event with the admin).
router.post('/:attemptId/reset-warnings', catchAsync(async (req, res) => {
  ApiResponse.success(res, await resetWarnings(req.user, req.params.attemptId), 'Warnings reset');
}));

export default router;
