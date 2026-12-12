/**
 * A validated whole number to write into SQL text, for LIMIT / OFFSET. TiDB (production) rejects a
 * bound parameter there ("Incorrect arguments to LIMIT"), while local MariaDB accepts it, so these
 * values are never bound: they are clamped integers, so inlining them is safe.
 */
export function sqlInt(value, { min = 0, max = 100000, fallback = min } = {}) {
  const n = Number.parseInt(value, 10);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}
