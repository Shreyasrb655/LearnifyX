import api from './api';
import { API_BASE } from './apiBase';
import { signedIn, someoneElse, stepQueue } from './stepQueue';

// Phase 11: learner profile + approach choice for a topic's scene lesson (/api/personalise).
const base = (topicId) => `/personalise/topics/${topicId}`;
const steps = stepQueue((topicId, event) => api.post(`${base(topicId)}/missions`, event));

/**
 * A lesson tab belongs to the student who opened it. With somebody else signed in now it sends nothing: it would count as theirs.
 * The lesson goes on as it does without a connection.
 */
const own = async (student, send) => {
  if (someoneElse(student)) throw new Error('Another student is signed in now');
  return (await send()).data.data;
};

export const personaliseService = {
  start: (student, topicId, { revision = false } = {}) => own(student, () => api.post(`${base(topicId)}/start`, { revision })),
  switchApproach: (student, topicId, approach) => own(student, () => api.put(`${base(topicId)}/approach`, { approach })),
  /** A finished step: kept in the browser until the server has it (stepQueue.js). Resolves when it was tried, never rejects. */
  mission: steps.add,
  sendWaitingSteps: steps.send,
  misconception: (student, topicId, event) => own(student, () => api.post(`${base(topicId)}/misconceptions`, event)),
  /** Asked after the steps that still wait, so the advice knows them. */
  next: (topicId) => steps.send(signedIn()).then(() => api.get(`${base(topicId)}/next`)).then((r) => r.data.data),
  profile: (topicId) => api.get(`${base(topicId)}/profile`).then((r) => r.data.data),
  adminStudent: (studentId) => api.get(`/personalise/admin/students/${studentId}`).then((r) => r.data.data),
  /** For leaving the page: a keepalive request that survives the unload. */
  missionOnUnload(student, topicId, event) {
    if (someoneElse(student)) return;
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
