import api from './api';

// All calls return the ApiResponse wrapper { success, data, message }.
export const steveService = {
  // Without a topicId Steve chats as a general study buddy (no lesson grounding).
  chat: (topicId, message, history = []) =>
    api.post('/steve/chat', { ...(topicId && { topic_id: topicId }), message, history }).then((res) => res.data),
  // What Steve knows about the student for this lesson's opener.
  brief: (topicId) => api.get('/steve/brief', { params: { topic_id: topicId } }).then((res) => res.data),
  hint: (questionId, message) =>
    api.post('/steve/hint', { question_id: questionId, ...(message && { message }) }).then((res) => res.data),
};
