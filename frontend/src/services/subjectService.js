import api from './api';

export const subjectService = {
  getAll: () => api.get('/subjects').then((res) => res.data),
  getById: (id) => api.get(`/subjects/${id}`).then((res) => res.data),
  // { branch, semester, subjects: [{ id, name, is_elective, topics: [{ id, name, has_lesson, question_count }] }] }
  getMine: () => api.get('/subjects/mine').then((res) => res.data.data),
  // { id, name, description, topics: [...same topic shape as getMine] }
  getTopics: (id) => api.get(`/subjects/${id}/topics`).then((res) => res.data.data),
  // Public signup lookup: { branch, semester, cycle? } -> [{ id, name, is_elective }]
  getBySelection: (params) => api.get('/subjects/by-selection', { params }).then((res) => res.data.data),
};
