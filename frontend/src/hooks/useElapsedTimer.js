import { useEffect, useRef, useState } from 'react';

function resolveStart(startedAt, nowMs) {
  const parsed = typeof startedAt === 'number' ? startedAt : Date.parse(startedAt);
  // Fall back to "now" if the server time is missing or in the future.
  return Number.isFinite(parsed) && parsed <= nowMs ? parsed : nowMs;
}

/**
 * Wall-clock test timer. Time is always derived from a fixed start timestamp, so it can't drift,
 * double-count or reset when the component re-renders (the old quiz timer restarted its interval
 * whenever answers changed). One interval for the component's lifetime.
 *
 * startedAt: ISO string / ms timestamp the attempt began (server value, so a resume keeps counting).
 * limitSeconds: optional countdown; onExpire fires once for each limit: again when time was added since, also when that is over already.
 * serverTime: the server's clock when the attempt was loaded; the timer then runs on the server's
 *   clock (offset from this device's), so a wrong phone clock cannot add or remove time.
 */
export function useElapsedTimer({ startedAt, limitSeconds = null, onExpire, running = true, serverTime = null }) {
  const [offset] = useState(() => {
    const s = serverTime == null ? NaN : Date.parse(serverTime);
    return Number.isFinite(s) ? s - Date.now() : 0;
  });
  const [startMs] = useState(() => resolveStart(startedAt, Date.now() + offset));
  const [now, setNow] = useState(() => Date.now() + offset);
  const onExpireRef = useRef(onExpire);
  const expiredAt = useRef(null); // the limit it fired for

  useEffect(() => {
    onExpireRef.current = onExpire;
  }, [onExpire]);

  useEffect(() => {
    if (!running) return undefined;
    const id = setInterval(() => setNow(Date.now() + offset), 1000);
    return () => clearInterval(id);
  }, [running, offset]);

  const elapsedSeconds = Math.max(0, Math.floor((now - startMs) / 1000));
  const remainingSeconds = limitSeconds == null ? null : Math.max(0, limitSeconds - elapsedSeconds);

  useEffect(() => {
    if (running && remainingSeconds === 0 && expiredAt.current !== limitSeconds) {
      expiredAt.current = limitSeconds;
      onExpireRef.current?.();
    }
  }, [running, remainingSeconds, limitSeconds]);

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
