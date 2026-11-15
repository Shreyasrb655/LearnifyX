import { useCallback, useState } from 'react';

// Per-user voice settings in localStorage: { muted, talk: 'more' | 'less' }.
// 'more': Steve narrates every meaningful move. 'less': only mission intros, nudges and praise.
// Storage can be blocked (private mode); then the defaults apply and nothing breaks.
const DEFAULTS = { muted: false, talk: 'more' };
const keyFor = (userId) => `learnifyx.steveVoice.${userId ?? 'anon'}`;

export function readVoiceSettings(userId) {
  try {
    const raw = localStorage.getItem(keyFor(userId));
    return raw ? { ...DEFAULTS, ...JSON.parse(raw) } : { ...DEFAULTS };
  } catch {
    return { ...DEFAULTS };
  }
}

function writeVoiceSettings(userId, settings) {
  try {
    localStorage.setItem(keyFor(userId), JSON.stringify(settings));
  } catch {
    /* settings just won't persist */
  }
}

export function useVoiceSettings(userId) {
  const [settings, setSettings] = useState(() => readVoiceSettings(userId));
  const update = useCallback((patch) => {
    setSettings((s) => {
      const next = { ...s, ...patch };
      writeVoiceSettings(userId, next);
      return next;
    });
  }, [userId]);
  return [settings, update];
}
