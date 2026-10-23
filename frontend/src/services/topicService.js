import api from './api';

export const topicService = {
  getBySubject: (subjectId) => api.get(`/subjects/${subjectId}/topics`).then((res) => res.data),
  getById: (id) => api.get(`/topics/${id}`).then((res) => res.data),
  // Published lesson + the user's mastery for the topic; 404 when no lesson is published.
  getLesson: (id) => api.get(`/topics/${id}/lesson`).then((res) => res.data),
};
