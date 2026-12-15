import { fmtIstTime } from '../../utils/ist';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';
import {
  AlertTriangle, Bell, BellOff, CheckCircle2, Clock, EyeOff, Hourglass, Loader2, MonitorSmartphone, MousePointerClick, Plus, Radio, RotateCcw, Send, Square, Wifi, WifiOff,
} from 'lucide-react';
import { liveTestService } from '../../services/liveTestService';
import { openSocket, request } from '../../services/socket';
import { formatSeconds } from '../../hooks/useElapsedTimer';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { useToast } from '../../components/ui/Toast';
import { Kpi } from '../../components/admin/monitor/MonitorUI';
import { makeLiveCards } from './liveCards';
import { PageHero } from '../../components/admin/AdminGame';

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
  time_up: 'Time up: submitted by the server',
  tab_switch: 'Left the test window',
  auto_submitted: 'Auto-submitted',
  warnings_reset: 'Warnings reset',
};

const ALERT = {
  focus_lost: { label: 'Focus lost', icon: EyeOff, cls: 'bg-red-100 text-red-700 dark:bg-red-500/20 dark:text-red-300' },
  idle: { label: 'Idle 2 min+', icon: Hourglass, cls: 'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300' },
  disconnected: { label: 'Disconnected', icon: WifiOff, cls: 'bg-slate-200 text-slate-700 dark:bg-slate-600/60 dark:text-slate-200' },
  time_up: { label: 'Time up', icon: Clock, cls: 'bg-red-100 text-red-700 dark:bg-red-500/20 dark:text-red-300' },
};

