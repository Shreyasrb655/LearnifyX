import { useNoScore } from '../evaluation/evaluationGateContext';
import { topicReason } from './topicReason';
import { useId, useState } from 'react';
import { Link } from 'react-router';
import { BookOpen, Check, ChevronDown, Play } from 'lucide-react';
import { TopicIcon } from './topicIcons';
import { topicVars } from '../scene/topicTheme';
import { LevelPill, Ring } from './gameBits';
import { knowledgeLabel, shortWhy } from './useDashboardData';
import { rankTopics } from './rankTopics';

// dash-v2 (2026-12-09): each subject is its own path, drawn in its subject's gradient (the gradient
// of its first topic).
// class-tests Part 1 (2026-12-09): the subject switch moved to the top of the dashboard and the
// whole dashboard follows it (today's lesson, video, Up next, the path and its stats). The default
// is the subject of the top recommendation; a pick is kept for the browser tab's session only, so a
// new visit starts on the top recommendation again. Up to 3 subjects: tabs. More: a scrollable chip
// row on phones and a dropdown from 768 px.

const TAB_KEY = 'learnifyx.dashboard.subject';
const MAX_TABS = 3;
// Zigzag offsets, in steps of the path's width: 0, right, 0, left, ...
const ZIG = [0, 1, 0, -1];

export const readPickedSubject = () => {
  try { return window.sessionStorage.getItem(TAB_KEY); } catch { return null; }
};
const writeTab = (id) => {
  try { window.sessionStorage.setItem(TAB_KEY, String(id)); } catch { /* private mode: not remembered */ }
};

// Tab labels: "DBMS | Intro to AI". Known names first, else "Introduction to" -> "Intro to" and a
// long multi-word name becomes its initials. The full name is the tab's title.
const SHORT = { 'Database Management Systems': 'DBMS' };
export function shortSubject(name) {
  if (SHORT[name]) return SHORT[name];
  const m = name.match(/^Introduction to (.+)$/i);
  const rest = m ? m[1] : name;
  const caps = rest.split(/\s+/).filter((w) => /^[A-Z]/.test(w));
  const ab = rest.length > 16 && caps.length >= 2 ? caps.map((w) => w[0]).join('') : rest;
  return m ? `Intro to ${ab}` : ab;
}

export const subjectVars = (subject) => topicVars(subject.topics[0]?.topic_id);

/** Subjects with content, the active one and a setter. Default = subject of the top recommendation. wanted: a subject's name from the address, until the student picks one here. */
export function useActiveSubject(subjects, topTopicId, wanted = null) {
  const list = subjects.filter((s) => s.topics.length > 0);
  const [picked, setPicked] = useState(() => list.find((s) => s.name === wanted)?.id ?? readPickedSubject());
  const has = (id) => id != null && list.some((s) => String(s.id) === String(id));
  const topSubjectId = list.find((s) => s.topics.some((t) => t.topic_id === topTopicId))?.id;
  const activeId = has(picked) ? picked : has(topSubjectId) ? topSubjectId : list[0]?.id;
  const active = list.find((s) => String(s.id) === String(activeId)) ?? null;
  const pick = (id) => { setPicked(String(id)); writeTab(id); };
  return { list, active, pick };
}

const UP_NEXT_MAX = 10;
/**
 * Today's lesson and Up next for one subject: the roadmap's topics in that subject first (in the
 * roadmap's order), then the subject's other not-yet-strong topics by the same policy.
 */
export function subjectPlan(upNext, active) {
  if (!active) return { next: null, upNext: [] };
  const ids = new Set(active.topics.map((t) => t.topic_id));
  const fromRoadmap = upNext.filter((t) => ids.has(t.topic_id));
  const seen = new Set(fromRoadmap.map((t) => t.topic_id));
  const rest = rankTopics(active.topics.filter((t) => !seen.has(t.topic_id)))
    .map((t) => ({
      topic_id: t.topic_id, name: t.name, subject: active.name, subject_id: active.id, level: t.level, knowledge: t.knowledge,
      short: shortWhy(t, true),
      reason: topicReason(t).reason,
    }));
  const items = [...fromRoadmap, ...rest].slice(0, UP_NEXT_MAX);
  return { next: items[0] ?? null, upNext: items.slice(1) };
}

