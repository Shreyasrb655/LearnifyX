import { useMemo, useState } from 'react';
import {
  CartesianGrid, Line, LineChart, ReferenceArea, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts';
import { shortDate } from './knowledgeUtils';

const OVERALL = '#8B5CF6'; // brand violet
const SELECTED = '#3B82F6'; // brand blue
const OTHER = '#94A3B8';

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

function ChartTooltip({ active, payload, label, topicName }) {
  if (!active || !payload?.length) return null;
  const row = payload[0].payload;
  return (
    <div className="rounded-lg px-3 py-2 text-xs shadow-lg border border-[color:var(--kc-grid)] bg-[color:var(--kc-tip)] text-[color:var(--kc-tip-text)]">
      <p className="font-semibold mb-1">
        {new Date(label).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric' })}
      </p>
      {row.overall !== null && row.overall !== undefined && (
        <p style={{ color: OVERALL }}>Overall level: {Math.round(row.overall)}</p>
      )}
      {row.selected !== null && row.selected !== undefined && (
        <p style={{ color: SELECTED }}>{topicName}: {Math.round(row.selected)}</p>
      )}
    </div>
  );
}

/**
 * Knowledge over time. The violet dashed line is the student's overall level (the student-wide part
 * of the model, which moves every topic together); the blue line is the selected topic, which adds its
 * own level and the lift from recent practice (that lift partly fades). Other topics are faint.
 */
export default function KnowledgeChart({ trajectory, initialTopicId = null, tone = 'student', subject = 'Your', weakBelow = 62 }) {
  const topics = useMemo(
    () => (trajectory?.topics ?? []).filter((t) => t.values.some((v) => v !== null)),
    [trajectory]
  );
  const [picked, setPicked] = useState(null);
  const fallback = topics.find((t) => t.topic_id === initialTopicId) ?? topics[0];
  const selected = topics.find((t) => t.topic_id === picked) ?? fallback;

  const rows = useMemo(() => {
    if (!trajectory) return [];
    return trajectory.times.map((iso, i) => {
      const row = { x: new Date(iso).getTime(), overall: trajectory.overall?.[i] ?? null };
      for (const t of topics) row[`t${t.topic_id}`] = t.values[i];
      row.selected = selected ? selected.values[i] : null;
      return row;
    });
  }, [trajectory, topics, selected]);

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
  const owner = subject === 'Your' ? 'your' : `${subject.toLowerCase()}'s`;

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
          <LineChart data={rows} margin={{ top: 8, right: 12, left: -18, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--kc-grid)" />
            <ReferenceArea y1={0} y2={weakBelow} fill="#EF4444" fillOpacity={0.05} ifOverflow="hidden" />
            <XAxis
              dataKey="x" type="number" scale="time" domain={['dataMin', 'dataMax']}
              tickFormatter={shortDate} ticks={ticks} axisLine={false} tickLine={false}
              tick={{ fill: 'var(--kc-text)', fontSize: 12 }} dy={8}
            />
            <YAxis
              domain={[0, 100]} ticks={[0, 25, 50, 75, 100]} axisLine={false} tickLine={false}
              tick={{ fill: 'var(--kc-text)', fontSize: 12 }}
            />
            <Tooltip content={<ChartTooltip topicName={selected?.topic_name} />} />
            {topics.filter((t) => t.topic_id !== selected?.topic_id).map((t) => (
              <Line
                key={t.topic_id} dataKey={`t${t.topic_id}`} stroke={OTHER} strokeOpacity={0.35} strokeWidth={1}
                dot={false} isAnimationActive={false} connectNulls={false}
              />
            ))}
            <Line dataKey="selected" stroke={SELECTED} strokeWidth={2.5} dot={false} isAnimationActive={false} />
            <Line dataKey="overall" stroke={OVERALL} strokeWidth={2.5} strokeDasharray="7 4" dot={false} isAnimationActive={false} />
          </LineChart>
        </ResponsiveContainer>
      </div>
      <div className={`mt-4 grid gap-2 sm:grid-cols-2 text-xs leading-relaxed ${chip.note}`}>
        <p className="flex gap-2">
          <span className="mt-1.5 h-0.5 w-5 shrink-0 border-t-2 border-dashed" style={{ borderColor: OVERALL }} />
          <span>
            <strong style={{ color: OVERALL }}>{subject === 'Your' ? 'Your' : `${subject}'s`} overall level.</strong>{' '}
            Every answer, on any topic, moves it, and it carries all of {owner} topics up or down together.
          </span>
        </p>
        <p className="flex gap-2">
          <span className="mt-1.5 h-0.5 w-5 shrink-0" style={{ backgroundColor: SELECTED }} />
          <span>
            <strong style={{ color: SELECTED }}>{selected?.topic_name}.</strong> Its own level on top of that. Practising
            it gives a lift, part of which fades over the next day or so. The shaded band is below {weakBelow}, the weak range.
          </span>
        </p>
      </div>
    </div>
  );
}
