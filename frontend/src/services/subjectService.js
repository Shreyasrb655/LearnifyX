import api from './api';

export const subjectService = {
  getAll: () => api.get('/subjects').then((res) => res.data),
  getById: (id) => api.get(`/subjects/${id}`).then((res) => res.data),
  // Public signup lookup: { branch, semester, cycle? } -> [{ id, name, is_elective }]
  getBySelection: (params) => api.get('/subjects/by-selection', { params }).then((res) => res.data.data),
};
