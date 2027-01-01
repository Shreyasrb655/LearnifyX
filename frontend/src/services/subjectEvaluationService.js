import api from './api';

// The new evaluation test, one per subject. The server has these addresses only when SUBJECT_EVALUATION is on.
const data = (p) => p.then((res) => res.data.data);
export const subjectEvaluationService = {
  overview: () => data(api.get('/subject-evaluation')),
  start: (subjectId) => data(api.post(`/subject-evaluation/subject/${subjectId}/start`)),
  // answered: how many answers this page knows of. An answer that is sent twice is counted once.
  answer: (id, answered, response) => data(api.post(`/subject-evaluation/${id}/answer`, { answered, response })),
  unsure: (id, answered) => data(api.post(`/subject-evaluation/${id}/answer`, { answered, unsure: true })),
  // answered: what the student saw when they confirmed it. If another tab has gone on since, the test does not end.
  finish: (id, answered) => data(api.post(`/subject-evaluation/${id}/finish`, { answered })),
  // { join: { level, name } | null, search: … }: where the story lessons start now.
  story: () => data(api.get('/subject-evaluation/story')),
};
