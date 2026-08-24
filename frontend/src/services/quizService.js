import api from './api';

export const quizService = {
  getByTopic: (topicId) => api.get(`/topics/${topicId}/quizzes`).then((res) => res.data),
  getById: (id) => api.get(`/quizzes/${id}`).then((res) => res.data),
  startQuiz: (id) => api.post(`/quizzes/${id}/start`).then((res) => res.data),
  submitQuiz: (id, attemptId, answers) => api.post(`/quizzes/${id}/submit`, { attemptId, answers }).then((res) => res.data),
  getAttemptResult: (id, attemptId) => api.get(`/quizzes/${id}/attempts/${attemptId}`).then((res) => res.data),
  getHistory: () => api.get('/quizzes/history').then((res) => res.data),
};
