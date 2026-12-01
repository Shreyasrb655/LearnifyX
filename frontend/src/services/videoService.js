import api from './api';

export const videoService = {
  forTopic: (topicId, limit) => api.get('/students/me/videos', { params: { topicId, limit } }).then((res) => res.data),
  check: (videoId) => api.get(`/students/me/videos/${videoId}/check`).then((res) => res.data),
  submitCheck: (videoId, answers) => api.post(`/students/me/videos/${videoId}/check`, { answers }).then((res) => res.data),
  feedback: (videoId, body) => api.post(`/students/me/videos/${videoId}/feedback`, body).then((res) => res.data),
  // admin
  adminTopics: () => api.get('/admin/videos').then((res) => res.data),
  adminTopic: (topicId) => api.get('/admin/videos', { params: { topicId } }).then((res) => res.data),
  adminSetApproved: (id, approved) => api.patch(`/admin/videos/${id}`, { approved }).then((res) => res.data),
  adminUpdate: (id, body) => api.patch(`/admin/videos/${id}`, body).then((res) => res.data),
  adminAdd: (body) => api.post('/admin/videos', body).then((res) => res.data),
  adminStudentVideos: (studentId) => api.get(`/admin/students/${studentId}/videos`).then((res) => res.data),
};
