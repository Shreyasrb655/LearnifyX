// Averages of values that have at most `decimals` decimals. They are added as whole units: adding the decimals
// themselves loses a little, and 0 and 2.53 came out as 1.26.

/** The mean, not rounded (null for an empty list). For a number the page itself rounds. */
export function meanOf(values, decimals) {
  if (!values.length) return null;
  const unit = 10 ** decimals;
  return values.reduce((sum, v) => sum + Math.round(Number(v) * unit), 0) / (values.length * unit);
}

/** The mean with `decimals` decimals, rounded half up once. */
export function averageOf(values, decimals) {
  if (!values.length) return null;
  const unit = 10 ** decimals;
  return Math.round(values.reduce((sum, v) => sum + Math.round(Number(v) * unit), 0) / values.length) / unit;
}
