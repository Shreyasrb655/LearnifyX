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
