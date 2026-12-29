import api from './api';
import { API_BASE } from './apiBase';
import { currentToken, someoneElse, userOf, withToken } from './session.js';
import { stepQueue } from './stepQueue.js';

// Phase 11: learner profile + approach choice for a topic's scene lesson (/api/personalise).
const base = (topicId) => `/personalise/topics/${topicId}`;
const steps = stepQueue((topicId, event, token) => api.post(`${base(topicId)}/missions`, event, withToken(token)));

/**
 * A lesson tab belongs to the student who opened it. With somebody else signed in now it sends nothing: it would count as theirs.
 * The lesson goes on as it does without a connection. The login is looked at once, and that one goes out.
 */
const own = async (student, send) => {
  const token = currentToken();
  if (someoneElse(student, token)) throw new Error('Another student is signed in now');
  return (await send(withToken(token))).data.data;
};

export const personaliseService = {
  start: (student, topicId, { revision = false } = {}) => own(student, (as) => api.post(`${base(topicId)}/start`, { revision }, as)),
  switchApproach: (student, topicId, approach) => own(student, (as) => api.put(`${base(topicId)}/approach`, { approach }, as)),
  /** A finished step: kept in the browser until the server has it (stepQueue.js). Resolves when it was tried, never rejects. */
  mission: steps.add,
  sendWaitingSteps: steps.send,
  misconception: (student, topicId, event) => own(student, (as) => api.post(`${base(topicId)}/misconceptions`, event, as)),
  /** Asked after the steps that still wait, so the advice knows them. */
  next: (topicId) => steps.send(userOf(currentToken())).then(() => api.get(`${base(topicId)}/next`)).then((r) => r.data.data),
  profile: (topicId) => api.get(`${base(topicId)}/profile`).then((r) => r.data.data),
  adminStudent: (studentId) => api.get(`/personalise/admin/students/${studentId}`).then((r) => r.data.data),
  /** For leaving the page: a keepalive request that survives the unload. */
  missionOnUnload(student, topicId, event) {
    const token = currentToken();
    if (someoneElse(student, token)) return;
    try {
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
