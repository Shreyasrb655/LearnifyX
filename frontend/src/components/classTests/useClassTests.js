import { useCallback, useEffect, useState } from 'react';
import { classTestStudent } from '../../services/classTestService';

/** Ticks once a second while mounted; returns Date.now(). */
export function useNow(ms = 1000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(t);
  }, [ms]);
  return now;
}

/** Same rule as the server's stateOf, on the server's clock (offset = server - this device). */
export function liveState(t, serverNow) {
  if (t.status === 'cancelled') return 'cancelled';
  if (serverNow < new Date(t.starts_at).getTime()) return 'scheduled';
  if (serverNow < new Date(t.ends_at).getTime()) return 'live';
  return 'finished';
}

export const CLASS_TESTS_CHANGED = 'learnifyx:class-tests-changed';

/**
 * The student's class tests (dashboard card). Refreshes every 30 s, when a notification about a
 * class test arrives (the bell fires CLASS_TESTS_CHANGED) and when a test's window opens or closes.
 */
export function useMyClassTests() {
  const [data, setData] = useState(null);
  const [offset, setOffset] = useState(0);
  const load = useCallback(() => classTestStudent.mine()
    .then((r) => { setData(r.data.tests); setOffset(new Date(r.data.server_time).getTime() - Date.now()); })
    .catch(() => setData((d) => d ?? [])), []);
  useEffect(() => {
    load();
    const t = setInterval(load, 30000);
    window.addEventListener(CLASS_TESTS_CHANGED, load);
    return () => { clearInterval(t); window.removeEventListener(CLASS_TESTS_CHANGED, load); };
  }, [load]);
  return { tests: data, offset, reload: load };
}
