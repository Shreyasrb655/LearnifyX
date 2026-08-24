import api from './api';

export const recommendationService = {
  getAll: () => api.get('/recommendations').then((res) => res.data),
  dismiss: (id) => api.post(`/recommendations/${id}/dismiss`).then((res) => res.data),
};
