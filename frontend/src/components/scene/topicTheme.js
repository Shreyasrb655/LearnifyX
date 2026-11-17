// Topic signature gradients for the vibrant scene theme (Phase 8).
// a -> b: the bright pair (canvas wash, progress bars and dots, result edges).
// da -> db: the deep pair, dark enough for white text at WCAG AA (header band, primary buttons, the
// headline result number). Keyed by topic id; unknown topics fall back to the SQL gradient.

export const TOPIC_THEMES = {
  42: { name: 'SQL', a: '#6366F1', b: '#1CB0F6', da: '#4F46E5', db: '#0369A1' },
  40: { name: 'Intro DB', a: '#1CB0F6', b: '#14B8A6', da: '#0369A1', db: '#0F766E' },
  41: { name: 'ER', a: '#7C3AED', b: '#EC4899', da: '#7C3AED', db: '#DB2777' },
  43: { name: 'Normalization', a: '#22C55E', b: '#1CB0F6', da: '#15803D', db: '#0369A1' },
  44: { name: 'Transactions', a: '#14B8A6', b: '#3B82F6', da: '#0F766E', db: '#2563EB' },
  45: { name: 'Agents', a: '#FFB020', b: '#FF7A1A', da: '#B45309', db: '#C2410C' },
  46: { name: 'Search', a: '#7C3AED', b: '#1CB0F6', da: '#7C3AED', db: '#0369A1' },
  47: { name: 'Informed Search', a: '#EC4899', b: '#7C3AED', da: '#DB2777', db: '#7C3AED' },
  48: { name: 'Logic', a: '#FFB020', b: '#EC4899', da: '#B45309', db: '#DB2777' },
  49: { name: 'Bayes', a: '#EC4899', b: '#FF7A1A', da: '#DB2777', db: '#C2410C' },
  50: { name: 'ML', a: '#22C55E', b: '#14B8A6', da: '#15803D', db: '#0F766E' },
};

// Topics on the vibrant theme: all 11 (Bayes was the checkpoint, approved 2026-11-17).
export const VIBRANT_TOPICS = new Set(Object.keys(TOPIC_THEMES).map(Number));

export const isVibrant = (topicId) => VIBRANT_TOPICS.has(Number(topicId));

export const topicTheme = (topicId) => TOPIC_THEMES[Number(topicId)] ?? TOPIC_THEMES[42];

/** CSS custom properties for a topic, for the style prop of a .scene-vibrant root. */
export function topicVars(topicId) {
  const t = topicTheme(topicId);
  return { '--topic-a': t.a, '--topic-b': t.b, '--topic-da': t.da, '--topic-db': t.db };
}
