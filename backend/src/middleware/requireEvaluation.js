import { authenticate } from './authenticate.js';
import { evaluationGateStatus } from '../services/evaluationGate.js';

/**
 * 403 {code: 'EVALUATION_REQUIRED'} for a STUDENT who hasn't completed the onboarding evaluation.
 * Admins and students through the gate pass. Must run after authenticate.
 */
export const requireEvaluation = async (req, res, next) => {
  if (!req.user || req.user.role !== 'STUDENT') return next();
  const status = await evaluationGateStatus(req.user.id, req.user.role);
  if (!status.required) return next();
  return res.status(403).json({
    success: false,
    code: 'EVALUATION_REQUIRED',
    reason: status.reason,
    message: status.message,
  });
};

/**
 * Router-level gate for a group of learning APIs: authenticates, then applies requireEvaluation.
 * `except` lists sub-paths that stay as they are (e.g. the public /subjects/by-selection).
 */
export function learningGate({ except = [] } = {}) {
  return async (req, res, next) => {
    if (except.some((p) => req.path === p || req.path.startsWith(`${p}/`))) return next();
    await authenticate(req, res, () => {});
    return requireEvaluation(req, res, next);
  };
}
