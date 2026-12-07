import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle, Bell, BellOff, CheckCircle2, Clock, EyeOff, Hourglass, Loader2, MousePointerClick, Plus, Radio, Square, Wifi, WifiOff,
} from 'lucide-react';
import { liveTestService } from '../../services/liveTestService';
import { openSocket, request } from '../../services/socket';
import { formatSeconds } from '../../hooks/useElapsedTimer';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { useToast } from '../../components/ui/Toast';
import { Kpi } from '../../components/admin/monitor/MonitorUI';

/**
 * Phase 13 C: admin "Live tests". One live card per student in a monitored test (the evaluation and
 * topic visual tests). The REST call restores the view after a reload (events are persisted); every
 * new event arrives over Socket.IO as a fresh card. Focus lost plays a short tone (can be muted) and
 * flashes the card. Add time and End test are logged as events with the admin as actor.
 */

const SOUND_KEY = 'learnifyx.liveTests.sound';
const FLASH_MS = 6000;

const EVENT_LABEL = {
  started: 'Started the test',
  resumed: 'Reopened the test',
  connected: 'Connected',
  reconnected: 'Reconnected',
  disconnected: 'Disconnected',
  answered: 'Answered',
  focus_lost: 'Left the test window',
  focus_regained: 'Came back to the test',
  idle: 'Idle for 2 minutes',
  active: 'Active again',
  time_added: 'Time added',
  ended_by_admin: 'Ended by an admin',
  submitted: 'Submitted',
};

const ALERT = {
  focus_lost: { label: 'Focus lost', icon: EyeOff, cls: 'bg-red-100 text-red-700 dark:bg-red-500/20 dark:text-red-300' },
  idle: { label: 'Idle 2 min+', icon: Hourglass, cls: 'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300' },
  disconnected: { label: 'Offline', icon: WifiOff, cls: 'bg-slate-200 text-slate-700 dark:bg-slate-600/60 dark:text-slate-200' },
  time_up: { label: 'Time up', icon: Clock, cls: 'bg-red-100 text-red-700 dark:bg-red-500/20 dark:text-red-300' },
};

const STATUS = {
  in_progress: { label: 'In test', cls: 'bg-brand-50 text-brand-700 dark:bg-brand-500/15 dark:text-brand-300' },
  submitted: { label: 'Submitted', cls: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300' },
  ended: { label: 'Ended by admin', cls: 'bg-slate-100 text-slate-700 dark:bg-slate-700 dark:text-slate-200' },
};

function eventText(e) {
  const p = e.payload ?? {};
  const base = EVENT_LABEL[e.type] ?? e.type;
  if (e.type === 'answered') return `${base} Q${(p.index ?? 0) + 1} (${p.answered}/${p.of} answered, ${p.running_correct} right so far)`;
  if (e.type === 'focus_lost') return `${base}${p.via === 'visibility' ? ' (switched tab or app)' : ' (window lost focus)'}`;
  if (e.type === 'time_added') return `${base}: +${p.minutes} min by ${p.by}`;
  if (e.type === 'ended_by_admin') return `${base} (${p.by}), score ${p.score_pct}%`;
  if (e.type === 'submitted') return `${base}, score ${p.score_pct ?? '-'}%`;
  return base;
}

// Score as a % of the whole test (partial credit, same formula as the grader), so live and final agree.
const fmtPct = (v) => `${Math.round(Number(v ?? 0) * 10) / 10}%`;

const timeOf = (at) => new Date(at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });

/** A short two-tone beep, made on the fly (no audio file). */
function beep() {
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    const ctx = new Ctx();
    [880, 660].forEach((f, i) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, ctx.currentTime + i * 0.18);
      g.gain.exponentialRampToValueAtTime(0.25, ctx.currentTime + i * 0.18 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + i * 0.18 + 0.16);
      o.connect(g).connect(ctx.destination);
      o.start(ctx.currentTime + i * 0.18);
      o.stop(ctx.currentTime + i * 0.18 + 0.17);
    });
    setTimeout(() => ctx.close(), 800);
  } catch { /* no audio available */ }
}

