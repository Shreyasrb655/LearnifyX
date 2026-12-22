/** A database average (up to six decimals) with one decimal, halves up. toFixed(1) alone shows 60.15 as 60.1. */
export const onePlace = (v) => (Math.round(Math.round(Number(v ?? 0) * 1e6) / 1e5) / 10).toFixed(1);
