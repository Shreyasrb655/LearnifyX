import api from './api';

const data = (res) => res.data.data;

// Knowledge tracing (via the Node proxy to the ML service) and the admin monitoring hub.
export const knowledgeService = {
  // The signed-in student's own knowledge
  myState: () => api.get('/ml/kt/me/state').then(data),
  myTrajectory: (days = 42) => api.get(`/ml/kt/me/trajectory?days=${days}&points_per_day=4`).then(data),

  // Admin: any student, the cohort, the model
  studentState: (id) => api.get(`/ml/kt/students/${id}/state`).then(data),
  studentTrajectory: (id, days = 42) =>
    api.get(`/ml/kt/students/${id}/trajectory?days=${days}&points_per_day=4`).then(data),
  studentStats: (id) => api.get(`/admin/monitor/students/${id}`).then(data),
  cohort: (includeSynthetic = true) =>
    api.get(`/admin/monitor/cohort?include_synthetic=${includeSynthetic ? 1 : 0}`).then(data),
  metrics: () => api.get('/ml/kt/metrics').then(data),

  // Admin: at-risk early warning (#4) and its feature selection (#8)
  riskMetrics: () => api.get('/ml/atrisk/metrics').then(data),
  studentRisk: (id) => api.get(`/ml/atrisk/students/${id}`).then(data),

  // KNN learning-path recommendations (#14): the student's own, and any student / the evaluation (admin)
  myRecommendations: (limit = 5) => api.get(`/ml/reco/me?limit=${limit}`).then(data),
  studentRecommendations: (id, limit = 5) => api.get(`/ml/reco/student/${id}?limit=${limit}`).then(data),
  recoMetrics: () => api.get('/ml/reco/metrics').then(data),
};
