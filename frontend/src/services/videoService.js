import api from './api';

// Phase 15: the server writes the knowledge in its why-lines rounded (54.7 -> "knowledge 55"), while
// every card shows it floored (54) so the number never contradicts its band (61.9 is Weak, so 61).
// Rewrite those numbers to the floored value, so a video's why-line says what the cards say.
function alignKnowledge(data) {
  const k = data?.learner?.knowledge;
  if (!k || k.source !== 'kt' || k.score == null) return data;
  const shown = Math.floor(Number(k.score));
  const said = Math.round(Number(k.score));
  if (shown === said) return data;
  const fix = (s) => (typeof s === 'string'
    ? s.replace(`knowledge ${said},`, `knowledge ${shown},`).replace(`: ${said} (`, `: ${shown} (`)
    : s);
  return {
    ...data,
    learner: { ...data.learner, knowledge: { ...k, reason: fix(k.reason) } },
    videos: (data.videos ?? []).map((v) => ({ ...v, whyLine: fix(v.whyLine) })),
  };
}

export const videoService = {
  forTopic: (topicId, limit) => api.get('/students/me/videos', { params: { topicId, limit } }).then((res) => (res.data?.data ? { ...res.data, data: alignKnowledge(res.data.data) } : res.data)),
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
