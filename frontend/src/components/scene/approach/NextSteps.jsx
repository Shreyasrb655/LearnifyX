import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { ArrowRight, Check, Circle, CircleDot, Target } from 'lucide-react';
import { personaliseService } from '../../../services/personaliseService';
import { STATE_LABEL, stepLink } from './nextStep';

/** The student's next idea in a topic, or null while it loads or when it cannot be had. after: a promise to wait for first. */
export function useNextStep(topicId, { after = null } = {}) {
  const [got, setGot] = useState(null);
  useEffect(() => {
    if (!topicId) return undefined;
    let alive = true;
    Promise.resolve(after?.()).catch(() => null).then(() => personaliseService.next(topicId))
      .then((data) => { if (alive) setGot(data); }).catch(() => {});
    return () => { alive = false; };
  }, [topicId, after]);
  return got && Number(got.topic_id) === Number(topicId) ? got : null;
}

const ICON = { shown: Check, practised: CircleDot, needs_work: Target, new: Circle };
const LOOK = {
  scene: { box: 'relative mt-6 rounded-2xl border-2 border-scene-line bg-scene-panel p-4', head: 'text-scene-ink', soft: 'text-scene-ink-soft', row: 'border-scene-line', mark: 'text-scene-accent-ink',
    go: 'scene-primary bg-scene-accent text-scene-on-accent' },
  page: { box: 'rounded-2xl border border-card-border bg-card-bg p-6', head: 'text-text-main', soft: 'text-text-muted', row: 'border-card-border', mark: 'text-accent-ink',
    go: 'bg-sage-accent text-btn-primary-text hover:bg-sage-accent/90' },
};

/** "What to do next": one idea, why, and where the student stands with each idea of the topic. Shows nothing if it cannot load. */
export default function NextSteps({ topicId, after = null, tone = 'page' }) {
  const data = useNextStep(topicId, { after });
  if (!data?.ideas.length || data.next.kind === 'start') return null;
  const c = LOOK[tone]; const go = stepLink(data);
  return (
    <section className={c.box} data-testid="next-steps" data-kind={data.next.kind} data-idea={data.next.idea ?? ''} aria-labelledby="next-steps-h">
      <h3 id="next-steps-h" className={`text-lg font-bold ${c.head}`}>What to do next</h3>
      <p className={`mt-1 text-sm ${c.head}`} data-testid="next-reason">{data.next.reason}</p>
      {go && (
        <Link to={go.to} data-testid="next-go" className={`mt-3 inline-flex min-h-11 items-center gap-2 rounded-full px-5 py-2.5 font-semibold ${c.go}`}>
          {go.label} <ArrowRight className="h-4 w-4 shrink-0" />
        </Link>
      )}
      <ul className="mt-4 grid gap-2 sm:grid-cols-2">
        {data.ideas.map((x) => {
          const Icon = ICON[x.state];
          return (
            <li key={x.id} data-testid={`idea-${x.id}`} data-state={x.state} className={`flex items-start gap-2 rounded-xl border px-3 py-2 ${c.row}`}>
              <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${c.mark}`} aria-hidden="true" />
              <span className="min-w-0">
                <span className={`block text-sm font-semibold ${c.head}`}>{x.title}</span>
                <span className={`block text-xs ${c.soft}`}>{STATE_LABEL[x.state]}</span>
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
