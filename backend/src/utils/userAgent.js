// Phase 13: a short, human label for a login's device from its User-Agent ("Chrome on Android").
// Deliberately small: enough to tell a student's phone from their laptop, not a full UA parser.

const BROWSERS = [
  [/Edg(e|A|iOS)?\//, 'Edge'],
  [/OPR\/|Opera/, 'Opera'],
  [/SamsungBrowser\//, 'Samsung Internet'],
  [/Firefox\/|FxiOS\//, 'Firefox'],
  [/CriOS\/|Chrome\//, 'Chrome'],
  [/Version\/[\d.]+.*Safari\//, 'Safari'],
];

const SYSTEMS = [
  [/iPad/, 'iPad'],
  [/iPhone|iPod/, 'iPhone'],
  [/Android/, 'Android'],
  [/Windows NT/, 'Windows'],
  [/CrOS/, 'ChromeOS'],
  [/Mac OS X|Macintosh/, 'macOS'],
  [/Linux/, 'Linux'],
];

export function describeUserAgent(ua) {
  const s = String(ua || '');
  if (!s) return { label: 'Unknown device', type: 'unknown' };
  const browser = (BROWSERS.find(([re]) => re.test(s)) || [null, null])[1];
  const os = (SYSTEMS.find(([re]) => re.test(s)) || [null, null])[1];
  let type = 'desktop';
  if (/iPad|Tablet/.test(s) || (/Android/.test(s) && !/Mobile/.test(s))) type = 'tablet';
  else if (/Mobi|iPhone|iPod|Android/.test(s)) type = 'mobile';
  if (!browser && !os) {
    // Scripts and tools (curl, node) still get a recognisable label.
    const tool = s.split(/[\s/]/)[0].slice(0, 40);
    return { label: tool ? `Script or app (${tool})` : 'Unknown device', type: 'unknown' };
  }
  // "Chrome on Android phone", "Safari on iPad", "Edge on Windows computer".
  const kind = type === 'mobile' && os === 'Android' ? ' phone'
    : type === 'tablet' && os === 'Android' ? ' tablet'
      : type === 'desktop' && os && !['macOS', 'ChromeOS'].includes(os) ? ' computer' : '';
  const label = browser && os ? `${browser} on ${os}${kind}` : (browser || os);
  return { label, type };
}

// logic-fixes 3.1: "Android · Chrome", "Windows · Edge" (+ model when the browser exposes one). Uses the
// User-Agent Client Hints the page sends when it has them, else the User-Agent string.
const tidy = (v) => String(v ?? '').replace(/[^\w .+\-()]/g, '').trim().slice(0, 32);
const HINT_BROWSER = [[/edge/i, 'Edge'], [/opera|^opr/i, 'Opera'], [/samsung/i, 'Samsung Internet'], [/brave/i, 'Brave'], [/chrome/i, 'Chrome'], [/chromium/i, 'Chromium']];

export function deviceLabel(hints, ua) {
  const s = String(ua || '');
  const brands = Array.isArray(hints?.brands) ? hints.brands.map((b) => String(b).slice(0, 40)).filter((b) => !/not.?a.?brand/i.test(b)) : [];
  const hinted = HINT_BROWSER.find(([re]) => brands.some((b) => re.test(b)))?.[1];
  const browser = hinted ?? (BROWSERS.find(([re]) => re.test(s)) || [null, null])[1];
  const platform = tidy(hints?.platform);
  const os = platform || (SYSTEMS.find(([re]) => re.test(s)) || [null, null])[1];
  const model = tidy(hints?.model);
  const label = [os, browser].filter(Boolean).join(' · ') || describeUserAgent(s).label;
  return model && model !== 'K' ? `${label} · ${model}` : label;
}
