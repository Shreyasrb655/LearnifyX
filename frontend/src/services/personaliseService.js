import api from './api';

// Phase 11: learner profile + approach choice for a topic's scene lesson (/api/personalise).
const base = (topicId) => `/personalise/topics/${topicId}`;
const API_BASE = import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000/api';

export const personaliseService = {
  start: (topicId, { revision = false } = {}) => api.post(`${base(topicId)}/start`, { revision }).then((r) => r.data.data),
  switchApproach: (topicId, approach) => api.put(`${base(topicId)}/approach`, { approach }).then((r) => r.data.data),
  mission: (topicId, event) => api.post(`${base(topicId)}/missions`, event).then((r) => r.data.data),
  misconception: (topicId, event) => api.post(`${base(topicId)}/misconceptions`, event).then((r) => r.data.data),
  profile: (topicId) => api.get(`${base(topicId)}/profile`).then((r) => r.data.data),
  adminStudent: (studentId) => api.get(`/personalise/admin/students/${studentId}`).then((r) => r.data.data),
  /** For leaving the page: a keepalive request that survives the unload. */
  missionOnUnload(topicId, event) {
    try {
      const token = localStorage.getItem('token');
      fetch(`${API_BASE}${base(topicId)}/missions`, {
        method: 'POST',
        keepalive: true,
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify(event),
      }).catch(() => {});
    } catch {
      /* not recorded */
    }
  },
};
