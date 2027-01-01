import { useEffect, useState } from 'react';
import { useEvaluationGate } from '../components/evaluation/evaluationGateContext';
import { subjectEvaluationService } from '../services/subjectEvaluationService';

function useWhenOn(ask, before) {
  const on = Boolean(useEvaluationGate().status?.subject_tests); const [data, setData] = useState(before);
  useEffect(() => { if (!on) return undefined; let alive = true; ask().then((d) => { if (alive) setData(d); }).catch(() => {}); return () => { alive = false; }; }, [on, ask]);
  return data;
}
/** The student's evaluation tests, or null: not switched on, still loading, or not available. */
export const useSubjectTests = () => useWhenOn(subjectEvaluationService.overview, null);
const NONE = {};
/** Where the story lessons start now, as the server decides it: { join: { level, name } | null, … }. Only to show it: the lesson asks for itself. */
export const useStoryLevels = () => useWhenOn(subjectEvaluationService.story, NONE);
