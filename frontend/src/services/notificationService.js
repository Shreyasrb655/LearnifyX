import api from './api';

// class-tests Part 3: the bell and admin announcements.
export const notificationService = {
  list: () => api.get('/notifications').then((res) => res.data),
  read: (id) => api.post(`/notifications/${id}/read`).then((res) => res.data),
  readAll: () => api.post('/notifications/read-all').then((res) => res.data),
};

export const announcementService = {
  list: () => api.get('/admin/announcements').then((res) => res.data),
  send: (body) => api.post('/admin/announcements', body).then((res) => res.data),
};
