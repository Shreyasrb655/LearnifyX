import api from './api.js';

export const adminService = {
  // Dashboard
  getOverview: () => api.get('/admin/analytics/overview').then(res => res.data.data),
  getPerformance: () => api.get('/admin/analytics/performance').then(res => res.data.data),
  getTrends: () => api.get('/admin/analytics/trends').then(res => res.data.data),

  // Users / Students
  getStudents: (page = 1, limit = 10) => api.get(`/admin/students?page=${page}&limit=${limit}`).then(res => res.data.data),
  // logic-fixes 3.2: device lock
  getDeviceLock: () => api.get('/admin/device-lock').then(res => res.data.data),
  setDeviceLock: (enabled) => api.put('/admin/device-lock', { enabled }).then(res => res.data.data),
  resetDevice: (id) => api.post(`/admin/students/${id}/reset-device`).then(res => res.data.data),
  createStudent: (data) => api.post('/admin/students', data).then(res => res.data.data),
  deleteStudent: (id) => api.delete(`/admin/students/${id}`),

  // Subjects
  createSubject: (data) => api.post('/admin/subjects', data).then(res => res.data.data),
  updateSubject: (id, data) => api.put(`/admin/subjects/${id}`, data).then(res => res.data.data),
  deleteSubject: (id) => api.delete(`/admin/subjects/${id}`),

  // Topics
  getTopics: () => api.get('/admin/topics').then(res => res.data.data),
  createTopic: (data) => api.post('/admin/topics', data).then(res => res.data.data),
  updateTopic: (id, data) => api.put(`/admin/topics/${id}`, data).then(res => res.data.data),
  deleteTopic: (id) => api.delete(`/admin/topics/${id}`),

  // Resources
  getResources: (page = 1) => api.get(`/admin/resources?page=${page}`).then(res => res.data.data),
  createResource: (data) => api.post('/admin/resources', data).then(res => res.data.data),
  updateResource: (id, data) => api.put(`/admin/resources/${id}`, data).then(res => res.data.data),
  deleteResource: (id) => api.delete(`/admin/resources/${id}`),

  // Quizzes
  getQuizzes: () => api.get('/admin/quizzes').then(res => res.data.data),
  createQuiz: (data) => api.post('/admin/quizzes', data).then(res => res.data.data),
  updateQuiz: (id, data) => api.put(`/admin/quizzes/${id}`, data).then(res => res.data.data),
  deleteQuiz: (id) => api.delete(`/admin/quizzes/${id}`),

  // Questions
  getQuestions: (quizId) => api.get(quizId ? `/admin/questions?quizId=${quizId}` : '/admin/questions').then(res => res.data.data),
  createQuestion: (data) => api.post('/admin/questions', data).then(res => res.data.data),
  updateQuestion: (id, data) => api.put(`/admin/questions/${id}`, data).then(res => res.data.data),
  deleteQuestion: (id) => api.delete(`/admin/questions/${id}`)
};
