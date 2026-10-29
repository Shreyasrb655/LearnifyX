import { cohort, studentStats } from '../services/monitorService.js';
import { ApiError } from '../utils/ApiError.js';

const flag = (v, fallback) => (v === undefined ? fallback : ['1', 'true', 'yes'].includes(String(v).toLowerCase()));

/**
 * GET /api/admin/monitor/cohort?include_synthetic=1
 * Students (activity + knowledge), cohort KPIs, hardest topics. The admin's own account is excluded.
 */
export const getCohort = async (req, res) => {
  const data = await cohort({ includeSynthetic: flag(req.query.include_synthetic, true), adminId: req.user.id });
  res.json({ success: true, data });
};

/**
 * GET /api/admin/monitor/students/:studentId
 * One student's activity stats; their knowledge comes from /api/ml/kt/students/:id/*.
 */
export const getStudent = async (req, res) => {
  const id = Number(req.params.studentId);
  if (!Number.isInteger(id) || id < 1) throw ApiError.badRequest('Invalid student id');
  const data = await studentStats(id);
  if (!data) throw ApiError.notFound('Student not found');
  res.json({ success: true, data });
};
