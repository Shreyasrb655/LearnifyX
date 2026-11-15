import { useCallback, useEffect, useRef, useState } from 'react';
import { cancelSpeech, speak } from '../voice/voice';

const CAPTION_HOLD_MS = 6000;

/**
 * Steve's lines in a scene lesson: every line is spoken (unless muted) and shown as a caption whose
 * words light up as they're said. A new line cancels the current one.
 *   say(text, { pose, mood, minor }) -> Promise resolving when the line ends (or is cut off).
 *   minor lines are narration of small moves: skipped when the student picked "talk less".
 * Returns { say, caption: { id, text, word, pose, mood } | null, speaking, lastLine, stop }.
 */
export function useSteveVoice(settings) {
  const settingsRef = useRef(settings);
  useEffect(() => { settingsRef.current = settings; });
  const [caption, setCaption] = useState(null);
  const [speaking, setSpeaking] = useState(false);
  const lastLine = useRef(null);
  const hide = useRef(null);
  const seq = useRef(0);

  const say = useCallback((text, opts = {}) => new Promise((resolve) => {
    if (!text) return resolve({ skipped: true });
    if (opts.minor && settingsRef.current.talk === 'less') return resolve({ skipped: true });
    lastLine.current = text;
    clearTimeout(hide.current);
    const id = ++seq.current;
    setCaption({ id, text, word: -1, pose: opts.pose ?? 'talk', mood: opts.mood ?? null });
    speak(text, {
      muted: settingsRef.current.muted,
      onstart: () => { if (seq.current === id) setSpeaking(true); },
      onword: (i) => setCaption((c) => (c?.id === id ? { ...c, word: i } : c)),
      onend: (info) => {
        if (seq.current === id) {
          setSpeaking(false);
          setCaption((c) => (c?.id === id ? { ...c, word: text.length, pose: null, mood: null } : c));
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
