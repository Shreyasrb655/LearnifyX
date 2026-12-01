import api from './api';

export const videoService = {
  forTopic: (topicId) => api.get('/students/me/videos', { params: { topicId } }).then((res) => res.data),
  feedback: (videoId, body) => api.post(`/students/me/videos/${videoId}/feedback`, body).then((res) => res.data),
};
