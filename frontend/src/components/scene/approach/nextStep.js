// What the server's next idea (GET /personalise/topics/:id/next, conceptRules.js) means on the screen. Pure.

/** Where to go for it and what the button says; null when there is nothing to press (start, or all shown). in_test: false = the topic test has no task on it. */
export function stepLink({ topic_id: id, has_test: hasTest, next } = {}) {
  if (next?.kind === 'practise') return { to: `/topics/${id}?chapter=${next.idea}`, label: `Practise: ${next.title}` };
  if (next?.kind === 'learn') return { to: `/topics/${id}?chapter=${next.idea}`, label: `Learn: ${next.title}` };
  if (next?.kind === 'check') return hasTest && next.in_test !== false ? { to: `/assessments/topic/${id}`, label: 'Take the topic test' } : { to: `/topics/${id}?check=1`, label: 'Check yourself' };
  return null;
}

export const STATE_LABEL = { shown: 'Shown without help', practised: 'Practised, not checked yet', needs_work: 'Practise this', new: 'Not started' };
