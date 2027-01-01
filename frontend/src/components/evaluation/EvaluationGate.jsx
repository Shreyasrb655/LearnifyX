import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Navigate, Outlet, useLocation } from 'react-router';
import { Loader2 } from 'lucide-react';
import { assessmentService } from '../../services/assessmentService';
import { useAuth } from '../../hooks/useAuth';
import { EVALUATION_PATH } from './evaluationGatePaths';
import { EvaluationGateContext, useEvaluationGate } from './evaluationGateContext';

/**
 * eval-gate: the onboarding evaluation powers all personalisation, so a student who hasn't done it
 * can only reach the evaluation, Profile and Settings. The provider (in StudentLayout) loads
 * GET /assessments/evaluation/status once and again after a submit (refresh()).
 * status: { required, reason, message?, notice?, in_progress? }; null while loading or unknown.
 * failed: the newest request got no answer. With a status, that is the last confirmed one of this student; without one, nothing
 * is known, and no page may take that for "the new evaluation is off" (EvaluationPage in AppRouter.jsx).
 */
export function EvaluationGateProvider({ children }) {
  const userId = useAuth().user?.id ?? null;
  const [state, setState] = useState({ of: userId, status: null, loading: true, failed: false });
  const newest = useRef(0);

  const refresh = useCallback(async () => {
    const mine = (newest.current += 1);
    // Another student: nothing that was confirmed for the one before counts.
    setState((s) => (s.of === userId ? s : { of: userId, status: null, loading: true, failed: false }));
    const done = (next) => { if (mine === newest.current) setState((s) => ({ of: userId, loading: false, ...next(s.of === userId ? s.status : null) })); };
    try {
      const { data } = await assessmentService.getEvaluationStatus();
      done(() => ({ status: data, failed: false }));
      return data;
    } catch {
      // Unknown (network): let pages load; the server still answers 403 if the gate applies.
      done((status) => ({ status, failed: true }));
      return null;
    }
  }, [userId]);

  useEffect(() => { refresh(); return () => { newest.current += 1; }; }, [refresh]);

  const own = state.of === userId; // not for the moment before the effect has seen the new student
  const value = useMemo(() => ({ status: own ? state.status : null, loading: !own || state.loading, failed: own && state.failed, refresh }), [own, state, refresh]);
  return <EvaluationGateContext.Provider value={value}>{children}</EvaluationGateContext.Provider>;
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
    return <Navigate to={`${EVALUATION_PATH}${location.pathname === '/dashboard' ? location.search : ''}`} replace state={{ gated: true, from: location.pathname }} />;
  }
  return <Outlet />;
}
