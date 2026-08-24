import api from './api';

export const subjectService = {
  getAll: () => api.get('/subjects').then((res) => res.data),
  getById: (id) => api.get(`/subjects/${id}`).then((res) => res.data),
};
