// Steve's voice: one friendly, neutral English voice for the whole app via the Web Speech API
// (speechSynthesis). Works offline and with every backend service off: it's all in the browser.
// A new line always cancels the one being spoken. Where speech isn't available (or is muted) the
// caller still gets onstart/onend on a reading-time timer, so captions stay in sync either way.

const synth = typeof window !== 'undefined' && 'speechSynthesis' in window ? window.speechSynthesis : null;
export const canSpeak = Boolean(synth && typeof window.SpeechSynthesisUtterance === 'function');

// Most natural-sounding neutral English voices first; anything English after; the browser default last.
const PREFERRED = [
  /google us english/i, /microsoft (aria|jenny|guy|ava|andrew|emma|brian).*online/i, /samantha/i,
  /microsoft (aria|jenny|zira)/i, /google uk english female/i, /karen/i, /daniel/i, /microsoft (david|mark)/i,
];

let chosen = null;
function pickVoice() {
  if (!canSpeak) return null;
  const voices = synth.getVoices();
  if (!voices.length) return null;
  for (const re of PREFERRED) {
    const v = voices.find((x) => re.test(x.name) && /^en/i.test(x.lang));
    if (v) return v;
  }
  return voices.find((v) => /^en[-_]US/i.test(v.lang)) ?? voices.find((v) => /^en/i.test(v.lang)) ?? null;
}
if (canSpeak) {
  chosen = pickVoice();
  synth.addEventListener?.('voiceschanged', () => { chosen = pickVoice(); });
}
export const voiceName = () => chosen?.name ?? (canSpeak ? 'browser default' : 'none');

/** About how long a line takes to read or say, for captions when there's no audio. */
export const readingMs = (text) => Math.min(9000, Math.max(1600, String(text).split(/\s+/).length * 330 + 500));

let current = null; // { cancel }
let blocked = false; // the browser refused to speak before a user gesture

/** Stop whatever Steve is saying (the onend of that line still fires, with { cancelled: true }). */
export function cancelSpeech() {
  const c = current;
  current = null;
  c?.cancel();
}

/**
 * Say a line. Cancels the current one first.
 *   muted: no audio, timed captions only.
 *   rate / pitch: Phase 9 result voices (engine/reactions.js VOICE); defaults are Steve's usual voice.
 *   onstart(), onword(charIndex) (only with real speech), onend({ cancelled, spoken })
 * Returns a cancel function.
 */
export function speak(text, { muted = false, rate = 1.02, pitch = 1.05, onstart, onword, onend } = {}) {
  cancelSpeech();
  let done = false;
  let timer = null;
  const finish = (info) => {
    if (done) return;
    done = true;
    clearTimeout(timer);
    if (current?.token === token) current = null;
    onend?.(info);
  };
  const token = {};
  const fallback = () => {
    onstart?.();
    timer = setTimeout(() => finish({ cancelled: false, spoken: false }), readingMs(text));
  };

  if (!canSpeak || muted || blocked) {
    fallback();
    current = { token, cancel: () => finish({ cancelled: true, spoken: false }) };
    return current.cancel;
  }

  synth.cancel(); // also clears anything stuck in Chrome's queue
  const u = new SpeechSynthesisUtterance(text);
  if (chosen) u.voice = chosen;
  u.lang = chosen?.lang ?? 'en-US';
  u.rate = rate;
  u.pitch = pitch;
  let started = false;
  let fellBack = false;
  u.onstart = () => { started = true; onstart?.(); };
  u.onboundary = (e) => { if (e.name === 'word' || e.name === undefined) onword?.(e.charIndex); };
  u.onend = () => { if (!fellBack) finish({ cancelled: false, spoken: true }); };
  u.onerror = (e) => {
    if (done || fellBack) return;
    // 'not-allowed': no user gesture yet. Fall back to timed captions until the next tap.
    if (e.error === 'not-allowed') blocked = true;
    if (e.error === 'interrupted' || e.error === 'canceled') return finish({ cancelled: true, spoken: started });
    if (!started) { fallback(); return undefined; }
    return finish({ cancelled: false, spoken: started });
  };
  // Some engines never fire onstart/onend (no voices installed, background tab): a safety net.
  timer = setTimeout(() => {
    if (!started) { fellBack = true; synth.cancel(); fallback(); }
  }, 2500);
  const watchdog = setTimeout(() => finish({ cancelled: false, spoken: started }), readingMs(text) * 2.5 + 4000);
  current = {
    token,
    cancel: () => {
      clearTimeout(watchdog);
      synth.cancel();
      finish({ cancelled: true, spoken: started });
    },
  };
  u.addEventListener('end', () => clearTimeout(watchdog));
  synth.speak(u);
  return current.cancel;
}

// Once the student taps anything, speech is allowed again (Chrome's autoplay rule).
if (typeof window !== 'undefined') {
  window.addEventListener('pointerdown', () => { blocked = false; }, { passive: true });
  window.addEventListener('keydown', () => { blocked = false; }, { passive: true });
}
