import { Link } from 'react-router';
import { topicVars } from '../scene/topicTheme';
import { onePlace } from './onePlace';

/**
 * Phase 15 Part 2: the admin pages' share of the game look. Topic-gradient hero headers and KPI
 * tiles (white text only on the deep gradient pair, AA), chunky section cards with a gradient icon
 * header, horizontal meter bars and status chips. Every piece works in the admin light and dark modes.
 *
 * `tone` picks a topic gradient (topicTheme.js): 42 indigo-sky, 40 sky-teal, 41 violet-pink,
 * 43 green-sky, 44 teal-blue, 45 amber-orange, 47 pink-violet, 49 pink-orange, 50 green-teal.
 */
const TONES = { blue: 42, teal: 40, violet: 41, green: 43, ocean: 44, amber: 45, pink: 47, red: 49, mint: 50 };
const toneVars = (tone) => topicVars(TONES[tone] ?? tone ?? 42);

/** Page header on a topic gradient: icon coin, title, one line of context, actions on the right. */
export function PageHero({ icon: Icon, title, subtitle, tone = 'blue', children, className = '' }) {
  return (
    <header className={`admin-hero game-hero px-5 py-5 sm:px-7 sm:py-6 ${className}`} style={toneVars(tone)}>
      <div className="relative flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <div className="flex min-w-0 items-center gap-4">
          {Icon && (
            <span className="path-node h-12 w-12 shrink-0 bg-white/20 !border-b-4" aria-hidden="true">
              <Icon className="h-6 w-6 text-white" />
            </span>
          )}
          <div className="min-w-0">
            <h1 className="text-2xl font-black tracking-tight text-white sm:text-3xl">{title}</h1>
            {subtitle && <p className="mt-1 text-sm font-medium text-white">{subtitle}</p>}
          </div>
        </div>
        {children && <div className="flex flex-wrap items-center gap-2 md:justify-end">{children}</div>}
      </div>
    </header>
  );
}

/** A page title inside a card (the content pages): gradient icon coin, bold title, item count. */
export function AdminTitle({ icon: Icon, tone = 'blue', count, children }) {
  return (
    <div className="flex min-w-0 items-center gap-3">
      {Icon && (
        <span className="path-node game-grad h-11 w-11 shrink-0 !border-b-4" style={toneVars(tone)} aria-hidden="true">
          <Icon className="h-5 w-5 text-white" />
        </span>
      )}
      <h1 className="min-w-0 text-2xl font-black tracking-tight text-slate-900 dark:text-white">{children}</h1>
      {count != null && <Chip tone="slate">{count}</Chip>}
    </div>
  );
}

/** KPI tile on a topic gradient. `to` makes the whole tile a link. */
export function GradTile({ label, value, hint, icon: Icon, tone = 'blue', to, testid }) {
  const body = (
    <div className="game-hero flex h-full flex-col p-4 sm:p-5" style={toneVars(tone)} data-testid={testid}>
      <div className="relative flex items-start justify-between gap-3">
        <p className="min-w-0 text-sm font-bold text-white">{label}</p>
        {Icon && (
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-black/20" aria-hidden="true">
            <Icon className="h-5 w-5 text-white" />
          </span>
        )}
      </div>
      <p className="relative mt-1 text-3xl font-black tabular-nums text-white sm:text-4xl">{value}</p>
      {hint && <p className="relative mt-auto pt-2 text-xs font-medium text-white">{hint}</p>}
    </div>
  );
  return to ? (
    <Link to={to} className="block h-full rounded-[1.75rem] transition-transform hover:-translate-y-0.5 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-400 motion-reduce:transition-none">
      {body}
    </Link>
  ) : body;
}

/** Chunky card with a clear header: gradient icon tile, bold title, a line of context, an action. */
export function Section({ icon: Icon, title, subtitle, action, tone = 'blue', className = '', children, as: Tag = 'section' }) {
  return (
    <Tag className={`admin-card min-w-0 p-5 sm:p-6 ${className}`}>
      {(title || action) && (
        <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
          <div className="flex min-w-0 items-start gap-3">
            {Icon && (
              <span className="game-grad mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-xl" style={toneVars(tone)} aria-hidden="true">
                <Icon className="h-5 w-5 text-white" />
              </span>
            )}
            <div className="min-w-0">
              {title && <h2 className="text-lg font-extrabold leading-snug text-slate-900 dark:text-white">{title}</h2>}
              {subtitle && <p className="mt-0.5 text-sm text-slate-600 dark:text-slate-300">{subtitle}</p>}
            </div>
          </div>
          {action}
        </div>
      )}
      {children}
    </Tag>
  );
}

const CHIP = {
  red: 'bg-red-100 text-red-800 dark:bg-red-500/20 dark:text-red-200',
  amber: 'bg-amber-100 text-amber-900 dark:bg-amber-400/20 dark:text-amber-100',
  green: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-200',
  cyan: 'bg-cyan-100 text-cyan-800 dark:bg-cyan-400/20 dark:text-cyan-100',
  blue: 'bg-blue-100 text-blue-800 dark:bg-blue-500/20 dark:text-blue-100',
  violet: 'bg-violet-100 text-violet-800 dark:bg-violet-500/20 dark:text-violet-100',
  slate: 'bg-slate-200 text-slate-800 dark:bg-slate-600/70 dark:text-slate-100',
};

/** Small status chip. */
export function Chip({ tone = 'slate', className = '', children }) {
  return (
    <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-bold tabular-nums ${CHIP[tone] ?? CHIP.slate} ${className}`}>
      {children}
    </span>
  );
}

/** A test-score chip coloured by how good it is (80+ green, 60+ amber, below red). */
export function ScoreChip({ pct, className = '' }) {
  const v = Number(pct ?? 0);
  return <Chip tone={v >= 80 ? 'green' : v >= 60 ? 'amber' : 'red'} className={className}>{onePlace(v)}%</Chip>;
}

/** Rank coin (1, 2, 3...) on a topic gradient. */
export function RankCoin({ n, tone = 'blue' }) {
  return (
    <span className="game-grad grid h-8 w-8 shrink-0 place-items-center rounded-full border-b-[3px] border-black/30 text-sm font-black tabular-nums" style={toneVars(tone)}>
      {n}
    </span>
  );
}

/** A horizontal bar: `value` of `max`, with an optional dashed marker (e.g. a 60% threshold). */
export function Meter({ value, max = 100, barClass = 'game-grad-bright', marker = null, label }) {
  const pct = Math.max(0, Math.min(100, (100 * Number(value ?? 0)) / (max || 1)));
  return (
    <div className="relative h-3 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700" role={label ? 'img' : undefined} aria-label={label}>
      <div className={`h-full rounded-full ${barClass}`} style={{ width: `${pct}%` }} />
      {marker != null && (
        <span className="absolute inset-y-0 border-l-2 border-dashed border-slate-500 dark:border-slate-300" style={{ left: `${(100 * marker) / (max || 1)}%` }} aria-hidden="true" />
      )}
    </div>
  );
}
