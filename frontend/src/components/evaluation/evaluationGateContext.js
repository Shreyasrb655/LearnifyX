import { createContext, useContext } from 'react';

// eval-gate status shared by StudentLayout's EvaluationGateProvider (see EvaluationGate.jsx).
export const EvaluationGateContext = createContext({ status: null, loading: false, refresh: () => Promise.resolve(null) });
export const useEvaluationGate = () => useContext(EvaluationGateContext);