/** The subject switch: tabs (<= 3 subjects), else chips on phones and a dropdown from md. */
export function SubjectSwitch({ list, active, pick }) {
  const uid = useId();
  if (list.length < 2 || !active) return null;
  const onKey = (e, i) => {
    const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const n = list[(i + step + list.length) % list.length];
    pick(n.id);
    document.getElementById(`${uid}-tab-${n.id}`)?.focus();
  };
  const tabs = (extra) => (
    <div role="tablist" aria-label="Subjects" data-testid={extra.testid}
      className={extra.className}>
      {list.map((s, i) => {
        const on = s.id === active.id;
        return (
          <button key={s.id} type="button" role="tab" id={`${uid}-tab-${s.id}`}
            aria-selected={on} tabIndex={on ? 0 : -1}
            title={s.name} onClick={() => pick(s.id)} onKeyDown={(e) => onKey(e, i)} style={subjectVars(s)}
            className={`min-h-11 shrink-0 snap-start whitespace-nowrap rounded-2xl px-4 py-2 text-sm font-extrabold transition-colors ${
              on ? 'game-grad shadow-sm' : 'border-2 border-card-border text-text-muted hover:text-text-main'}`}>
            {shortSubject(s.name)}
          </button>
        );
      })}
    </div>
  );

  if (list.length <= MAX_TABS) return tabs({ testid: 'subject-tabs', className: 'flex flex-wrap gap-2' });
  return (
    <>
      {tabs({
        testid: 'subject-chips',
        // Phones: one scrollable row; the negative margin lets chips scroll to the screen edge.
        className: 'md:hidden -mx-4 flex snap-x gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none]',
      })}
      <label className="hidden md:inline-flex items-center gap-3" data-testid="subject-select">
        <span className="text-sm font-bold text-text-muted">Subject</span>
        <span className="relative">
          <select value={String(active.id)} onChange={(e) => pick(e.target.value)}
            className="min-h-11 appearance-none rounded-2xl border-2 border-card-border bg-card-bg py-2 pl-4 pr-10 text-sm font-extrabold text-text-main">
            {list.map((s) => <option key={s.id} value={String(s.id)}>{s.name}</option>)}
          </select>
          <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-muted" aria-hidden="true" />
        </span>
      </label>
    </>
  );
}

/** The active subject's path. */
export default function SubjectPath({ active, single, nextTopicId }) {
  if (!active) return null;
  return (
    <section aria-label={`${active.name} path`} data-testid="subject-path" data-subject-id={active.id} style={subjectVars(active)}>
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className={single ? 'text-lg font-black text-text-main' : 'sr-only'}>{active.name}</h2>
          <p className="text-sm text-text-muted" data-testid="subject-stats">
            {active.practised}/{active.topics.length} started · {active.strong} strong
            {active.avg != null && <> · knowledge {active.avg} avg</>}
          </p>
        </div>
        <Link to={`/subjects/${active.id}`} className="inline-flex shrink-0 items-center gap-1.5 text-sm font-bold text-accent-ink hover:underline underline-offset-4"
          title={`Open ${active.name}`}>
          <BookOpen className="h-4 w-4" aria-hidden="true" /> Topics<span className="sr-only"> in {active.name}</span>
        </Link>
      </div>

      <ol className="@container mt-6 space-y-7 py-2" aria-label={`${active.name} path`}>
        {active.topics.map((t, i) => (
          <PathNode key={t.topic_id} t={t} offset={ZIG[i % ZIG.length]} current={t.topic_id === nextTopicId} />
        ))}
      </ol>
    </section>
  );
}

function PathNode({ t, offset, current }) {
  const noScore = useNoScore();
  const strong = t.level === 'strong';
  const fresh = t.knowledge == null;
  const size = current ? 84 : 72;
  return (
    <li className="flex flex-col items-center" style={{ transform: `translateX(calc(${offset} * min(18cqw, 5rem)))` }}>
      {current && <span className="path-tag mb-3 px-3 py-1 text-xs uppercase tracking-wider">Start</span>}
      <Link to={`/topics/${t.topic_id}`} className="group flex flex-col items-center rounded-full" aria-label={`${t.name}: ${knowledgeLabel(t.knowledge, t.level, noScore(t.topic_id))}${current ? ', start here' : ''}`}>
        <Ring value={fresh ? 0 : t.knowledge} size={size + 16} stroke={6}>
          <span className={`path-node ${current ? 'game-glow' : ''} ${fresh ? 'bg-card-border' : 'game-grad'}`} style={{ width: size, height: size }}>
            {strong ? <Check className="h-9 w-9 text-white" strokeWidth={3} aria-hidden="true" />
              : current ? <Play className="h-9 w-9 translate-x-0.5 text-white" fill="currentColor" aria-hidden="true" />
                : <TopicIcon topicId={t.topic_id} className={`h-8 w-8 ${fresh ? 'text-text-muted' : 'text-white'}`} aria-hidden="true" />}
          </span>
        </Ring>
      </Link>
      <p className="mt-2 max-w-[min(13rem,64cqw)] text-center text-sm font-bold leading-snug text-text-main">{t.name}</p>
      <p className="mt-1"><LevelPill level={t.level} knowledge={t.knowledge} topicId={t.topic_id} /></p>
    </li>
  );
}