function LiveCard({ card, now, flashing, onAddTime, onEnd, busy }) {
  const running = card.status === 'in_progress';
  const left = card.ends_at ? Math.max(0, Math.round((new Date(card.ends_at).getTime() - now) / 1000)) : null;
  const st = STATUS[card.status] ?? STATUS.in_progress;
  const s = card.live_score;
  const alertRing = running && card.alerts.includes('focus_lost');
  return (
    <article data-testid="live-card" data-attempt={card.attempt_id} data-status={card.status} data-alerts={card.alerts.join(' ')}
      data-flashing={flashing ? 'true' : 'false'}
      className={`relative flex min-w-0 flex-col rounded-2xl border bg-white p-4 sm:p-5 transition-shadow dark:bg-slate-800 ${
        alertRing ? 'border-red-400 ring-2 ring-red-400/60 dark:border-red-500' : 'border-slate-200 dark:border-slate-700'} ${flashing ? 'live-flash' : ''}`}>
      <header className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="truncate text-base font-bold text-slate-900 dark:text-white" title={card.student.email}>{card.student.name}</h3>
          <p className="truncate text-sm text-slate-500 dark:text-slate-400" title={card.test}>{card.test}</p>
          <p className="truncate text-xs text-slate-400 dark:text-slate-500">{card.subjects.join(' · ')}</p>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1.5">
          <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${st.cls}`}>{st.label}</span>
          {running && (
            <span className={`inline-flex items-center gap-1 text-xs font-medium ${card.connected ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-400'}`} data-testid="live-connection">
              {card.connected ? <Wifi className="h-3.5 w-3.5" /> : <WifiOff className="h-3.5 w-3.5" />} {card.connected ? 'Online' : 'Offline'}
            </span>
          )}
        </div>
      </header>

      <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 text-sm sm:grid-cols-4">
        <div>
          <dt className="text-xs text-slate-500 dark:text-slate-400">Question</dt>
          <dd className="font-semibold tabular-nums text-slate-900 dark:text-white" data-testid="live-question">{card.question.index + 1} of {card.question.of}</dd>
        </div>
        <div>
          <dt className="text-xs text-slate-500 dark:text-slate-400">Answered</dt>
          <dd className="font-semibold tabular-nums text-slate-900 dark:text-white" data-testid="live-answered">{card.answered} / {card.question.of}</dd>
        </div>
        <div>
          <dt className="text-xs text-slate-500 dark:text-slate-400">{running ? 'Time left' : 'Finished'}</dt>
          <dd className={`font-semibold tabular-nums ${running && left !== null && left <= 120 ? 'text-red-600 dark:text-red-400' : 'text-slate-900 dark:text-white'}`} data-testid="live-time-left">
            {running ? (left === null ? 'Untimed' : formatSeconds(left)) : timeOf(card.completed_at)}
          </dd>
        </div>
        <div>
          <dt className="text-xs text-slate-500 dark:text-slate-400">{running ? 'Live score' : 'Final score'}</dt>
          <dd className="font-semibold tabular-nums text-slate-900 dark:text-white" data-testid="live-score">
            {`${fmtPct(running ? s.pct_of_total : (card.final_score ?? s.pct_of_total))} · ${s.correct} right`}
          </dd>
        </div>
      </dl>

      <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-700" aria-hidden="true">
        <div className="h-full rounded-full bg-brand-500 transition-all" style={{ width: `${(100 * card.answered) / Math.max(1, card.question.of)}%` }} />
      </div>

      <div className="mt-3 flex min-h-[1.75rem] flex-wrap gap-1.5" data-testid="live-alerts">
        {card.alerts.map((a) => {
          const A = ALERT[a];
          if (!A) return null;
          return (
            <span key={a} className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold ${A.cls}`}>
              <A.icon className="h-3.5 w-3.5" /> {A.label}
            </span>
          );
        })}
        {card.focus_lost_count > 0 && (
          <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600 dark:bg-slate-700 dark:text-slate-300">
            Left the window {card.focus_lost_count}x
          </span>
        )}
        {running && !card.alerts.length && (
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
            <CheckCircle2 className="h-3.5 w-3.5" /> No alerts
          </span>
        )}
      </div>

      <ol className="mt-3 flex-1 space-y-1 border-t border-slate-100 pt-3 text-xs dark:border-slate-700" aria-label="Recent events" data-testid="live-events">
        {card.events.slice(0, 5).map((e) => (
          <li key={e.id} className="flex gap-2 text-slate-600 dark:text-slate-300">
            <span className="shrink-0 tabular-nums text-slate-400">{timeOf(e.at)}</span>
            <span className={`min-w-0 break-words ${['focus_lost', 'disconnected', 'idle'].includes(e.type) ? 'font-semibold text-red-600 dark:text-red-400' : ''}`}>{eventText(e)}</span>
          </li>
        ))}
      </ol>

      {running && (
        <div className="mt-4 flex flex-wrap gap-2">
          {card.time_limit_seconds !== null && [5, 10].map((m) => (
            <button key={m} type="button" disabled={busy} onClick={() => onAddTime(card, m)} data-testid={`add-time-${m}`}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-600 dark:text-slate-200 dark:hover:bg-slate-700">
              <Plus className="h-4 w-4" /> {m} min
            </button>
          ))}
          <button type="button" disabled={busy} onClick={() => onEnd(card)} data-testid="end-test"
            className="ml-auto inline-flex items-center gap-1 rounded-lg bg-red-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-50">
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Square className="h-4 w-4" />} End test
          </button>
        </div>
      )}
    </article>
  );
}

export default function LiveTestsPage() {
  const [cards, setCards] = useState(new Map());
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState('');
  const [linked, setLinked] = useState(false);
  const [subject, setSubject] = useState('all');
  const [showFinished, setShowFinished] = useState(true);
  const [sound, setSound] = useState(() => localStorage.getItem(SOUND_KEY) !== 'off');
  const [flash, setFlash] = useState({});
  const [now, setNow] = useState(() => Date.now());
  const [busy, setBusy] = useState(null);
  const [ending, setEnding] = useState(null);
  const [offset, setOffset] = useState(0); // server clock - this clock
  const soundRef = useRef(sound);
  const { addToast } = useToast();

  useEffect(() => { soundRef.current = sound; localStorage.setItem(SOUND_KEY, sound ? 'on' : 'off'); }, [sound]);
  useEffect(() => { const id = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(id); }, []);

  const replaceAll = useCallback((list) => setCards(new Map(list.map((c) => [c.attempt_id, c]))), []);

  // Restore the live view (events are persisted), then follow it over the socket.
  useEffect(() => {
    let alive = true;
    liveTestService.list()
      .then((res) => {
        if (!alive) return;
        setOffset(new Date(res.data.server_time).getTime() - Date.now());
        replaceAll(res.data.cards);
        setLoaded(true);
      })
      .catch(() => { if (alive) { setError('Could not load live tests.'); setLoaded(true); } });

    const socket = openSocket();
    socket.on('connect', async () => {
      const res = await request(socket, 'monitor:join');
      if (!alive) return;
      setLinked(Boolean(res?.ok));
      if (res?.ok) replaceAll(res.cards);
    });
    socket.on('disconnect', () => setLinked(false));
    socket.on('live:card', ({ card, cause }) => {
      setCards((prev) => new Map(prev).set(card.attempt_id, card));
      if (cause?.type === 'focus_lost') {
        setFlash((f) => ({ ...f, [card.attempt_id]: Date.now() }));
        if (soundRef.current) beep();
      }
    });
    return () => { alive = false; socket.disconnect(); };
  }, [replaceAll]);

  const serverNow = now + offset;
  const all = useMemo(() => [...cards.values()], [cards]);
  const subjects = useMemo(() => [...new Set(all.flatMap((c) => c.subjects))].sort(), [all]);
  const shown = all
    .filter((c) => subject === 'all' || c.subjects.includes(subject))
    .filter((c) => showFinished || c.status === 'in_progress')
    .sort((a, b) => (a.status === 'in_progress' ? 0 : 1) - (b.status === 'in_progress' ? 0 : 1)
      || b.alerts.length - a.alerts.length || new Date(b.started_at) - new Date(a.started_at));
  const running = all.filter((c) => c.status === 'in_progress');
  const focusOut = running.filter((c) => c.alerts.includes('focus_lost')).length;
  const withAlerts = running.filter((c) => c.alerts.length).length;

  const addTime = async (card, minutes) => {
    setBusy(card.attempt_id);
    try {
      const res = await liveTestService.addTime(card.attempt_id, minutes);
      setCards((prev) => new Map(prev).set(res.data.attempt_id, res.data));
      addToast({ type: 'success', title: `+${minutes} min`, message: `${card.student.name} now has more time.` });
    } catch (err) {
      addToast({ type: 'error', title: 'Could not add time', message: err.response?.data?.message ?? 'Try again.' });
    } finally { setBusy(null); }
  };

  const endTest = async () => {
    const card = ending;
    setEnding(null);
    setBusy(card.attempt_id);
    try {
      const res = await liveTestService.end(card.attempt_id);
      setCards((prev) => new Map(prev).set(res.data.attempt_id, res.data));
      addToast({ type: 'success', title: 'Test ended', message: `${card.student.name}'s answers so far were submitted.` });
    } catch (err) {
      addToast({ type: 'error', title: 'Could not end the test', message: err.response?.data?.message ?? 'Try again.' });
    } finally { setBusy(null); }
  };

  return (
    <div className="space-y-6" data-testid="live-tests-page">
      <style>{`@keyframes liveFlash { 0%,100% { box-shadow: 0 0 0 0 rgba(239,68,68,0); } 50% { box-shadow: 0 0 0 6px rgba(239,68,68,.45); } }
        .live-flash { animation: liveFlash .9s ease-in-out 4; }
        @media (prefers-reduced-motion: reduce) { .live-flash { animation: none; } }`}</style>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold text-slate-900 dark:text-white">
            <Radio className="h-6 w-6 text-red-500" /> Live tests
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Students taking the evaluation or a topic visual test, updated as it happens.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <span className={`inline-flex items-center gap-1.5 text-sm font-medium ${linked ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-400'}`} data-testid="live-link">
            <span className={`h-2 w-2 rounded-full ${linked ? 'bg-emerald-500 animate-pulse' : 'bg-slate-400'}`} /> {linked ? 'Live' : 'Connecting…'}
          </span>
          <button type="button" onClick={() => setSound((v) => !v)} aria-pressed={sound} data-testid="sound-toggle"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-600 dark:text-slate-200 dark:hover:bg-slate-700">
            {sound ? <Bell className="h-4 w-4" /> : <BellOff className="h-4 w-4" />} Sound {sound ? 'on' : 'off'}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Kpi label="In a test now" value={running.length} icon={MousePointerClick} />
        <Kpi label="Focus lost now" value={focusOut} icon={EyeOff} accent="red" />
        <Kpi label="With any alert" value={withAlerts} icon={AlertTriangle} accent="violet" />
        <Kpi label="Finished (last 30 min)" value={all.length - running.length} icon={CheckCircle2} accent="cyan" />
      </div>

      <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Filter by subject">
        {['all', ...subjects].map((s) => (
          <button key={s} type="button" onClick={() => setSubject(s)} aria-pressed={subject === s} data-subject-filter={s}
            className={`rounded-full px-3 py-1.5 text-sm font-medium ${subject === s
              ? 'bg-brand-600 text-white' : 'border border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-600 dark:text-slate-300 dark:hover:bg-slate-700'}`}>
            {s === 'all' ? 'All subjects' : s}
          </button>
        ))}
        <label className="ml-auto inline-flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300">
          <input type="checkbox" checked={showFinished} onChange={(e) => setShowFinished(e.target.checked)} /> Show finished
        </label>
      </div>

      {error && <p className="text-sm text-red-600" role="alert">{error}</p>}
      {!loaded ? (
        <div className="flex items-center gap-2 text-slate-500"><Loader2 className="h-4 w-4 animate-spin" /> Loading live tests…</div>
      ) : shown.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 p-10 text-center text-slate-500 dark:border-slate-600 dark:text-slate-400" data-testid="live-empty">
          No one is taking a monitored test right now. Cards appear here the moment a student starts one.
        </div>
      ) : (
        <div className="grid grid-cols-[minmax(0,1fr)] gap-4 md:grid-cols-2 2xl:grid-cols-3" data-testid="live-grid">
          {shown.map((c) => (
            <LiveCard key={c.attempt_id} card={c} now={serverNow} busy={busy === c.attempt_id}
              flashing={Boolean(flash[c.attempt_id] && now - flash[c.attempt_id] < FLASH_MS)}
              onAddTime={addTime} onEnd={setEnding} />
          ))}
        </div>
      )}

      <ConfirmDialog isOpen={Boolean(ending)} onClose={() => setEnding(null)} onConfirm={endTest}
        title="End this test?"
        message={ending ? `${ending.student.name}'s test (${ending.test}) ends now and the answers given so far are submitted and graded. This is logged.` : ''}
        confirmText="End test" />
    </div>
  );
}
