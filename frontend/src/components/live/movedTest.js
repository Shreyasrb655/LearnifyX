import { useEffect, useState } from 'react';
import { assessmentService } from '../../services/assessmentService';
import { cacheResult, clearDraft, readCachedResult } from '../assessment/assessmentUtils';

/** The test was handed in already, here or on another page: show the stored result (or the one this page still has). */
export async function finishedElsewhere(attemptId, onComplete) {
  clearDraft(attemptId);
  const stored = await assessmentService.getResult(attemptId).then((r) => r.data).catch(() => null);
  onComplete(stored ?? readCachedResult(attemptId), { alreadySubmitted: true });
}

/** The page that is in use hands in first. */
export const HAND_IN_AFTER_MS = 20000;
const MAX_TRIES = 30;

/**
 * The time is up on a page that is paused because the test is open somewhere else: that device may be switched off, so
 * after a moment this page asks the server to hand in what is saved. It sends no answers of its own.
 */
export function useMovedHandIn({ moved, timeIsUp, attempt, extend, onComplete }) {
  const { attempt_id: attemptId, page } = attempt;
  const [tries, setTries] = useState(0);
  const waiting = moved && timeIsUp && tries < MAX_TRIES;
  useEffect(() => {
    if (!waiting) return undefined;
    const t = setTimeout(async () => {
      try {
        const res = await assessmentService.submit(attemptId, [], null, { page, savedOnly: true });
        clearDraft(attemptId);
        cacheResult(attemptId, res.data);
        onComplete(res.data, { timedOut: true });
      } catch (err) {
        if (err.response?.status === 409 && err.response.data?.code !== 'TEST_RUNNING') await finishedElsewhere(attemptId, onComplete);
        else {
          if (err.response?.data?.time_limit_seconds) extend(err.response.data.time_limit_seconds); // a teacher added time: the timer goes on
          setTries((n) => n + 1); // the same, no connection, or SQL cannot be checked now
        }
      }
    }, HAND_IN_AFTER_MS);
    return () => clearTimeout(t);
  }, [waiting, tries, attemptId, page, extend, onComplete]);
}
