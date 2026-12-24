import api from './api';

// Steve and the page he stands on ask for this at the same moment: requests that overlap share one. A
// hand-in drops it, so nobody gets the numbers from before it; so does another sign-in.
let mastery = null; // { token, promise }
const sharedMastery = () => {
  const token = localStorage.getItem('token');
  if (mastery?.token === token) return mastery.promise;
  const entry = { token };
  entry.promise = api.get('/assessments/mastery').then((res) => res.data).finally(() => { if (mastery === entry) mastery = null; });
  mastery = entry;
  return entry.promise;
};
const dropMastery = () => { mastery = null; };

// All calls return the ApiResponse wrapper { success, data, message }.
export const assessmentService = {
  // eval-gate: { required, reason, message?, notice?, in_progress? } (admins: never required).
  getEvaluationStatus: () => api.get('/assessments/evaluation/status').then((res) => res.data),
  startEvaluation: () => api.post('/assessments/evaluation/start').then((res) => res.data),
  // pool: 'standard' (the text test) or 'visual' (the topic's scene questions); same grading either way.
  startTopicTest: (topicId, pool = 'standard') =>
    api.post(`/assessments/topic/${topicId}/start`, pool === 'visual' ? { pool } : {}).then((res) => res.data),
  // { standard, visual } question counts: a topic with a visual pool opens the visual test by default.
  getTopicTestPools: (topicId) => api.get(`/assessments/topic/${topicId}/pools`).then((res) => res.data),
  // useSaved, only from the timer: questions where the answer the server has saved counts, not this page's.
  submit: (attemptId, answers, useSaved = null) => {
    dropMastery();
    return api.post(`/assessments/${attemptId}/submit`, { answers, ...(useSaved ? { use_saved: useSaved } : {}) }).then((res) => res.data).finally(dropMastery);
  },
  getResult: (attemptId) => api.get(`/assessments/${attemptId}`).then((res) => res.data),
  getMastery: sharedMastery,
};
