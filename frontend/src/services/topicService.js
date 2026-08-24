import api from './api';

export const topicService = {
  getBySubject: (subjectId) => api.get(`/subjects/${subjectId}/topics`).then((res) => res.data),
  getById: (id) => api.get(`/topics/${id}`).then((res) => res.data),
};
