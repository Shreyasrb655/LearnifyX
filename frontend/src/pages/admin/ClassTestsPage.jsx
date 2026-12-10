import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { CalendarClock, Loader2, Pencil, Plus, Radio, Shuffle, Table2, X, XCircle } from 'lucide-react';
import { classTestAdmin, fmtWhen } from '../../services/classTestService';
import { PageHero } from '../../components/admin/AdminGame';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { useToast } from '../../components/ui/Toast';

/**
 * class-tests: admin "Class tests". Schedule a test for a branch + semester from the topic-test
 * banks (text and visual questions), edit it before it starts, cancel it, and see the list by state.
 * Results (table + CSV) are on /admin/class-tests/:id; the live view is the Live tests page.
 */

export const STATE = {
  scheduled: { label: 'Scheduled', cls: 'bg-sky-100 text-sky-800 dark:bg-sky-500/20 dark:text-sky-200' },
  live: { label: 'Live now', cls: 'bg-red-100 text-red-700 dark:bg-red-500/20 dark:text-red-200' },
  finished: { label: 'Finished', cls: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-200' },
  cancelled: { label: 'Cancelled', cls: 'bg-slate-200 text-slate-700 dark:bg-slate-700 dark:text-slate-200' },
};
const FILTERS = ['all', 'scheduled', 'live', 'finished', 'cancelled'];
const QTYPE = { mcq: 'Multiple choice', multi: 'Pick all', fill_blank: 'Fill the blank', numeric: 'Number', code_output: 'Code output', ordering: 'Ordering' };

const input = 'min-h-11 w-full rounded-xl border-2 border-slate-200 bg-white px-3 text-sm text-slate-900 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100';
const label = 'block text-sm font-bold text-slate-700 dark:text-slate-200';

/** datetime-local value for a Date, in the browser's time zone. */
const toLocalInput = (d) => {
  const x = new Date(d);
  x.setSeconds(0, 0);
  return new Date(x.getTime() - x.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
};
const inMinutes = (m) => toLocalInput(new Date(Date.now() + m * 60000 + 59000));

export default function ClassTestsPage() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState('all');
  const [editing, setEditing] = useState(null); // null | 'new' | test
  const [cancelling, setCancelling] = useState(null);
  const { addToast } = useToast();

  const load = useCallback(() => classTestAdmin.list()
    .then((r) => { setData(r.data); setError(''); })
    .catch((e) => setError(e.response?.data?.message ?? 'Could not load class tests')), []);
  useEffect(() => {
    load();
    const t = setInterval(load, 15000); // states move from scheduled to live to finished on their own
    return () => clearInterval(t);
  }, [load]);

  const tests = data?.tests ?? [];
  const counts = Object.fromEntries(FILTERS.map((f) => [f, f === 'all' ? tests.length : tests.filter((t) => t.state === f).length]));
  const shown = tests.filter((t) => filter === 'all' || t.state === filter)
    .sort((a, b) => ['live', 'scheduled', 'finished', 'cancelled'].indexOf(a.state) - ['live', 'scheduled', 'finished', 'cancelled'].indexOf(b.state)
      || (a.state === 'scheduled' ? new Date(a.starts_at) - new Date(b.starts_at) : new Date(b.starts_at) - new Date(a.starts_at)));

  const cancel = async () => {
    const t = cancelling;
    setCancelling(null);
    try {
      await classTestAdmin.cancel(t.id);
      addToast({ type: 'success', title: 'Class test cancelled', message: `${t.title} will not run. Students were told.` });
      load();
    } catch (e) {
      addToast({ type: 'error', title: 'Could not cancel', message: e.response?.data?.message ?? 'Try again.' });
    }
  };

  return (
    <div className="space-y-6" data-testid="class-tests-page">
      <PageHero icon={CalendarClock} tone="violet" title="Class tests"
        subtitle="Schedule a live test for a class. Students join from their dashboard while it runs; you watch it on Live tests.">
        {!editing && (
          <button type="button" onClick={() => setEditing('new')} className="game-btn game-btn-light !min-h-10 !py-2 text-sm" data-testid="new-class-test">
            <Plus className="h-4 w-4" /> New class test
          </button>
        )}
      </PageHero>

      {editing && (
        <ClassTestForm key={editing === 'new' ? 'new' : editing.id} test={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={(t, isNew) => {
            setEditing(null);
            load();
            addToast({ type: 'success', title: isNew ? 'Class test scheduled' : 'Class test updated', message: `${t.title}, ${fmtWhen(t.starts_at)}. Students were notified.` });
          }} />
      )}

      <div className="flex flex-wrap gap-2" role="group" aria-label="Filter by state">
        {FILTERS.map((f) => (
          <button key={f} type="button" onClick={() => setFilter(f)} aria-pressed={filter === f} data-filter={f}
            className={`rounded-full px-3.5 py-1.5 text-sm font-bold ${filter === f
              ? 'game-grad border-b-[3px] border-black/30' : 'border-2 border-slate-200 text-slate-700 hover:bg-slate-50 dark:border-slate-600 dark:text-slate-200 dark:hover:bg-slate-700'}`}>
            {f === 'all' ? 'All' : STATE[f].label} <span className="tabular-nums opacity-80">{counts[f]}</span>
          </button>
        ))}
      </div>

      {error && <p className="text-sm text-red-600" role="alert">{error}</p>}
      {!data ? (
        <p className="flex items-center gap-2 text-slate-500"><Loader2 className="h-4 w-4 animate-spin" /> Loading class tests…</p>
      ) : shown.length === 0 ? (
        <div className="admin-card p-10 text-center text-slate-600 dark:text-slate-300" data-testid="class-tests-empty">
          {tests.length ? 'No class tests in this state.' : 'No class tests yet. Schedule one with "New class test".'}
        </div>
      ) : (
        <ul className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-2" data-testid="class-test-list">
          {shown.map((t) => (
            <li key={t.id} className="admin-card flex flex-col gap-3 p-4 sm:p-5" data-class-test={t.id} data-state={t.state}>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="text-base font-extrabold text-slate-900 dark:text-white">{t.title}</h2>
                  <p className="text-sm text-slate-600 dark:text-slate-300">{t.subject_name} · {t.branch} semester {t.semester}</p>
                </div>
                <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-bold ${STATE[t.state].cls}`}>{STATE[t.state].label}</span>
              </div>
              <dl className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
                <Fact k="Starts" v={fmtWhen(t.starts_at)} />
                <Fact k="Duration" v={`${t.duration_minutes} min`} />
                <Fact k="Tab warnings" v={`${t.max_warnings ?? 2}`} />
                <Fact k="Questions" v={t.question_count} />
                <Fact k="Joined" v={`${t.joined} / ${t.audience_size}`} />
              </dl>
              <div className="flex flex-wrap gap-2">
                {t.state === 'scheduled' && (
                  <button type="button" onClick={() => classTestAdmin.get(t.id).then((r) => setEditing(r.data))} className="admin-btn" data-action="edit">
                    <Pencil className="h-4 w-4" /> Edit
                  </button>
                )}
                {(t.state === 'scheduled' || (t.state === 'live' && t.joined === 0)) && (
                  <button type="button" onClick={() => setCancelling(t)} className="admin-btn admin-btn-danger" data-action="cancel">
                    <XCircle className="h-4 w-4" /> Cancel
                  </button>
                )}
                {t.state === 'live' && (
                  <Link to={`/admin/live-tests?classTest=${t.id}`} className="admin-btn" data-action="watch"><Radio className="h-4 w-4" /> Watch live</Link>
                )}
                {t.state !== 'cancelled' && (
                  <Link to={`/admin/class-tests/${t.id}`} className="admin-btn" data-action="results"><Table2 className="h-4 w-4" /> Results</Link>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}

      <ConfirmDialog isOpen={Boolean(cancelling)} onClose={() => setCancelling(null)} onConfirm={cancel}
        title="Cancel this class test?"
        message={cancelling ? `${cancelling.title} (${fmtWhen(cancelling.starts_at)}) will not run, and ${cancelling.branch} semester ${cancelling.semester} students get a notification that it was cancelled.` : ''}
        confirmText="Cancel class test" cancelText="Keep it" />
    </div>
  );
}

function Fact({ k, v }) {
  return (
    <div className="rounded-xl bg-slate-100 px-3 py-2 dark:bg-slate-900/60">
      <dt className="text-xs font-semibold text-slate-600 dark:text-slate-300">{k}</dt>
      <dd className="font-bold tabular-nums text-slate-900 dark:text-white">{v}</dd>
    </div>
  );
}

function ClassTestForm({ test, onClose, onSaved }) {
  const [opts, setOpts] = useState(null);
  const [bank, setBank] = useState(null);
  const [f, setF] = useState(() => ({
    title: test?.title ?? '',
    subject_id: test?.subject_id ?? '',
    topic_ids: test?.topic_ids ?? [],
    picked: test?.question_ids ?? [],
    duration_minutes: test?.duration_minutes ?? 10,
    starts_at: test ? toLocalInput(test.starts_at) : inMinutes(10),
    branch: test?.branch ?? '',
    semester: test?.semester ?? '',
    max_warnings: test?.max_warnings ?? 2,
  }));
  const [kind, setKind] = useState('all'); // all | text | visual
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const set = (patch) => setF((x) => ({ ...x, ...patch }));

  useEffect(() => { classTestAdmin.options().then((r) => setOpts(r.data)).catch(() => setError('Could not load subjects')); }, []);
  useEffect(() => {
    if (!f.subject_id) { setBank(null); return; }
    setBank(null);
    classTestAdmin.questions(f.subject_id).then((r) => setBank(r.data)).catch(() => setError('Could not load questions'));
  }, [f.subject_id]);

  const limits = opts?.limits ?? { min_questions: 5, max_questions: 20, min_minutes: 2, max_minutes: 180 };
  const subject = opts?.subjects.find((s) => String(s.id) === String(f.subject_id));
  const topicName = useMemo(() => new Map((bank?.topics ?? []).map((t) => [t.id, t.name])), [bank]);
  const visible = (bank?.questions ?? []).filter((q) => (!f.topic_ids.length || f.topic_ids.includes(q.topic_id))
    && (kind === 'all' || (kind === 'visual') === q.visual));
  const pickedSet = new Set(f.picked);
  const order = (ids) => (bank ? bank.questions.map((q) => q.id).filter((id) => ids.includes(id)) : ids);
  const toggle = (id) => set({ picked: order(pickedSet.has(id) ? f.picked.filter((x) => x !== id) : [...f.picked, id]) });
  // Spread over the filtered topics: one per topic in turn, text and visual mixed, at random.
  const autoPick = (n = 10) => {
    const byTopic = new Map();
    for (const q of [...visible].sort(() => Math.random() - 0.5)) byTopic.set(q.topic_id, [...(byTopic.get(q.topic_id) ?? []), q.id]);
    const out = [];
    while (out.length < n && [...byTopic.values()].some((l) => l.length)) {
      for (const l of byTopic.values()) if (l.length && out.length < n) out.push(l.shift());
    }
    set({ picked: order(out) });
  };
  const audiences = useMemo(() => {
    const list = [...(opts?.audiences ?? [])];
    if (subject && !list.some((a) => a.branch === subject.branch && a.semester === subject.semester)) list.push({ branch: subject.branch, semester: subject.semester, students: 0 });
    return list;
  }, [opts, subject]);

  const n = f.picked.length;
  const okCount = n >= limits.min_questions && n <= limits.max_questions;
  const save = async (e) => {
    e.preventDefault();
    setError('');
    if (!okCount) { setError(`Pick ${limits.min_questions} to ${limits.max_questions} questions.`); return; }
    setSaving(true);
    const body = {
      title: f.title, subject_id: Number(f.subject_id), topic_ids: f.topic_ids, question_ids: f.picked,
      duration_minutes: Number(f.duration_minutes), starts_at: new Date(f.starts_at).toISOString(),
      branch: f.branch || subject?.branch, semester: Number(f.semester || subject?.semester),
      max_warnings: Number(f.max_warnings),
    };
    try {
      const r = test ? await classTestAdmin.update(test.id, body) : await classTestAdmin.create(body);
      onSaved(r.data, !test);
    } catch (err) {
      setError(err.response?.data?.message ?? 'Could not save the class test.');
      setSaving(false);
    }
  };

  return (
    <form onSubmit={save} className="admin-card space-y-5 p-4 sm:p-6" data-testid="class-test-form" aria-labelledby="ct-form-title">
      <div className="flex items-center justify-between gap-3">
        <h2 id="ct-form-title" className="text-lg font-extrabold text-slate-900 dark:text-white">{test ? 'Edit class test' : 'New class test'}</h2>
        <button type="button" onClick={onClose} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-700" aria-label="Close"><X className="h-5 w-5" /></button>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <label className={label}>Title
          <input className={`${input} mt-1`} value={f.title} onChange={(e) => set({ title: e.target.value })} required minLength={3} maxLength={160}
            placeholder="e.g. DBMS unit test 1" data-field="title" />
        </label>
        <label className={label}>Subject
          <select className={`${input} mt-1`} value={f.subject_id} required data-field="subject"
            onChange={(e) => {
              const s = opts.subjects.find((x) => String(x.id) === e.target.value);
              set({ subject_id: e.target.value, topic_ids: [], picked: [], branch: s?.branch ?? '', semester: s?.semester ?? '' });
            }}>
            <option value="">Pick a subject…</option>
            {(opts?.subjects ?? []).map((s) => (
              <option key={s.id} value={s.id}>{s.name} ({s.branch} sem {s.semester}) · {s.questions} questions{s.visual ? `, ${s.visual} visual` : ''}</option>
            ))}
          </select>
        </label>
      </div>

      {f.subject_id && (
        <fieldset className="space-y-3">
          <legend className={label}>Questions <span className={`ml-2 rounded-full px-2 py-0.5 text-xs ${okCount ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-200' : 'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-200'}`} data-testid="picked-count">
            {n} picked ({limits.min_questions}-{limits.max_questions})</span>
          </legend>
          <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Topic filter">
            {(bank?.topics ?? []).map((t) => {
              const on = f.topic_ids.includes(t.id);
              return (
                <button key={t.id} type="button" aria-pressed={on} onClick={() => set({ topic_ids: on ? f.topic_ids.filter((x) => x !== t.id) : [...f.topic_ids, t.id] })}
                  className={`rounded-full px-3 py-1 text-xs font-bold ${on ? 'game-grad' : 'border-2 border-slate-200 text-slate-700 dark:border-slate-600 dark:text-slate-200'}`}>
                  {t.name}
                </button>
              );
            })}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {['all', 'text', 'visual'].map((k) => (
              <button key={k} type="button" aria-pressed={kind === k} onClick={() => setKind(k)}
                className={`rounded-full px-3 py-1 text-xs font-bold ${kind === k ? 'bg-slate-800 text-white dark:bg-white dark:text-slate-900' : 'border-2 border-slate-200 text-slate-700 dark:border-slate-600 dark:text-slate-200'}`}>
                {k === 'all' ? 'Text + visual' : k === 'text' ? 'Text only' : 'Visual only'}
              </button>
            ))}
            <button type="button" onClick={() => autoPick(10)} className="admin-btn ml-auto" data-action="auto-pick" disabled={!visible.length}>
              <Shuffle className="h-4 w-4" /> Pick 10 for me
            </button>
            {n > 0 && <button type="button" onClick={() => set({ picked: [] })} className="admin-btn">Clear</button>}
          </div>
          {!bank ? <p className="flex items-center gap-2 text-sm text-slate-500"><Loader2 className="h-4 w-4 animate-spin" /> Loading questions…</p> : (
            <ul className="max-h-[26rem] divide-y divide-slate-100 overflow-y-auto rounded-xl border-2 border-slate-200 dark:divide-slate-700 dark:border-slate-600" data-testid="question-bank">
              {visible.map((q) => (
                <li key={q.id}>
                  <label className="flex cursor-pointer items-start gap-3 px-3 py-2.5 hover:bg-slate-50 dark:hover:bg-slate-800">
                    <input type="checkbox" className="mt-1 h-4 w-4 shrink-0" checked={pickedSet.has(q.id)} onChange={() => toggle(q.id)} data-question={q.id} />
                    <span className="min-w-0">
                      <span className="line-clamp-2 text-sm text-slate-900 dark:text-slate-100">{q.prompt}</span>
                      <span className="mt-0.5 flex flex-wrap gap-x-2 text-xs text-slate-500 dark:text-slate-400">
                        <span>{topicName.get(q.topic_id)}</span><span>· {QTYPE[q.qtype] ?? q.qtype}</span><span>· {q.difficulty}</span>
                        {q.visual && <span className="font-bold text-purple-700 dark:text-purple-300">· Visual</span>}
                      </span>
                    </span>
                  </label>
                </li>
              ))}
              {!visible.length && <li className="px-3 py-6 text-center text-sm text-slate-500">No questions match these filters.</li>}
            </ul>
          )}
        </fieldset>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <label className={label}>Duration (minutes)
          <input type="number" className={`${input} mt-1`} min={limits.min_minutes} max={limits.max_minutes} value={f.duration_minutes}
            onChange={(e) => set({ duration_minutes: e.target.value })} required data-field="duration" />
        </label>
        <label className={label}>Tab-switch warnings
          <input type="number" className={`${input} mt-1`} min={0} max={5} value={f.max_warnings}
            onChange={(e) => set({ max_warnings: e.target.value })} required data-field="max-warnings" />
          <span className="mt-1 block text-xs font-normal text-slate-500">Leaving the test for more than 2 s gives a warning; one more after these auto-submits.</span>
        </label>
        <div>
          <label className={label}>Starts
            <input type="datetime-local" className={`${input} mt-1`} value={f.starts_at} onChange={(e) => set({ starts_at: e.target.value })} required data-field="starts" />
          </label>
          <div className="mt-1 flex gap-2 text-xs">
            {[2, 15, 60].map((m) => (
              <button key={m} type="button" onClick={() => set({ starts_at: inMinutes(m) })} className="font-bold text-brand-700 hover:underline dark:text-brand-300" data-start-in={m}>
                In {m < 60 ? `${m} min` : '1 hour'}
              </button>
            ))}
          </div>
        </div>
        <label className={`${label} lg:col-span-2`}>Audience
          <select className={`${input} mt-1`} value={f.branch && f.semester ? `${f.branch}|${f.semester}` : ''} required data-field="audience"
            onChange={(e) => { const [b, s] = e.target.value.split('|'); set({ branch: b, semester: Number(s) }); }}>
            <option value="">Branch and semester…</option>
            {audiences.map((a) => (
              <option key={`${a.branch}|${a.semester}`} value={`${a.branch}|${a.semester}`}>{a.branch} semester {a.semester} ({a.students} student{a.students === 1 ? '' : 's'})</option>
            ))}
          </select>
        </label>
      </div>

      <p className="text-sm text-slate-600 dark:text-slate-300">
        Students can join only while it runs (start to start + duration), once, with no pause and no hints. Scores do not change their mastery.
      </p>
      {error && <p className="text-sm font-semibold text-red-600" role="alert">{error}</p>}
      <div className="flex flex-wrap justify-end gap-3">
        <button type="button" onClick={onClose} className="admin-btn">Cancel</button>
        <button type="submit" disabled={saving} className="game-btn !min-h-11 !py-2 text-sm" data-action="save">
          {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <CalendarClock className="h-4 w-4" />} {test ? 'Save changes' : 'Schedule class test'}
        </button>
      </div>
    </form>
  );
}
