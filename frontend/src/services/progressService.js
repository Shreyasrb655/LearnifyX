import api from './api';

export const progressService = {
  getOverall: () => api.get('/progress/overall').then((res) => res.data),
  getTopics: () => api.get('/progress/topics').then((res) => res.data),
};
