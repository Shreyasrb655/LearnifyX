import api from './api';

// All calls return the ApiResponse wrapper { success, data, message }.
export const kojiService = {
  chat: (topicId, message, history = []) =>
    api.post('/koji/chat', { topic_id: topicId, message, history }).then((res) => res.data),
  hint: (questionId, message) =>
    api.post('/koji/hint', { question_id: questionId, ...(message && { message }) }).then((res) => res.data),
};
