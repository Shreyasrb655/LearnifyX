import { Link } from 'react-router';
import { CalendarClock, CheckCircle2, Radio, Trophy } from 'lucide-react';
import { fmtCountdown, fmtTime, fmtWhen } from '../../services/classTestService';
import { topicVars } from '../scene/topicTheme';
import { liveState, useMyClassTests, useNow } from './useClassTests';

// class-tests: the dashboard's "Live test" card. Before the start a countdown, during the window a
// Join button (or Resume), after submitting when the result comes, then "See your result" for a day.
// Nothing shows when the student has no class tests.

const TONE = { live: 49, scheduled: 44, done: 43 }; // topicTheme palettes: red, ocean, green

export default function LiveTestCard() {
  const { tests, offset } = useMyClassTests();
  const now = useNow() + offset;
  if (!tests?.length) return null;
  const items = tests.map((t) => ({ ...t, state: liveState(t, now) }))
    .filter((t) => t.state !== 'cancelled' && !(t.state === 'finished' && !t.my_attempt));
  if (!items.length) return null;
  const rank = (t) => (t.state === 'live' && t.my_attempt?.status !== 'completed' ? 0 : t.state === 'scheduled' ? 1 : 2);
  items.sort((a, b) => rank(a) - rank(b) || new Date(a.starts_at) - new Date(b.starts_at));
  return (
    <section aria-label="Live tests" className="space-y-3" data-testid="live-test-cards">
      {items.slice(0, 3).map((t) => <Row key={t.id} t={t} now={now} />)}
    </section>
  );
}

function Row({ t, now }) {
  const mine = t.my_attempt;
  const done = mine?.status === 'completed';
  const live = t.state === 'live' && !done;
  const tone = live ? TONE.live : t.state === 'scheduled' ? TONE.scheduled : TONE.done;
  const startsIn = new Date(t.starts_at).getTime() - now;
  let line; let action = null;
  if (t.state === 'scheduled') {
    line = <>Starts in <span className="tabular-nums" data-testid="live-test-countdown">{fmtCountdown(startsIn)}</span> · {fmtWhen(t.starts_at)} · {t.duration_minutes} min</>;
    action = <span className="game-btn game-btn-light pointer-events-none w-full opacity-70 sm:w-auto" aria-disabled="true">Join opens at {fmtTime(t.starts_at)}</span>;
  } else if (live) {
    line = <>Live now · ends {fmtTime(t.ends_at)} · <span className="tabular-nums">{fmtCountdown(new Date(t.ends_at).getTime() - now)}</span> left</>;
    action = (
      <Link to={`/class-tests/${t.id}`} className="game-btn game-btn-light w-full sm:w-auto" data-testid="live-test-join" data-toast-avoid>
        <Radio className="h-5 w-5" aria-hidden="true" /> {mine ? 'Resume test' : 'Join test'}
      </Link>
    );
  } else if (done && (t.result_ready || t.state === 'finished')) {
    line = <>Your result is ready</>;
    action = (
      <Link to={`/class-tests/${t.id}`} className="game-btn game-btn-light w-full sm:w-auto" data-testid="live-test-result">
        <Trophy className="h-5 w-5" aria-hidden="true" /> See your result
      </Link>
    );
  } else if (done) {
    line = <>Submitted · your result comes at {fmtTime(t.ends_at)}</>;
  } else {
    line = <>Finished</>;
  }
  const Icon = live ? Radio : t.state === 'scheduled' ? CalendarClock : CheckCircle2;
  return (
    <article className="game-hero p-4 sm:p-5" style={topicVars(tone)}
      data-testid="live-test-card" data-class-test={t.id} data-state={live ? 'live' : t.state}>
      <div className="relative flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-start gap-3">
          <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-full bg-white/20 ${live ? 'motion-safe:animate-pulse' : ''}`} aria-hidden="true">
            <Icon className="h-5 w-5 text-white" />
          </span>
          <div className="min-w-0">
            <p className="text-xs font-extrabold uppercase tracking-widest text-white">{live ? 'Live test' : t.state === 'scheduled' ? 'Class test' : 'Class test result'}</p>
            <h2 className="text-lg font-black leading-tight text-white">{t.title}</h2>
            <p className="mt-0.5 text-sm font-semibold text-white">{t.subject_name} · {line}</p>
          </div>
        </div>
        {action}
      </div>
    </article>
  );
}

