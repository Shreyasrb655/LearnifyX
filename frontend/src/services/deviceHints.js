/** logic-fixes 3.1: the User-Agent Client Hints a browser offers (null elsewhere: the server reads the UA). */
export async function deviceHints() {
  const d = typeof navigator === 'undefined' ? null : navigator.userAgentData;
  if (!d) return null;
  let model = '';
  try { model = (await d.getHighEntropyValues(['model'])).model ?? ''; } catch { /* not exposed */ }
  return { platform: d.platform ?? '', brands: (d.brands ?? []).map((b) => b.brand), model };
}
