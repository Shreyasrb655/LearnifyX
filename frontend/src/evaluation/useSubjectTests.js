import { useEffect, useState } from 'react';
import { useEvaluationGate } from '../components/evaluation/evaluationGateContext';
import { subjectEvaluationService } from '../services/subjectEvaluationService';

/** The student's evaluation tests, or null: not switched on, still loading, or not available. */
export function useSubjectTests() {
  const on = Boolean(useEvaluationGate().status?.subject_tests); const [data, setData] = useState(null);
  useEffect(() => { if (!on) return undefined; let alive = true; subjectEvaluationService.overview().then((d) => { if (alive) setData(d); }).catch(() => {}); return () => { alive = false; }; }, [on]);
  return data;
}
