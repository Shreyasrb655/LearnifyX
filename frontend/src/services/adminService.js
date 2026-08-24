import api from './api';

export const adminService = {
  // Students
  getStudents: () => api.get('/admin/students').then((res) => res.data),
  getStudentById: (id) => api.get(`/admin/students/${id}`).then((res) => res.data),
  createStudent: (data) => api.post('/admin/students', data).then((res) => res.data),
  updateStudent: (id, data) => api.put(`/admin/students/${id}`, data).then((res) => res.data),
  deleteStudent: (id) => api.delete(`/admin/students/${id}`).then((res) => res.data),

  // Subjects
  getSubjects: () => api.get('/admin/subjects').then((res) => res.data),
  createSubject: (data) => api.post('/admin/subjects', data).then((res) => res.data),
  updateSubject: (id, data) => api.put(`/admin/subjects/${id}`, data).then((res) => res.data),
  deleteSubject: (id) => api.delete(`/admin/subjects/${id}`).then((res) => res.data),

  // Topics
  getTopics: (subjectId) => api.get(`/admin/subjects/${subjectId}/topics`).then((res) => res.data),
  createTopic: (subjectId, data) => api.post(`/admin/subjects/${subjectId}/topics`, data).then((res) => res.data),
  updateTopic: (id, data) => api.put(`/admin/topics/${id}`, data).then((res) => res.data),
  deleteTopic: (id) => api.delete(`/admin/topics/${id}`).then((res) => res.data),

  // Resources
  getResources: (topicId) => api.get(`/admin/topics/${topicId}/resources`).then((res) => res.data),
  createResource: (topicId, data) => api.post(`/admin/topics/${topicId}/resources`, data).then((res) => res.data),
  updateResource: (id, data) => api.put(`/admin/resources/${id}`, data).then((res) => res.data),
  deleteResource: (id) => api.delete(`/admin/resources/${id}`).then((res) => res.data),

  // Quizzes
  getQuizzes: (topicId) => api.get(`/admin/topics/${topicId}/quizzes`).then((res) => res.data),
  createQuiz: (topicId, data) => api.post(`/admin/topics/${topicId}/quizzes`, data).then((res) => res.data),
  updateQuiz: (id, data) => api.put(`/admin/quizzes/${id}`, data).then((res) => res.data),
  deleteQuiz: (id) => api.delete(`/admin/quizzes/${id}`).then((res) => res.data),

  // Questions
  getQuestions: (quizId) => api.get(`/admin/quizzes/${quizId}/questions`).then((res) => res.data),
  createQuestion: (quizId, data) => api.post(`/admin/quizzes/${quizId}/questions`, data).then((res) => res.data),
  updateQuestion: (id, data) => api.put(`/admin/questions/${id}`, data).then((res) => res.data),
  deleteQuestion: (id) => api.delete(`/admin/questions/${id}`).then((res) => res.data),

  // Analytics
  getAnalyticsOverview: () => api.get('/admin/analytics/overview').then((res) => res.data),
};
