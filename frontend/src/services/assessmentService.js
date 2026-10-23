import api from './api';

// All calls return the ApiResponse wrapper { success, data, message }.
export const assessmentService = {
  startEvaluation: () => api.post('/assessments/evaluation/start').then((res) => res.data),
  startTopicTest: (topicId) => api.post(`/assessments/topic/${topicId}/start`).then((res) => res.data),
  submit: (attemptId, answers) => api.post(`/assessments/${attemptId}/submit`, { answers }).then((res) => res.data),
  getResult: (attemptId) => api.get(`/assessments/${attemptId}`).then((res) => res.data),
  getMastery: () => api.get('/assessments/mastery').then((res) => res.data),
};
