import api from './api';

// Phase 13 C: the admin "Live tests" page (REST restores the view; updates arrive over Socket.IO).
export const liveTestService = {
  list: () => api.get('/admin/live-tests').then((res) => res.data),
  addTime: (attemptId, minutes) => api.post(`/admin/live-tests/${attemptId}/add-time`, { minutes }).then((res) => res.data),
  resetWarnings: (attemptId) => api.post(`/admin/live-tests/${attemptId}/reset-warnings`).then((res) => res.data),
  // logic-fixes 3.4: { body, attempt_id } or { body, class_test_id }.
  message: (payload) => api.post('/admin/live-tests/messages', payload).then((res) => res.data),
  end: (attemptId) => api.post(`/admin/live-tests/${attemptId}/end`).then((res) => res.data),
};
