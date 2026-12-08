import api from './api';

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
  submit: (attemptId, answers) => api.post(`/assessments/${attemptId}/submit`, { answers }).then((res) => res.data),
  getResult: (attemptId) => api.get(`/assessments/${attemptId}`).then((res) => res.data),
  getMastery: () => api.get('/assessments/mastery').then((res) => res.data),
};
