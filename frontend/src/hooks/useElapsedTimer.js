import { useEffect, useRef, useState } from 'react';

function resolveStart(startedAt) {
  const parsed = typeof startedAt === 'number' ? startedAt : Date.parse(startedAt);
  // Fall back to "now" if the server time is missing or in the future (clock skew).
  return Number.isFinite(parsed) && parsed <= Date.now() ? parsed : Date.now();
}

/**
 * Wall-clock test timer. Time is always derived from a fixed start timestamp, so it can't drift,
 * double-count or reset when the component re-renders (the old quiz timer restarted its interval
 * whenever answers changed). One interval for the component's lifetime.
 *
 * startedAt: ISO string / ms timestamp the attempt began (server value, so a resume keeps counting).
 * limitSeconds: optional countdown; onExpire fires once when it runs out.
 */
export function useElapsedTimer({ startedAt, limitSeconds = null, onExpire, running = true }) {
  const [startMs] = useState(() => resolveStart(startedAt));
  const [now, setNow] = useState(() => Date.now());
  const onExpireRef = useRef(onExpire);
  const expired = useRef(false);

  useEffect(() => {
    onExpireRef.current = onExpire;
  }, [onExpire]);

  useEffect(() => {
    if (!running) return undefined;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [running]);

  const elapsedSeconds = Math.max(0, Math.floor((now - startMs) / 1000));
  const remainingSeconds = limitSeconds == null ? null : Math.max(0, limitSeconds - elapsedSeconds);

  useEffect(() => {
    if (running && remainingSeconds === 0 && !expired.current) {
      expired.current = true;
      onExpireRef.current?.();
    }
  }, [running, remainingSeconds]);

  return { elapsedSeconds, remainingSeconds };
}

export function formatSeconds(total) {
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const mm = String(m).padStart(2, '0');
  const ss = String(s).padStart(2, '0');
  return h ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}
