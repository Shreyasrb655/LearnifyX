import { useCallback, useEffect, useRef, useState } from 'react';
import { cancelSpeech, speak } from '../voice/voice';

const CAPTION_HOLD_MS = 6000;
const REPEAT_GAP_MS = 5000;

/**
 * Steve's lines in a scene lesson: every line is spoken (unless muted) and shown as a caption whose
 * words light up as they're said. A new line cancels the current one.
 *   say(text, { pose, minor, tone, voice }) -> Promise resolving when the line ends (or is cut off).
 *   tone: the bubble style from the line's result ('success' | 'nudge' | 'plain'); voice: { rate, pitch }.
 *   minor lines are narration of small moves: skipped when the student picked "talk less".
 *   repeat lets a line be said again right away (the "again" reply); otherwise an identical line is skipped.
 * Returns { say, caption: { id, text, word, pose, tone } | null, speaking, lastLine, stop }.
 */
export function useSteveVoice(settings) {
  const settingsRef = useRef(settings);
  useEffect(() => { settingsRef.current = settings; });
  const [caption, setCaption] = useState(null);
  const [speaking, setSpeaking] = useState(false);
  const lastLine = useRef(null);
  const lastAt = useRef(0);
  const hide = useRef(null);
  const seq = useRef(0);

  const say = useCallback((text, opts = {}) => new Promise((resolve) => {
    if (!text) return resolve({ skipped: true });
    if (opts.minor && settingsRef.current.talk === 'less') return resolve({ skipped: true });
    // Never say the same line twice in a row (e.g. a hint landing right after the same hint), unless
    // the student asked to hear it again.
    if (!opts.repeat && text === lastLine.current && Date.now() - lastAt.current < REPEAT_GAP_MS) return resolve({ skipped: true });
    lastLine.current = text;
    lastAt.current = Date.now();
    clearTimeout(hide.current);
    const id = ++seq.current;
    setCaption({ id, text, word: -1, pose: opts.pose ?? 'talk', tone: opts.tone ?? 'plain' });
    speak(text, {
      muted: settingsRef.current.muted,
      ...(opts.voice ?? {}),
      onstart: () => { if (seq.current === id) setSpeaking(true); },
      onword: (i) => setCaption((c) => (c?.id === id ? { ...c, word: i } : c)),
      onend: (info) => {
        if (seq.current === id) {
          setSpeaking(false);
          setCaption((c) => (c?.id === id ? { ...c, word: text.length, pose: null } : c));
          hide.current = setTimeout(() => setCaption((c) => (c?.id === id ? null : c)), CAPTION_HOLD_MS);
        }
        resolve(info);
      },
    });
    return undefined;
  }), []);

  const stop = useCallback(() => {
    seq.current += 1;
    cancelSpeech();
    setSpeaking(false);
  }, []);

  useEffect(() => () => {
    clearTimeout(hide.current);
    cancelSpeech();
  }, []);

  return { say, caption, speaking, lastLine, stop };
}
