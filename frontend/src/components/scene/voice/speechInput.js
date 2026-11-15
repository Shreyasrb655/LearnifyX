import { useCallback, useEffect, useRef, useState } from 'react';

// Push-to-talk for Steve (SpeechRecognition / webkitSpeechRecognition). Short replies are handled
// here in the browser; everything else is handed to the caller (which sends it to Ask Steve).
// Feature-detected: Brave ships the constructor but its recognition never works, so it counts as
// unavailable, and so does any browser after a 'network' / 'not-allowed' / 'service-not-allowed' error.

const Recognition = typeof window !== 'undefined' ? (window.SpeechRecognition ?? window.webkitSpeechRecognition) : undefined;
const isBrave = () => typeof navigator !== 'undefined' && Boolean(navigator.brave);
export const micSupported = () => Boolean(Recognition) && !isBrave();

const INTENTS = [
  ['yes', /^(yes|yeah|yep|yup|sure|ok(ay)?|correct|right)\b/],
  ['no', /^(no|nope|nah|not really)\b/],
  ['again', /\b(again|repeat|say that again|what did you say|pardon)\b/],
  ['hint', /\b(hint|help|stuck|clue|show me)\b/],
  ['next', /\b(next|continue|go on|move on|skip)\b/],
];

/** 'yes' | 'no' | 'again' | 'hint' | 'next' for a short reply, else null. */
export function localIntent(transcript) {
  const t = String(transcript ?? '').trim().toLowerCase().replace(/[.!?,]/g, '');
  if (!t || t.split(/\s+/).length > 5) return null;
  for (const [intent, re] of INTENTS) if (re.test(t)) return intent;
  return null;
}

/**
 * { supported, listening, start, stop, error }. onResult(transcript) fires once per press with the
 * final text. Unsupported -> supported is false and the caller shows tap chips instead.
 */
export function useSpeechInput(onResult) {
  const [supported, setSupported] = useState(micSupported);
  const [listening, setListening] = useState(false);
  const [error, setError] = useState(null);
  const rec = useRef(null);
  const latest = useRef(onResult);
  useEffect(() => { latest.current = onResult; });

  const stop = useCallback(() => {
    try { rec.current?.stop(); } catch { /* already stopped */ }
  }, []);

  const start = useCallback(() => {
    if (!supported || listening) return;
    let r;
    try {
      r = new Recognition();
    } catch {
      setSupported(false);
      return;
    }
    r.lang = 'en-US';
    r.interimResults = false;
    r.maxAlternatives = 1;
    r.continuous = false;
    let heard = '';
    r.onresult = (e) => { heard = Array.from(e.results).map((x) => x[0]?.transcript ?? '').join(' ').trim(); };
    r.onerror = (e) => {
      setError(e.error);
      if (['network', 'not-allowed', 'service-not-allowed', 'audio-capture'].includes(e.error)) setSupported(false);
    };
    r.onend = () => {
      setListening(false);
      rec.current = null;
      if (heard) latest.current?.(heard);
    };
    rec.current = r;
    setError(null);
    setListening(true);
    try {
      r.start();
    } catch {
      setListening(false);
      setSupported(false);
    }
  }, [supported, listening]);

  useEffect(() => () => { try { rec.current?.abort(); } catch { /* ignore */ } }, []);

  return { supported, listening, start, stop, error };
}
