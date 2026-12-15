import api from './api';

export const resourceService = {
  getById: (id) => api.get(`/resources/${id}`).then((res) => res.data),
  markComplete: (id) => api.post(`/resources/${id}/complete`).then((res) => res.data),
};
