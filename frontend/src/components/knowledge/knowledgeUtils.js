// Shared helpers for the knowledge-tracing views (student Progress Report and the admin hub).

export const KNOWLEDGE_TIP = 'Estimated chance of answering a medium question correctly. Updates as you learn.';

export const LEVELS = ['weak', 'developing', 'strong', 'unassessed'];

// Pills and bars per level, for both surfaces: the student pages use the navy theme tokens, the
// admin hub uses slate with a light and a dark variant.
export const LEVEL_STYLES = {
  student: {
    strong: { label: 'Strong', pill: 'bg-positive/15 text-positive', bar: 'bg-positive' },
    developing: { label: 'Developing', pill: 'bg-yellow-500/15 text-yellow-400', bar: 'bg-yellow-400' },
    weak: { label: 'Weak', pill: 'bg-red-500/15 text-red-400', bar: 'bg-red-400' },
    unassessed: { label: 'Not assessed', pill: 'bg-card-border text-text-muted', bar: 'bg-text-muted' },
  },
  admin: {
    strong: { label: 'Strong', pill: 'bg-cyan-50 text-cyan-700 dark:bg-cyan-400/15 dark:text-cyan-300', bar: 'bg-cyan-500' },
    developing: { label: 'Developing', pill: 'bg-amber-50 text-amber-700 dark:bg-amber-400/15 dark:text-amber-300', bar: 'bg-amber-400' },
    weak: { label: 'Weak', pill: 'bg-red-50 text-red-700 dark:bg-red-400/15 dark:text-red-300', bar: 'bg-red-500' },
    unassessed: { label: 'Not assessed', pill: 'bg-slate-100 text-slate-500 dark:bg-slate-700 dark:text-slate-400', bar: 'bg-slate-400' },
  },
};

/** Band of a 0-100 knowledge value: weak / developing / strong (null -> unassessed). */
export function levelOf(value, bands) {
  if (value === null || value === undefined || !bands) return 'unassessed';
  return value >= bands.strong_from ? 'strong' : value >= bands.weak_below ? 'developing' : 'weak';
}

// Floor, not round: the bands start at whole numbers (62, 80), so 61.9 must read 61 to match its "weak" label.
export const fmtKnowledge = (v) => (v === null || v === undefined ? '—' : `${Math.floor(v)}`);

/**
 * Overall knowledge: the average knowledge over the topics the student has started (answered at
 * least one question on). Phase 15: every overall number (dashboard, Progress report header and its
 * chart line, admin student page) is this one measure, so they always agree. Unrounded, and
 * added in whole tenths (adding 65.2 + 87.5 + 20.7 + 62.6 as decimals showed 58 for 59); show it
 * with fmtKnowledge. null before any topic is started.
 */
export function overallKnowledge(topics) {
  const started = (topics ?? []).filter((t) => t.level !== 'unassessed' && t.knowledge != null);
  return started.length ? started.reduce((n, t) => n + Math.round(10 * t.knowledge), 0) / (10 * started.length) : null;
}

/** "today", "yesterday", "5 days ago" (null -> "never"). */
export function daysAgo(value) {
  if (!value) return 'never';
  const days = Math.floor((Date.now() - new Date(value).getTime()) / 86400000);
  if (days <= 0) return 'today';
  if (days === 1) return 'yesterday';
  return `${days} days ago`;
}

export const shortDate = (value) =>
  new Date(value).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
