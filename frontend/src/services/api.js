import axios from 'axios';
import { API_BASE } from './apiBase';
import { EVALUATION_PATH, isGatedStudentPath } from '../components/evaluation/evaluationGatePaths';

const api = axios.create({
  baseURL: API_BASE,
});

api.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem('token');
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response && error.response.status === 401) {
      localStorage.removeItem('token');
      window.location.href = '/login';
    }
    // eval-gate: the route guard normally redirects first; this catches a learning page that got
    // past it (e.g. a stale status). Profile and Settings may see this 403 and just carry on.
    if (error.response?.status === 403 && error.response.data?.code === 'EVALUATION_REQUIRED'
      && isGatedStudentPath(window.location.pathname)) {
      window.location.assign(EVALUATION_PATH);
    }
    return Promise.reject(error);
  }
);

export default api;
