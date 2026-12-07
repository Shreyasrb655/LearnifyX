import { useEffect, useRef, useState } from 'react';
import { openSocket, request } from '../../services/socket';
import { assessmentService } from '../../services/assessmentService';
import { clearDraft } from '../assessment/assessmentUtils';

export const IDLE_AFTER_MS = 2 * 60 * 1000;
const ANSWER_DEBOUNCE_MS = 700;

/**
 * Phase 13 C: reports a monitored test's live events to the server (admins watch them).
 * Sends: join, answer changes (debounced), the question on screen, focus lost/regained
 * (visibilitychange + window blur/focus), idle after 2 minutes without input. The server sees
 * disconnects itself. Receives only time added and "ended by admin": never anything about answers.
 * Returns { limitSeconds, addedMinutes, ended } to merge into the runner.
 */
export function useLiveTest({ attempt, index, answers, enabled = true }) {
  const attemptId = attempt?.attempt_id;
  const active = Boolean(enabled && attempt?.monitored && attemptId);
  const socketRef = useRef(null);
  const [limitSeconds, setLimitSeconds] = useState(attempt?.time_limit_seconds ?? null);
  const [addedMinutes, setAddedMinutes] = useState(null);
  const [ended, setEnded] = useState(false);

  // Connection, focus and idle.
  useEffect(() => {
    if (!active) return undefined;
    const socket = openSocket();
    socketRef.current = socket;
    const join = () => request(socket, 'test:join', { attemptId });
    socket.on('connect', join);
    socket.on('test:time', (m) => {
      if (Number(m.attempt_id) !== Number(attemptId)) return;
      setLimitSeconds(m.time_limit_seconds);
      setAddedMinutes({ minutes: m.added_minutes, at: Date.now() });
    });
    socket.on('test:ended', (m) => { if (Number(m.attempt_id) === Number(attemptId)) setEnded(true); });

    let focused = !document.hidden && document.hasFocus();
    const focus = (state, via) => {
      const now = state === 'regained';
      if (now === focused) return;
      focused = now;
      socket.emit('test:focus', { attemptId, state, via });
    };
    const onVisibility = () => focus(document.hidden ? 'lost' : 'regained', 'visibility');
    // A tab switch fires blur just before visibilitychange: wait a moment so it is reported as one.
    let blurTimer = null;
    const onBlur = () => { clearTimeout(blurTimer); blurTimer = setTimeout(() => focus('lost', document.hidden ? 'visibility' : 'blur'), 150); };
    const onFocus = () => focus('regained', 'blur');

    let idle = false;
    let lastInput = Date.now();
    const onInput = () => {
      lastInput = Date.now();
      if (idle) { idle = false; socket.emit('test:idle', { attemptId, state: 'active' }); }
    };
    const timer = setInterval(() => {
      if (!idle && Date.now() - lastInput >= IDLE_AFTER_MS) {
        idle = true;
        socket.emit('test:idle', { attemptId, state: 'idle', seconds: Math.round((Date.now() - lastInput) / 1000) });
      }
    }, 5000);
    const inputs = ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart', 'scroll'];

    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('blur', onBlur);
    window.addEventListener('focus', onFocus);
    inputs.forEach((e) => window.addEventListener(e, onInput, { passive: true, capture: true }));
    return () => {
      clearInterval(timer);
      clearTimeout(blurTimer);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('focus', onFocus);
      inputs.forEach((e) => window.removeEventListener(e, onInput, { capture: true }));
      socket.emit('test:leave');
      socket.disconnect();
      socketRef.current = null;
    };
  }, [active, attemptId]);

  // The question on screen.
  useEffect(() => {
    if (active && socketRef.current) socketRef.current.emit('test:position', { attemptId, index });
  }, [active, attemptId, index]);

  // Answer changes, debounced per question (a slider drag sends once it settles).
  const sent = useRef({});
  const pending = useRef({});
  useEffect(() => {
    if (!active) return undefined;
    const ids = (attempt.questions ?? []).map((q) => q.question_id);
    for (const [i, qid] of ids.entries()) {
      const value = answers?.[qid];
      const key = JSON.stringify(value ?? null);
      if ((sent.current[qid] ?? 'null') === key) continue;
      clearTimeout(pending.current[qid]);
      pending.current[qid] = setTimeout(() => {
        sent.current[qid] = key;
        socketRef.current?.emit('test:answer', { attemptId, questionId: qid, index: i, response: value ?? null });
      }, ANSWER_DEBOUNCE_MS);
    }
    return undefined;
  }, [active, attempt, attemptId, answers]);

  return { limitSeconds: active ? limitSeconds : (attempt?.time_limit_seconds ?? null), addedMinutes, ended };
}

/** Phase 13 C: when an admin ends the test, load the graded result and finish like a submit. */
export function useEndedByAdmin(ended, attemptId, onComplete) {
  const done = useRef(false);
  useEffect(() => {
    if (!ended || done.current) return;
    done.current = true;
    clearDraft(attemptId);
    assessmentService.getResult(attemptId)
      .then((r) => onComplete(r.data, { endedByAdmin: true }))
      .catch(() => onComplete(null, { alreadySubmitted: true, endedByAdmin: true }));
  }, [ended, attemptId, onComplete]);
}
