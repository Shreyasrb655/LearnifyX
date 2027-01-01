import { createContext, useContext } from 'react';

// eval-gate status shared by StudentLayout's EvaluationGateProvider (see EvaluationGate.jsx).
export const EvaluationGateContext = createContext({ status: null, loading: false, failed: false, refresh: () => Promise.resolve(null) });
/**
 * What to show for a topic without a learning score. Present evaluation: "Not assessed". With the new evaluation tests: the level
 * from the test ("Your level: Average"), and "No score yet" where there is no level. It is never mixed with the score.
 */
export function useNoScore() {
  const { status } = useContext(EvaluationGateContext);
  return (topicId) => (!status?.subject_tests ? 'Not assessed' : status.topic_levels?.[topicId] ? `Your level: ${status.topic_levels[topicId]}` : 'No score yet');
}
export const useEvaluationGate = () => useContext(EvaluationGateContext);
