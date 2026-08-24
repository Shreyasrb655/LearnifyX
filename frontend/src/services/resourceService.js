import api from './api';

export const resourceService = {
  getByTopic: (topicId) => api.get(`/topics/${topicId}/resources`).then((res) => res.data),
  getById: (id) => api.get(`/resources/${id}`).then((res) => res.data),
  markComplete: (id) => api.post(`/resources/${id}/complete`).then((res) => res.data),
};
