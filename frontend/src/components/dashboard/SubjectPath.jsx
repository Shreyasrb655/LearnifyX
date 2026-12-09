import { useId, useState } from 'react';
import { Link } from 'react-router';
import { BookOpen, Check, Play } from 'lucide-react';
import { TopicIcon } from './topicIcons';
import { topicVars } from '../scene/topicTheme';
import { LevelPill, Ring } from './gameBits';
import { knowledgeLabel } from './useDashboardData';

// dash-v2 (2026-12-09): each subject is its own path. Tabs above the path ("DBMS | Intro to AI"),
// one per subject with content; each path is drawn in its subject's gradient (the gradient of its
// first topic). The last tab picked is remembered; before that, the tab is the subject of today's
// lesson.

const TAB_KEY = 'learnifyx.dashboard.subject';
// Zigzag offsets, in steps of the path's width: 0, right, 0, left, ...
const ZIG = [0, 1, 0, -1];

const readTab = () => {
  try { return window.localStorage.getItem(TAB_KEY); } catch { return null; }
};
const writeTab = (id) => {
  try { window.localStorage.setItem(TAB_KEY, String(id)); } catch { /* private mode: not remembered */ }
};

// Tab labels: "DBMS | Intro to AI". Known names first, else "Introduction to" -> "Intro to" and a
// long multi-word name becomes its initials. The full name is the tab's title.
const SHORT = { 'Database Management Systems': 'DBMS' };
function shortSubject(name) {
  if (SHORT[name]) return SHORT[name];
  const m = name.match(/^Introduction to (.+)$/i);
  const rest = m ? m[1] : name;
  const caps = rest.split(/\s+/).filter((w) => /^[A-Z]/.test(w));
  const ab = rest.length > 16 && caps.length >= 2 ? caps.map((w) => w[0]).join('') : rest;
  return m ? `Intro to ${ab}` : ab;
}

const subjectVars = (subject) => topicVars(subject.topics[0]?.topic_id);

export default function SubjectPath({ subjects, nextTopicId, nextSubjectId }) {
  const list = subjects.filter((s) => s.topics.length > 0);
  const [picked, setPicked] = useState(readTab);
  const uid = useId();
  if (!list.length) return null;

  const has = (id) => id != null && list.some((s) => String(s.id) === String(id));
  const activeId = has(picked) ? picked : has(nextSubjectId) ? nextSubjectId : list[0].id;
  const active = list.find((s) => String(s.id) === String(activeId));

  const pick = (id) => { setPicked(String(id)); writeTab(id); };
  const onKey = (e, i) => {
    const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const n = list[(i + step + list.length) % list.length];
    pick(n.id);
    document.getElementById(`${uid}-tab-${n.id}`)?.focus();
  };

  return (
    <section aria-label="Your subjects" data-testid="subject-path">
      {list.length > 1 && (
        <div role="tablist" aria-label="Subjects" className="flex gap-2">
          {list.map((s, i) => {
            const on = s.id === active.id;
            return (
              <button key={s.id} type="button" role="tab" id={`${uid}-tab-${s.id}`}
                aria-selected={on} aria-controls={`${uid}-panel`} tabIndex={on ? 0 : -1}
                title={s.name} onClick={() => pick(s.id)} onKeyDown={(e) => onKey(e, i)} style={subjectVars(s)}
                className={`min-h-11 rounded-2xl px-4 py-2 text-sm font-extrabold transition-colors ${
                  on ? 'game-grad shadow-sm' : 'border-2 border-card-border text-text-muted hover:text-text-main'}`}>
                {shortSubject(s.name)}
              </button>
            );
          })}
        </div>
      )}

      <div role={list.length > 1 ? 'tabpanel' : undefined} id={`${uid}-panel`}
        aria-labelledby={list.length > 1 ? `${uid}-tab-${active.id}` : undefined}
        className="mt-5" style={subjectVars(active)}>
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            {list.length === 1 && <h2 className="text-lg font-black text-text-main">{active.name}</h2>}
            <p className="text-sm text-text-muted">
              {active.practised}/{active.topics.length} started · {active.strong} strong
              {active.avg != null && <> · knowledge {active.avg} avg</>}
            </p>
          </div>
          <Link to={`/subjects/${active.id}`} className="inline-flex shrink-0 items-center gap-1.5 text-sm font-bold text-accent-ink hover:underline underline-offset-4"
            aria-label={`Open ${active.name}`}>
            <BookOpen className="h-4 w-4" aria-hidden="true" /> Topics
          </Link>
        </div>

        <ol className="@container mt-6 space-y-7 py-2" aria-label={`${active.name} path`}>
          {active.topics.map((t, i) => (
            <PathNode key={t.topic_id} t={t} offset={ZIG[i % ZIG.length]} current={t.topic_id === nextTopicId} />
          ))}
        </ol>
      </div>
    </section>
  );
}

function PathNode({ t, offset, current }) {
  const strong = t.level === 'strong';
  const fresh = t.knowledge == null;
  const size = current ? 84 : 72;
  return (
    <li className="flex flex-col items-center" style={{ transform: `translateX(calc(${offset} * min(18cqw, 5rem)))` }}>
      {current && <span className="path-tag mb-3 px-3 py-1 text-xs uppercase tracking-wider">Start</span>}
      <Link to={`/topics/${t.topic_id}`} className="group flex flex-col items-center rounded-full" aria-label={`${t.name}: ${knowledgeLabel(t.knowledge, t.level)}${current ? ', start here' : ''}`}>
        <Ring value={fresh ? 0 : t.knowledge} size={size + 16} stroke={6}>
          <span className={`path-node ${current ? 'game-glow' : ''} ${fresh ? 'bg-card-border' : 'game-grad'}`} style={{ width: size, height: size }}>
            {strong ? <Check className="h-9 w-9 text-white" strokeWidth={3} aria-hidden="true" />
              : current ? <Play className="h-9 w-9 translate-x-0.5 text-white" fill="currentColor" aria-hidden="true" />
                : <TopicIcon topicId={t.topic_id} className={`h-8 w-8 ${fresh ? 'text-text-muted' : 'text-white'}`} aria-hidden="true" />}
          </span>
        </Ring>
      </Link>
      <p className="mt-2 max-w-[min(13rem,64cqw)] text-center text-sm font-bold leading-snug text-text-main">{t.name}</p>
      <p className="mt-1"><LevelPill level={t.level} knowledge={t.knowledge} /></p>
    </li>
  );
}
