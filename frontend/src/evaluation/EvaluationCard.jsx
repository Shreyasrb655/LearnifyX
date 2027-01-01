import { Link } from 'react-router';
import { EVALUATION_PATH } from '../components/evaluation/evaluationGatePaths';

/** Dashboard: which evaluation tests are finished and which one is open. */
export default function EvaluationCard({ overview }) {
  if (!overview?.subjects.length) return null;
  return (
    <section className="game-card p-5" aria-labelledby="ev-card" data-testid="evaluation-card">
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1"><h2 id="ev-card" className="text-lg font-black text-text-main">Your evaluation tests</h2><Link to={EVALUATION_PATH} className="inline-flex min-h-11 items-center font-bold text-accent-ink underline underline-offset-4">{overview.subjects.every((s) => s.state === 'done') ? 'See your levels' : 'Open the tests'}</Link></div>
      <ul className="grid gap-x-8 gap-y-3 sm:grid-cols-2">
        {overview.subjects.map((s) => { const n = (l) => s.result?.topics.filter((t) => t.level === l).length; return <li key={s.id} className="text-sm text-text-muted"><b className="block text-base text-text-main">{s.name}</b>{s.result ? `${n('strong')} strong, ${n('average')} average, ${n('dont_know')} not known yet` : s.state === 'in_progress' ? 'Started, not finished' : `Not taken yet. At most ${s.max_questions} questions`}</li>; })}
      </ul>
    </section>
  );
}
