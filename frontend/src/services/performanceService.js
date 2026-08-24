import api from './api';

export const performanceService = {
  getOverview: () => api.get('/performance/overview').then((res) => res.data),
  getTopicPerformance: (topicId) => api.get(`/performance/topics/${topicId}`).then((res) => res.data),
  getTrends: () => api.get('/performance/trends').then((res) => res.data),
};