const STATUS = {
  in_progress: { label: 'In test', cls: 'bg-brand-50 text-brand-700 dark:bg-brand-500/15 dark:text-brand-300' },
  submitted: { label: 'Submitted', cls: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300' },
  ended: { label: 'Ended by admin', cls: 'bg-slate-100 text-slate-700 dark:bg-slate-700 dark:text-slate-200' },
  time_up: { label: 'Time up', cls: 'bg-slate-100 text-slate-700 dark:bg-slate-700 dark:text-slate-200' },
  auto_submitted: { label: 'Auto-submitted (left window)', cls: 'bg-red-100 text-red-700 dark:bg-red-500/20 dark:text-red-300' },
  // decision 3: submitted more than 2 minutes after the timer ended (evaluation / topic test)
  late: { label: 'Late', cls: 'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-200' },
};

const lateText = (s) => (s >= 3600 ? `${Math.floor(s / 3600)} h ${Math.round((s % 3600) / 60)} min` : `${Math.max(1, Math.round(s / 60))} min`);

// Final pass A5: with partial marks, "0 right" next to a non-zero score was confusing.
const rightText = (full, partly) => `${full ?? 0} fully right${partly ? `, ${partly} partly right` : ''}`;

function eventText(e) {
  const p = e.payload ?? {};
  const base = EVENT_LABEL[e.type] ?? e.type;
  if (e.type === 'answered') return `${base} Q${(p.index ?? 0) + 1} (${p.answered}/${p.of} answered, ${rightText(p.running_correct, p.running_partly)} so far)`;
  if (e.type === 'focus_lost') return `${base}${p.via === 'visibility' ? ' (switched tab or app)' : ' (window lost focus)'}`;
  if (e.type === 'time_added') return `${base}: +${p.minutes} min by ${p.by}`;
  if (e.type === 'ended_by_admin') return `${base} (${p.by}), score ${p.score_pct}%`;
  if (e.type === 'submitted') return `${p.late ? `Submitted late (${lateText(p.late_by_seconds)} after the time ran out)` : base}, score ${p.score_pct ?? '-'}%`;
  if (e.type === 'tab_switch') return `${base} for ${p.seconds}s: warning ${p.count} of ${p.of}`;
  if (e.type === 'auto_submitted') return `${base} (left ${p.count} times), score ${p.score_pct ?? '-'}%`;
  if (e.type === 'warnings_reset') return `${base} by ${p.by} (was ${p.from})`;
  return base;
}

// Score as a % of the whole test (partial credit, same formula as the grader), so live and final agree.
const fmtPct = (v) => `${Math.round(Number(v ?? 0) * 10) / 10}%`;

const timeOf = (at) => fmtIstTime(at, true);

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

/** "just now", "40 s ago", "3 min ago". */
function ago(at, now) {
  if (!at) return 'never';
  const s = Math.max(0, Math.round((now - new Date(at).getTime()) / 1000));
  return s < 10 ? 'just now' : s < 60 ? `${s} s ago` : s < 3600 ? `${Math.floor(s / 60)} min ago` : timeOf(at);
}

const receipt = (m) => (m.seen_at ? 'Seen' : m.delivered_at ? 'Delivered' : 'Sent');

/** logic-fixes 3.4: one line to type a message (max 300 characters); students cannot reply. */
function MessageBox({ label, onSend, testid }) {
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const submit = async (e) => {
    e.preventDefault();
    if (!text.trim() || sending) return;
    setSending(true);
    if (await onSend(text.trim())) setText('');
    setSending(false);
  };
  return (
    <form onSubmit={submit} className="flex gap-2" data-testid={testid}>
      <input value={text} onChange={(e) => setText(e.target.value)} maxLength={300} aria-label={label} placeholder={label}
        className="min-h-11 min-w-0 flex-1 rounded-xl border-2 border-slate-200 bg-white px-3 text-sm text-slate-900 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100" />
      <button type="submit" disabled={!text.trim() || sending}
        className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl border-2 border-b-4 border-slate-200 px-3 text-sm font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-600 dark:text-slate-200 dark:hover:bg-slate-700">
        {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />} Send
      </button>
    </form>
  );
}

function LiveCard({ card, now, flashing, onAddTime, onEnd, onReset, onMessage, busy }) {
  const running = card.status === 'in_progress';
  const left = card.ends_at ? Math.max(0, Math.round((new Date(card.ends_at).getTime() - now) / 1000)) : null;
  const st = STATUS[card.status] ?? STATUS.in_progress;
  const s = card.live_score;
  const alertRing = running && card.alerts.includes('focus_lost');
  return (
    <article data-testid="live-card" data-attempt={card.attempt_id} data-status={card.status} data-alerts={card.alerts.join(' ')}
      data-flashing={flashing ? 'true' : 'false'}
      className={`admin-card relative flex min-w-0 flex-col overflow-hidden p-4 sm:p-5 transition-shadow ${
        alertRing ? '!border-red-500 ring-2 ring-red-400/60' : ''} ${flashing ? 'live-flash' : ''}`}>
      {/* a status strip on the card's top edge: gradient while running, red on focus lost */}
      <span aria-hidden="true" className={`absolute inset-x-0 top-0 h-1.5 ${alertRing ? 'bg-red-500' : running ? 'game-grad-bright' : 'bg-slate-300 dark:bg-slate-600'}`} />
      <header className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <span className="game-grad grid h-10 w-10 shrink-0 place-items-center rounded-full border-b-[3px] border-black/30 text-base font-black" aria-hidden="true">
            {card.student.name?.charAt(0)}
          </span>
          <div className="min-w-0">
            <h3 className="truncate text-base font-extrabold text-slate-900 dark:text-white" title={card.student.email}>{card.student.name}</h3>
            <p className="truncate text-sm text-slate-600 dark:text-slate-300" title={card.test}>{card.test}</p>
            <p className="truncate text-xs text-slate-500 dark:text-slate-400">{card.subjects.join(' · ')}</p>
          </div>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1.5">
          <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${st.cls}`}>{st.label}</span>
          {running && (
            <span className={`inline-flex items-center gap-1 text-xs font-medium ${card.connected ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-400'}`} data-testid="live-connection">
              {card.connected ? <Wifi className="h-3.5 w-3.5" /> : <WifiOff className="h-3.5 w-3.5" />} {card.connected ? 'Online' : 'Disconnected'}
            </span>
          )}
        </div>
      </header>

      <p className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs text-slate-600 dark:text-slate-300">
        {running && (
          <span className="inline-flex items-center gap-1 font-semibold" data-testid="live-device">
            <MonitorSmartphone className="h-3.5 w-3.5" aria-hidden="true" /> {card.device ?? 'Device not reported yet'}
          </span>
        )}
        <span data-testid="live-last-activity">Last activity {ago(card.last_activity_at, now)}</span>
      </p>

      <dl className="mt-4 grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
        <div className="rounded-xl bg-slate-100 px-3 py-2 dark:bg-slate-900/60">
          <dt className="text-xs font-semibold text-slate-600 dark:text-slate-300">Question</dt>
          <dd className="font-black tabular-nums text-slate-900 dark:text-white" data-testid="live-question">{running ? `${card.question.index + 1} of ${card.question.of}` : 'Done'}</dd>
        </div>
        <div className="rounded-xl bg-slate-100 px-3 py-2 dark:bg-slate-900/60">
          <dt className="text-xs font-semibold text-slate-600 dark:text-slate-300">Answered</dt>
          <dd className="font-black tabular-nums text-slate-900 dark:text-white" data-testid="live-answered">{card.answered} / {card.question.of}</dd>
        </div>
        <div className="rounded-xl bg-slate-100 px-3 py-2 dark:bg-slate-900/60">
          <dt className="text-xs font-semibold text-slate-600 dark:text-slate-300">{running ? 'Time left' : 'Finished'}</dt>
          <dd className={`font-black tabular-nums ${running && left !== null && left <= 120 ? 'text-red-600 dark:text-red-400' : 'text-slate-900 dark:text-white'}`} data-testid="live-time-left">
            {running ? (left === null ? 'Untimed' : formatSeconds(left)) : timeOf(card.completed_at)}
          </dd>
        </div>
        <div className="rounded-xl bg-slate-100 px-3 py-2 dark:bg-slate-900/60">
          <dt className="text-xs font-semibold text-slate-600 dark:text-slate-300">{running ? 'Live score' : 'Final score'}</dt>
          <dd className="font-black tabular-nums text-slate-900 dark:text-white" data-testid="live-score">
            {!running && card.answered === 0 ? `Not attempted · 0/${card.question.of}`
              : `${fmtPct(running ? s.pct_of_total : (card.final_score ?? s.pct_of_total))} · ${rightText(s.correct, s.partly)}`}
          </dd>
        </div>
      </dl>

      <div className="mt-3 h-3 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700" aria-hidden="true">
        <div className="game-grad-bright h-full rounded-full transition-all" style={{ width: `${(100 * card.answered) / Math.max(1, card.question.of)}%` }} />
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
        {card.tab_switches != null && (
          <span data-testid="card-warnings" data-count={card.tab_switches}
            className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-bold ${card.tab_switches ? 'bg-red-100 text-red-700 dark:bg-red-500/20 dark:text-red-300' : 'bg-slate-100 text-slate-600 dark:bg-slate-700 dark:text-slate-300'}`}>
            Warnings {Math.min(card.tab_switches, card.max_warnings)} of {card.max_warnings}
          </span>
        )}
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
        <div className="mt-3 space-y-2">
          {card.messages?.length > 0 && (
            <ul className="space-y-1 text-xs text-slate-600 dark:text-slate-300" aria-label="Messages sent" data-testid="live-messages">
              {card.messages.slice(-3).map((m) => (
                <li key={m.id} className="flex items-start justify-between gap-2">
                  <span className="min-w-0 break-words">“{m.body}”{m.to_all ? ' (to all)' : ''}</span>
                  <span className={`shrink-0 font-bold ${m.seen_at ? 'text-emerald-600 dark:text-emerald-400' : ''}`} data-testid="message-status">{receipt(m)}</span>
                </li>
              ))}
            </ul>
          )}
          <MessageBox label={`Message ${card.student.name}`} onSend={(text) => onMessage({ attempt_id: card.attempt_id, body: text })} testid="message-one" />
        </div>
      )}

      {running && (
        <div className="mt-4 flex flex-wrap gap-2">
          {card.time_limit_seconds !== null && [5, 10].map((m) => (
            <button key={m} type="button" disabled={busy} onClick={() => onAddTime(card, m)} data-testid={`add-time-${m}`}
              className="inline-flex items-center gap-1 rounded-xl border-2 border-b-4 border-slate-200 px-3 py-1.5 text-sm font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-600 dark:text-slate-200 dark:hover:bg-slate-700">
              <Plus className="h-4 w-4" /> {m} min
            </button>
          ))}
          {card.tab_switches > 0 && (
            <button type="button" disabled={busy} onClick={() => onReset(card)} data-testid="reset-warnings"
              className="inline-flex items-center gap-1 rounded-xl border-2 border-b-4 border-slate-200 px-3 py-1.5 text-sm font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-600 dark:text-slate-200 dark:hover:bg-slate-700">
              <RotateCcw className="h-4 w-4" /> Reset warnings
            </button>
          )}
          <button type="button" disabled={busy} onClick={() => onEnd(card)} data-testid="end-test"
            className="ml-auto inline-flex items-center gap-1 rounded-xl border-b-4 border-red-900 bg-red-600 px-3 py-1.5 text-sm font-extrabold text-white hover:bg-red-700 active:translate-y-0.5 active:border-b-2 disabled:opacity-50">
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
  // class-tests: filter per test ('all', 'evaluation', 'visual' or 'ct:<id>'); ?classTest=<id> preselects one.
  const [params, setParams] = useSearchParams();
  const testFilter = params.get('classTest') ? `ct:${params.get('classTest')}` : (params.get('test') ?? 'all');
  const setTestFilter = (v) => setParams(v.startsWith('ct:') ? { classTest: v.slice(3) } : v === 'all' ? {} : { test: v }, { replace: true });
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

  // A snapshot never wipes a card that arrived by event after the snapshot was asked for (see liveCards.js).
  const live = useMemo(() => makeLiveCards(), []);
  const replaceAll = useCallback((list, since) => setCards((prev) => live.applySnapshot(prev, list, since)), [live]);

  // Restore the live view (events are persisted), then follow it over the socket.
  useEffect(() => {
    let alive = true;
    const listSince = live.begin();
    liveTestService.list()
      .then((res) => {
        if (!alive) return;
        setOffset(new Date(res.data.server_time).getTime() - Date.now());
        replaceAll(res.data.cards, listSince);
        setError('');
        setLoaded(true);
      })
      .catch((err) => {
        if (!alive) return;
        const why = err.response?.data?.message;
        setError(`Could not load live tests${why ? `: ${why}` : '.'}`);
        setLoaded(true);
      });

    // class-fix Part 1: "Live" means the socket is joined to the monitoring room. If the join fails,
    // say so (with a retry) instead of showing "Connecting..." for ever.
    const socket = openSocket();
    const join = async () => {
      const since = live.begin();
      const res = await request(socket, 'monitor:join');
      if (!alive) return;
      setLinked(res?.ok ? 'live' : 'failed');
      if (res?.ok) { replaceAll(res.cards, since); setError(''); setLoaded(true); }
      else setTimeout(() => { if (alive && socket.connected) join(); }, 5000);
    };
    socket.on('connect', join);
    socket.on('connect_error', () => setLinked((l) => (l === 'live' ? 'live' : 'failed')));
    socket.io.on('reconnect_attempt', () => setLinked((l) => (l === 'live' ? l : false)));
    socket.on('disconnect', () => setLinked(false));
    socket.on('live:card', ({ card, cause }) => {
      live.noteEvent(card);
      setCards((prev) => live.applyEvent(prev, card));
      if (['focus_lost', 'tab_switch', 'auto_submitted'].includes(cause?.type)) {
        setFlash((f) => ({ ...f, [card.attempt_id]: Date.now() }));
        if (soundRef.current) beep();
      }
    });
    return () => { alive = false; socket.disconnect(); };
  }, [replaceAll]);

  const serverNow = now + offset;
  const all = useMemo(() => [...cards.values()], [cards]);
  const subjects = useMemo(() => [...new Set(all.flatMap((c) => c.subjects))].sort(), [all]);
  const classTests = useMemo(() => [...new Map(all.filter((c) => c.class_test_id).map((c) => [c.class_test_id, c.test])).entries()], [all]);
  const matchesTest = (c) => testFilter === 'all'
    || (testFilter === 'evaluation' && c.kind === 'evaluation')
    || (testFilter === 'visual' && c.kind === 'topic')
    || testFilter === `ct:${c.class_test_id}`;
  const shown = all
    .filter(matchesTest)
    .filter((c) => subject === 'all' || c.subjects.includes(subject))
    .filter((c) => showFinished || c.status === 'in_progress')
    .sort((a, b) => (a.status === 'in_progress' ? 0 : 1) - (b.status === 'in_progress' ? 0 : 1)
      || b.alerts.length - a.alerts.length || new Date(b.started_at) - new Date(a.started_at));
  const running = all.filter((c) => c.status === 'in_progress');
  // Header counts follow the test filter.
  const joined = all.filter(matchesTest);
  const active = joined.filter((c) => c.presence === 'online').length;
  const submitted = joined.filter((c) => c.status !== 'in_progress').length;
  const liveClassTests = [...new Map(running.filter((c) => c.class_test_id).map((c) => [c.class_test_id, c.test])).entries()]
    .filter(([id]) => !testFilter.startsWith('ct:') || testFilter === `ct:${id}`);

  const sendMessage = async (payload) => {
    try {
      const res = await liveTestService.message(payload);
      addToast({ type: 'success', title: 'Message sent', message: `Sent to ${res.data.recipients} student${res.data.recipients === 1 ? '' : 's'}.` });
      return true;
    } catch (err) {
      addToast({ type: 'error', title: 'Message not sent', message: err.response?.data?.message ?? 'Try again.' });
      return false;
    }
  };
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

  const resetWarnings = async (card) => {
    setBusy(card.attempt_id);
    try {
      const res = await liveTestService.resetWarnings(card.attempt_id);
      setCards((prev) => new Map(prev).set(res.data.attempt_id, res.data));
      addToast({ type: 'success', title: 'Warnings reset', message: `${card.student.name} has all ${card.max_warnings} chances again.` });
    } catch (err) {
      addToast({ type: 'error', title: 'Could not reset warnings', message: err.response?.data?.message ?? 'Try again.' });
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
      <PageHero icon={Radio} tone="red" title="Live tests"
        subtitle="Students taking the evaluation, a topic visual test or a class test, updated as it happens.">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-black/25 px-3 py-1.5 text-sm font-bold text-white" data-testid="live-link">
          <span className={`h-2.5 w-2.5 rounded-full ${linked === 'live' ? 'bg-emerald-300 motion-safe:animate-pulse' : linked === 'failed' ? 'bg-amber-300' : 'bg-white/60'}`} /> <span data-testid="live-status">{linked === 'live' ? 'Live' : linked === 'failed' ? 'Not live (retrying)' : 'Connecting…'}</span>
        </span>
        <button type="button" onClick={() => setSound((v) => !v)} aria-pressed={sound} data-testid="sound-toggle"
          className="game-btn game-btn-light !min-h-10 !py-2 text-sm">
          {sound ? <Bell className="h-4 w-4" /> : <BellOff className="h-4 w-4" />} Sound {sound ? 'on' : 'off'}
        </button>
      </PageHero>

      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,11rem),1fr))] gap-4">
        <Kpi label="Active now" value={active} icon={MousePointerClick} />
        {/* decision 4: the count also holds tests finished in the last 30 minutes, so the label says so */}
        <Kpi label="Joined (incl. finished in last 30 min)" value={joined.length} icon={Radio} />
        <Kpi label="Submitted" value={submitted} icon={CheckCircle2} accent="green" />
        <Kpi label="With any alert" value={withAlerts} icon={AlertTriangle} accent="amber" />
      </div>

      {liveClassTests.map(([id, label]) => (
        <div key={id} className="admin-card p-4">
          <p className="mb-2 text-sm font-extrabold text-slate-900 dark:text-white">Message everyone in {label.replace(/^Class test: /, '')}</p>
          <MessageBox label="Message all students in this test" onSend={(text) => sendMessage({ class_test_id: id, body: text })} testid="message-all" />
        </div>
      ))}

      <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Filter by subject">
        {['all', ...subjects].map((s) => (
          <button key={s} type="button" onClick={() => setSubject(s)} aria-pressed={subject === s} data-subject-filter={s}
            className={`rounded-full px-3.5 py-1.5 text-sm font-bold ${subject === s
              ? 'game-grad border-b-[3px] border-black/30' : 'border-2 border-slate-200 text-slate-700 hover:bg-slate-50 dark:border-slate-600 dark:text-slate-200 dark:hover:bg-slate-700'}`}>
            {s === 'all' ? 'All subjects' : s}
          </button>
        ))}
        <label className="ml-auto inline-flex items-center gap-2 text-sm font-semibold text-slate-700 dark:text-slate-200">
          Test
          <select value={testFilter} onChange={(e) => setTestFilter(e.target.value)} data-testid="test-filter"
            className="min-h-10 rounded-xl border-2 border-slate-200 bg-white px-3 text-sm font-bold text-slate-800 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100">
            <option value="all">All tests</option>
            <option value="evaluation">Evaluation</option>
            <option value="visual">Topic visual tests</option>
            {classTests.map(([id, label]) => <option key={id} value={`ct:${id}`}>{label}</option>)}
            {testFilter.startsWith('ct:') && !classTests.some(([id]) => `ct:${id}` === testFilter) && (
              <option value={testFilter}>Class test #{testFilter.slice(3)} (no one yet)</option>
            )}
          </select>
        </label>
        <label className="inline-flex min-h-11 items-center gap-2 text-sm text-slate-600 dark:text-slate-300">
          <input type="checkbox" checked={showFinished} onChange={(e) => setShowFinished(e.target.checked)} /> Show finished
        </label>
      </div>

      {error && <p className="text-sm text-red-600" role="alert">{error}</p>}
      {!loaded ? (
        <div className="flex items-center gap-2 text-slate-500"><Loader2 className="h-4 w-4 animate-spin" /> Loading live tests…</div>
      ) : shown.length === 0 ? (
        <div className="admin-card flex flex-col items-center gap-3 p-10 text-center text-slate-600 dark:text-slate-300" data-testid="live-empty">
          <span className="path-node game-grad h-14 w-14" style={{ '--topic-da': '#B45309', '--topic-db': '#C2410C' }} aria-hidden="true">
            <Radio className="h-7 w-7 text-white" />
          </span>
          No one is taking a monitored test right now. Cards appear here the moment a student starts one.
        </div>
      ) : (
        <div className="grid grid-cols-[minmax(0,1fr)] gap-4 md:grid-cols-2 2xl:grid-cols-3" data-testid="live-grid">
          {shown.map((c) => (
            <LiveCard key={c.attempt_id} card={c} now={serverNow} busy={busy === c.attempt_id}
              flashing={Boolean(flash[c.attempt_id] && now - flash[c.attempt_id] < FLASH_MS)}
              onAddTime={addTime} onEnd={setEnding} onReset={resetWarnings} onMessage={sendMessage} />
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
