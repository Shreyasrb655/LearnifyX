import { useMemo, useState } from 'react';
import {
  CartesianGrid, Line, LineChart, ReferenceArea, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts';
import { shortDate } from './knowledgeUtils';

const OVERALL = '#8B5CF6'; // brand violet
const SELECTED = '#3B82F6'; // brand blue
// A practice or test session: a topic's answers (and study) less than this far apart are one event.
const SESSION_GAP_MS = 30 * 60 * 1000;

// Colors the chart reads, set per surface by the wrapper (navy tokens on student pages, slate in admin).
const TONE = {
  student: '[--kc-grid:var(--color-card-border)] [--kc-text:var(--color-text-muted)] [--kc-tip:var(--color-card-bg)] [--kc-tip-text:var(--color-text-main)]',
  admin: '[--kc-grid:#e2e8f0] [--kc-text:#64748b] [--kc-tip:#ffffff] [--kc-tip-text:#0f172a] dark:[--kc-grid:#334155] dark:[--kc-text:#94a3b8] dark:[--kc-tip:#1e293b] dark:[--kc-tip-text:#f1f5f9]',
};
const CHIP = {
  student: {
    on: 'bg-sage-accent text-btn-primary-text border-sage-accent',
    off: 'border-card-border text-text-muted hover:text-text-main',
    note: 'text-text-muted',
  },
  admin: {
    on: 'bg-brand-600 text-white border-brand-600',
    off: 'border-slate-200 text-slate-600 hover:text-slate-900 dark:border-slate-700 dark:text-slate-400 dark:hover:text-white',
    note: 'text-slate-500 dark:text-slate-400',
  },
};

const fmtWhen = (ms, exact) => new Date(ms).toLocaleString('en-US', exact
  ? { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }
  : { month: 'short', day: 'numeric', hour: 'numeric' });

/** Short name for the line-end label: "SQL and Relational Algebra" -> "SQL". */
function shortTopic(name = '') {
  let s = name.replace(/^(Introduction to|The)\s+/i, '').split(' and ')[0].trim();
  if (s.length > 16) s = s.split(' ')[0];
  return s;
}

/** Group a topic's answers and study sessions into sessions: one dot each, at the session's last event. */
function sessionsOf(events = []) {
  const out = [];
  for (const e of events) {
    const at = new Date(e.at).getTime();
    let cur = out[out.length - 1];
    if (cur && at - cur.at <= SESSION_GAP_MS) {
      cur.at = at;
      cur.knowledge = e.knowledge;
    } else {
      cur = { at, knowledge: e.knowledge, answers: 0, correct: 0, studied: false };
      out.push(cur);
    }
    if (e.kind === 'answer') {
      cur.answers += 1;
      cur.correct += e.correct ? 1 : 0;
    } else cur.studied = true;
  }
  return out.map((s) => {
    const answered = s.answers ? `Answered ${s.answers} question${s.answers === 1 ? '' : 's'}, ${s.correct} right` : '';
    const label = s.studied ? (answered ? `${answered}, then studied` : 'Studied this topic') : answered;
    return { ...s, label };
  });
}

function ChartTooltip({ active, payload, topicName }) {
  if (!active || !payload?.length) return null;
  const row = payload[0].payload;
  return (
    <div className="rounded-lg px-3 py-2 text-xs shadow-lg border border-[color:var(--kc-grid)] bg-[color:var(--kc-tip)] text-[color:var(--kc-tip-text)]">
      <p className="font-semibold mb-1">{fmtWhen(row.x, Boolean(row.event))}</p>
      {row.event && <p className="mb-1">{row.event}</p>}
      {row.selected !== null && row.selected !== undefined && (
        <p style={{ color: SELECTED }}>{topicName}: {Math.floor(row.selected)}</p>
      )}
      {row.overall !== null && row.overall !== undefined && (
        <p style={{ color: OVERALL }}>Overall knowledge: {Math.floor(row.overall)}</p>
      )}
    </div>
  );
}

/** Dot on the selected line where a test, practice or study session happened. */
function EventDot({ cx, cy, payload, index }) {
  if (!payload?.event || cx == null || cy == null) return <g key={`d${index}`} />;
  return (
    <circle key={`d${index}`} className="kc-event" cx={cx} cy={cy} r={4.5} fill={SELECTED} stroke="var(--kc-tip)" strokeWidth={2} />
  );
}

/** Line `label` that draws "Name 51" beside the line's last point only. */
const endLabel = (lastIndex, dy, name, color) => function EndLabel({ x, y, index, value }) {
  if (index !== lastIndex || value === null || value === undefined) return null;
  return (
    <text className="kc-end" x={x + 6} y={y + dy} dy={4} fill={color} fontSize={11} fontWeight={600}>
      {name} {Math.floor(value)}
    </text>
  );
};

const PLOT_PX = 250; // about the plot height inside the h-72 chart, for pushing the end labels apart

/**
 * Phase 15: one overall measure. `current` is the knowledge state's topic list (GET kt state) for the
 * same student. The overall line is the average of the started topics' lines (overallKnowledge, the
 * number the page header shows), and the last ("now") point of every line is the state's own value,
 * so the line ends exactly at the header's number and each topic's line at its card's number.
 */
export default function KnowledgeChart({ trajectory, current = null, initialTopicId = null, tone = 'student', weakBelow = 62 }) {
  const traj = useMemo(() => {
    if (!trajectory) return trajectory;
    const now = new Map((current ?? []).map((t) => [Number(t.topic_id), t]));
    const last = trajectory.times.length - 1;
    const topicsIn = trajectory.topics.map((t) => {
      const c = now.get(Number(t.topic_id));
      if (!c || last < 0 || t.values[last] == null || c.knowledge == null) return t;
      const values = [...t.values];
      values[last] = c.knowledge;
      return { ...t, values };
    });
    // Started = answered at least once (a topic with only a study session has a line but no estimate).
    const counted = current
      ? topicsIn.filter((t) => now.get(Number(t.topic_id))?.level !== 'unassessed')
      : topicsIn;
    const overall = trajectory.times.map((_, i) => {
      const vals = counted.map((t) => t.values[i]).filter((v) => v !== null && v !== undefined);
      return vals.length ? vals.reduce((n, v) => n + v, 0) / vals.length : null;
    });
    return { ...trajectory, topics: topicsIn, overall };
  }, [trajectory, current]);
  const topics = useMemo(
    () => (traj?.topics ?? []).filter((t) => t.values.some((v) => v !== null)),
    [traj]
  );
  const [picked, setPicked] = useState(null);
  const fallback = topics.find((t) => t.topic_id === initialTopicId) ?? topics[0];
  const selected = topics.find((t) => t.topic_id === picked) ?? fallback;

  const rows = useMemo(() => {
    if (!traj) return [];
    const base = traj.times.map((iso, i) => ({
      x: new Date(iso).getTime(),
      overall: traj.overall?.[i] ?? null,
      selected: selected ? selected.values[i] : null,
    }));
    if (!selected || !base.length) return base;
    // One row per session, at its time, with the topic's level right after it, so the dot sits on the
    // line. The overall level there is read off the samples either side.
    const last = base[base.length - 1].x;
    const extra = sessionsOf(selected.events)
      .filter((e) => e.at >= base[0].x && e.at <= last)
      .map((e) => {
        const j = base.findIndex((r) => r.x >= e.at);
        const p = base[Math.max(0, j - 1)];
        const q = base[j];
        let overall = q.overall ?? p.overall;
        if (p.overall != null && q.overall != null && q.x > p.x) {
          overall = p.overall + ((e.at - p.x) / (q.x - p.x)) * (q.overall - p.overall);
        }
        return { x: e.at, overall, selected: e.knowledge, event: e.label };
      });
    return [...base, ...extra].sort((p, q) => p.x - q.x);
  }, [traj, selected]);

  // y-axis: from 10 under the lowest value shown (rounded down to a ten) up to 100.
  const yMin = useMemo(() => {
    const vals = rows.flatMap((r) => [r.selected, r.overall]).filter((v) => v !== null && v !== undefined);
    if (!vals.length) return 0;
    return Math.max(0, Math.floor((Math.min(...vals) - 10) / 10) * 10);
  }, [rows]);
  const yTicks = useMemo(() => {
    const step = 100 - yMin > 60 ? 20 : 10;
    const out = [];
    for (let v = 100; v >= yMin; v -= step) out.unshift(v);
    return out;
  }, [yMin]);

  // Value labels at the right end of each line, pushed apart when they would overlap.
  const ends = useMemo(() => {
    const lastOf = (key) => {
      for (let i = rows.length - 1; i >= 0; i -= 1) if (rows[i][key] !== null && rows[i][key] !== undefined) return i;
      return -1;
    };
    const sel = lastOf('selected');
    const ovr = lastOf('overall');
    let selDy = 0;
    if (sel >= 0 && ovr >= 0) {
      const gap = (rows[sel].selected - rows[ovr].overall) * (PLOT_PX / (100 - yMin)); // > 0: topic line higher
      if (Math.abs(gap) < 14) selDy = (gap >= 0 ? -1 : 1) * (14 - Math.abs(gap)) / 2;
    }
    return { sel, ovr, selDy, ovrDy: -selDy };
  }, [rows, yMin]);

  // One tick a week (or every few days on a short history), at midnight.
  const ticks = useMemo(() => {
    if (rows.length < 2) return undefined;
    const first = new Date(rows[0].x);
    first.setHours(0, 0, 0, 0);
    const last = rows[rows.length - 1].x;
    const spanDays = (last - first.getTime()) / 86400000;
    const every = spanDays > 21 ? 7 : spanDays > 7 ? 3 : 1;
    const out = [];
    for (let d = new Date(first); d.getTime() <= last; d.setDate(d.getDate() + every)) {
      if (d.getTime() >= rows[0].x) out.push(d.getTime());
    }
    return out;
  }, [rows]);

  const chip = CHIP[tone];
  if (!topics.length) {
    return (
      <p className={`text-sm py-10 text-center ${chip.note}`}>
        The chart starts after the first topic test or study session.
      </p>
    );
  }
  const selShort = shortTopic(selected?.topic_name);
  const endText = (name, i, key) => (i >= 0 ? `${name} ${Math.floor(rows[i][key])}` : '');
  const longest = Math.max(endText(selShort, ends.sel, 'selected').length, endText('Overall', ends.ovr, 'overall').length);
  const endMargin = Math.max(12, Math.ceil(longest * 6.6) + 12);

  return (
    <div className={TONE[tone]}>
      <div className="flex flex-wrap gap-1.5 mb-4" role="group" aria-label="Topic to highlight">
        {topics.map((t) => (
          <button
            key={t.topic_id}
            type="button"
            onClick={() => setPicked(t.topic_id)}
            aria-pressed={selected?.topic_id === t.topic_id}
            className={`px-2.5 py-1 rounded-full border text-xs font-medium transition-colors ${selected?.topic_id === t.topic_id ? chip.on : chip.off}`}
          >
            {t.topic_name}
          </button>
        ))}
      </div>
      <div className="h-72 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={rows} margin={{ top: 10, right: endMargin, left: -18, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--kc-grid)" />
            <ReferenceArea y1={yMin} y2={weakBelow} fill="#EF4444" fillOpacity={0.05} ifOverflow="hidden" />
            <XAxis
              dataKey="x" type="number" scale="time" domain={['dataMin', 'dataMax']}
              tickFormatter={shortDate} ticks={ticks} axisLine={false} tickLine={false}
              tick={{ fill: 'var(--kc-text)', fontSize: 12 }} dy={8}
            />
            <YAxis
              domain={[yMin, 100]} ticks={yTicks} allowDataOverflow axisLine={false} tickLine={false}
              tick={{ fill: 'var(--kc-text)', fontSize: 12 }}
            />
            <Tooltip content={<ChartTooltip topicName={selected?.topic_name} />} />
            <Line
              dataKey="overall" stroke={OVERALL} strokeWidth={2.5} strokeDasharray="7 4" dot={false}
              activeDot={{ r: 4, fill: OVERALL, stroke: 'var(--kc-tip)', strokeWidth: 2 }}
              isAnimationActive={false} connectNulls
              label={endLabel(ends.ovr, ends.ovrDy, 'Overall', OVERALL)}
            />
            <Line
              dataKey="selected" stroke={SELECTED} strokeWidth={2.5} dot={EventDot}
              activeDot={{ r: 5, fill: SELECTED, stroke: 'var(--kc-tip)', strokeWidth: 2 }}
              isAnimationActive={false} connectNulls
              label={endLabel(ends.sel, ends.selDy, selShort, SELECTED)}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
      <div className={`mt-4 grid gap-1.5 text-xs leading-relaxed ${chip.note}`}>
        <p className="flex items-start gap-2">
          <span className="mt-2 h-0.5 w-5 shrink-0 border-t-2 border-dashed" style={{ borderColor: OVERALL }} />
          <span><strong style={{ color: OVERALL }}>Overall knowledge:</strong> the average of {tone === 'admin' ? 'the student’s' : 'your'} started topics, the same number as overall knowledge above</span>
        </p>
        <p className="flex items-start gap-2">
          <span className="mt-2 h-0.5 w-5 shrink-0" style={{ backgroundColor: SELECTED }} />
          <span>
            <strong style={{ color: SELECTED }}>{selected?.topic_name}:</strong> this topic&apos;s own level. Practice lifts it; part of the lift fades.
          </span>
        </p>
      </div>
    </div>
  );
}
