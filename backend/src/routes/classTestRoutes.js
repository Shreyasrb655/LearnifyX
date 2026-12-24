import { Router } from 'express';
import { numericIds } from '../utils/idParams.js';
import { authenticate } from '../middleware/authenticate.js';
import { authorize } from '../middleware/authorize.js';
import { catchAsync } from '../utils/catchAsync.js';
import { ApiResponse } from '../utils/ApiResponse.js';
import { validate } from '../middleware/validate.js';
import { openTestValidator } from '../validators/assessmentValidators.js';
import { openingOf } from '../controllers/assessmentController.js';
import * as ct from '../services/classTestService.js';

// class-tests: teacher-hosted live tests.
// Admin: /api/admin/class-tests (schedule, edit before start, cancel, list, results + CSV).
export const adminClassTestRoutes = numericIds(Router());
adminClassTestRoutes.use(authenticate, authorize('ADMIN'));
adminClassTestRoutes.get('/', catchAsync(async (req, res) => ApiResponse.success(res, await ct.listClassTests(), 'Class tests fetched')));
adminClassTestRoutes.get('/options', catchAsync(async (req, res) => ApiResponse.success(res, await ct.pickerOptions(), 'Options fetched')));
adminClassTestRoutes.post('/', catchAsync(async (req, res) => ApiResponse.created(res, await ct.createClassTest(req.user, req.body ?? {}), 'Class test scheduled')));
adminClassTestRoutes.get('/:id', catchAsync(async (req, res) => ApiResponse.success(res, await ct.getClassTest(req.params.id), 'Class test fetched')));
adminClassTestRoutes.put('/:id', catchAsync(async (req, res) => ApiResponse.success(res, await ct.updateClassTest(req.user, req.params.id, req.body ?? {}), 'Class test updated')));
adminClassTestRoutes.post('/:id/cancel', catchAsync(async (req, res) => ApiResponse.success(res, await ct.cancelClassTest(req.user, req.params.id), 'Class test cancelled')));
adminClassTestRoutes.delete('/:id', catchAsync(async (req, res) => ApiResponse.success(res, await ct.deleteClassTest(req.user, req.params.id), 'Class test deleted')));
adminClassTestRoutes.get('/:id/results', catchAsync(async (req, res) => ApiResponse.success(res, await ct.classTestResults(req.params.id), 'Results fetched')));
adminClassTestRoutes.get('/:id/attempts/:attemptId/trace', catchAsync(async (req, res) => ApiResponse.success(res, await ct.classTestTrace(req.params.id, req.params.attemptId), 'Trace fetched')));
adminClassTestRoutes.get('/:id/results.csv', catchAsync(async (req, res) => {
  const { name, csv } = await ct.classTestResultsCsv(req.params.id);
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${name}"`);
  res.send(csv);
}));

// Students: /api/class-tests (behind the evaluation gate, see routes/index.js).
export const studentClassTestRoutes = numericIds(Router());
studentClassTestRoutes.use(authenticate, authorize('STUDENT'));
studentClassTestRoutes.get('/mine', catchAsync(async (req, res) => ApiResponse.success(res, await ct.myClassTests(req.user.id), 'Class tests fetched')));
studentClassTestRoutes.get('/:id', catchAsync(async (req, res) => ApiResponse.success(res, await ct.myClassTest(req.user.id, req.params.id), 'Class test fetched')));
studentClassTestRoutes.post('/:id/join', openTestValidator, validate, catchAsync(async (req, res) => {
  const data = await ct.joinClassTest(req.user, req.params.id, openingOf(req.body));
  (data.resumed ? ApiResponse.success : ApiResponse.created)(res, data, data.resumed ? 'Class test resumed' : 'Class test started');
}));
studentClassTestRoutes.get('/:id/result', catchAsync(async (req, res) => ApiResponse.success(res, await ct.myClassTestResult(req.user.id, req.params.id), 'Result fetched')));
