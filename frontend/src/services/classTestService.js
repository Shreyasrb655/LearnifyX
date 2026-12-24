import api from './api';
import { fmtIstWhen, fmtIstTime } from '../utils/ist';

// class-tests: teacher-hosted live tests. All calls return the ApiResponse wrapper { success, data, message }.
export const classTestAdmin = {
  list: () => api.get('/admin/class-tests').then((res) => res.data),
  options: () => api.get('/admin/class-tests/options').then((res) => res.data),
  questions: (subjectId) => api.get('/admin/class-tests/questions', { params: { subject_id: subjectId } }).then((res) => res.data),
  get: (id) => api.get(`/admin/class-tests/${id}`).then((res) => res.data),
  create: (body) => api.post('/admin/class-tests', body).then((res) => res.data),
  update: (id, body) => api.put(`/admin/class-tests/${id}`, body).then((res) => res.data),
  cancel: (id) => api.post(`/admin/class-tests/${id}/cancel`).then((res) => res.data),
  results: (id) => api.get(`/admin/class-tests/${id}/results`).then((res) => res.data),
  trace: (id, attemptId) => api.get(`/admin/class-tests/${id}/attempts/${attemptId}/trace`).then((res) => res.data),
  /** Downloads the results CSV (the API needs the token, so it is fetched, then saved). */
  downloadCsv: async (id) => {
    const res = await api.get(`/admin/class-tests/${id}/results.csv`, { responseType: 'blob' });
    const name = /filename="([^"]+)"/.exec(res.headers['content-disposition'] ?? '')?.[1] ?? `class-test-${id}.csv`;
    const url = URL.createObjectURL(res.data);
    const a = Object.assign(document.createElement('a'), { href: url, download: name });
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return name;
  },
};

export const classTestStudent = {
  mine: () => api.get('/class-tests/mine').then((res) => res.data),
  get: (id) => api.get(`/class-tests/${id}`).then((res) => res.data),
  join: (id, opening) => api.post(`/class-tests/${id}/join`, opening).then((res) => res.data),
  result: (id) => api.get(`/class-tests/${id}/result`).then((res) => res.data),
};

/** "Thu 10 Dec, 14:30 IST": always India time (logic-fixes 3.5). */
export const fmtWhen = fmtIstWhen;
export const fmtTime = (d) => fmtIstTime(d);

/** "2 d 3 h", "1 h 05 min", "4:09" (under an hour: m:ss). */
export function fmtCountdown(ms) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  const d = Math.floor(s / 86400); const h = Math.floor((s % 86400) / 3600); const m = Math.floor((s % 3600) / 60); const sec = s % 60;
  if (d) return `${d} d ${h} h`;
  if (h) return `${h} h ${String(m).padStart(2, '0')} min`;
  return `${m}:${String(sec).padStart(2, '0')}`;
}
