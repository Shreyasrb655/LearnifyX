import { useCallback, useEffect, useState } from 'react';
import { Navigate, Outlet, useLocation } from 'react-router';
import { Loader2 } from 'lucide-react';
import { assessmentService } from '../../services/assessmentService';
import { EVALUATION_PATH } from './evaluationGatePaths';
import { EvaluationGateContext, useEvaluationGate } from './evaluationGateContext';

/**
 * eval-gate: the onboarding evaluation powers all personalisation, so a student who hasn't done it
 * can only reach the evaluation, Profile and Settings. The provider (in StudentLayout) loads
 * GET /assessments/evaluation/status once and again after a submit (refresh()).
 * status: { required, reason, message?, notice?, in_progress? }; null while loading or unknown.
 */
export function EvaluationGateProvider({ children }) {
  const [status, setStatus] = useState(null);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    try {
      const res = await assessmentService.getEvaluationStatus();
      setStatus(res.data);
      return res.data;
    } catch {
      // Unknown (network): let pages load; the server still answers 403 if the gate applies.
      setStatus(null);
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { refresh(); }, [refresh]);

  return (
    <EvaluationGateContext.Provider value={{ status, loading, refresh }}>
      {children}
    </EvaluationGateContext.Provider>
  );
}

/** Route element around the learning pages: sends a gated student to the evaluation intro. */
export function RequireEvaluation() {
  const { status, loading } = useEvaluationGate();
  const location = useLocation();
  if (loading) {
    return (
      <div className="flex justify-center py-16" role="status" aria-label="Loading">
        <Loader2 className="h-6 w-6 animate-spin text-accent-ink" />
      </div>
    );
  }
  if (status?.required) {
    return <Navigate to={EVALUATION_PATH} replace state={{ gated: true, from: location.pathname }} />;
  }
  return <Outlet />;
}
