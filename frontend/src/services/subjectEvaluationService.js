import api from './api';

// The new evaluation test, one per subject. The server has these addresses only when SUBJECT_EVALUATION is on.
const data = (p) => p.then((res) => res.data.data);
export const subjectEvaluationService = {
  overview: () => data(api.get('/subject-evaluation')),
  start: (subjectId) => data(api.post(`/subject-evaluation/subject/${subjectId}/start`)),
  // answered: how many answers this page knows of. An answer that is sent twice is counted once.
  answer: (id, answered, response) => data(api.post(`/subject-evaluation/${id}/answer`, { answered, response })),
  unsure: (id, answered) => data(api.post(`/subject-evaluation/${id}/answer`, { answered, unsure: true })),
  finish: (id) => data(api.post(`/subject-evaluation/${id}/finish`)),
};
