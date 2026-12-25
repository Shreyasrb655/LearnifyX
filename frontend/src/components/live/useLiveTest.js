import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { openSocket, request } from '../../services/socket';
import { deviceHints } from '../../services/deviceHints';
import { assessmentService } from '../../services/assessmentService';
import { clearDraft, onItsWay, savedKeys, watchDraft } from '../assessment/assessmentUtils';
import { UNSURE, itemMark } from '../tasks/logic/selfReport.js';
import { addMark, confirmMark } from '../evaluation/attemptState.js';

export const IDLE_AFTER_MS = 2 * 60 * 1000;
const ANSWER_DEBOUNCE_MS = 700;
// One count for the whole tab: it must never start again while the server knows this page's name.
let messageNo = 0;

/**
 * Phase 13 C: reports a monitored test's live events to the server (admins watch them).
 * Sends: join, answer changes (debounced), the question on screen, focus lost/regained
 * (visibilitychange + window blur/focus), idle after 2 minutes without input. The server sees
 * disconnects itself. Receives only time added and "ended by admin": never anything about answers.
 * Phase 1C, evaluation only: unsure (by question id) and marks, a ref by question id with what the server may hold
 * (attemptState.addMark): every answer says what it takes the place of. onConfirmed: the server has one, marks is shorter.
 * saved, a ref by question id: what the server confirmed last (savedAtStart when the page opens). When the page still shows exactly
 * that, it has nothing new: sent again after a lost connection it is marked as a replay, and it never takes the place of
 * what another device saved since. The timer's hand-in uses the same (settledIds). While a change is on its way: ON_ITS_WAY.
 * One page at a time: every message carries the page's name, and moved is true once the test was opened somewhere else. From
 * then on nothing is sent (the server would refuse it); stop() is for the runner, when its hand-in is refused.
 * Returns { limitSeconds, extend, addedMinutes, ended, moved, stop, handsIn, resend } to merge into the runner. extend(seconds): the server
 * says the test has this much time now. handsIn(): the number of a hand-in, called as it is sent. It counts like a message with
 * every answer on the page: what was sent before it is older, what is sent after it is newer, and until the next confirmation
 * the page does not know which of them the server holds (it keeps a hand-in that could not be checked). resend(): it failed, so
 * every answer goes again, now or as soon as the connection is back (join).
 */
export function useLiveTest({ attempt, index, answers, unsure = null, marks = null, saved = null, onConfirmed = null, enabled = true }) {
  const attemptId = attempt?.attempt_id;
  const active = Boolean(enabled && attempt?.monitored && attemptId);
  const socketRef = useRef(null);
  const page = attempt?.page ?? null;
  const self = useMemo(() => ({ attemptId, ...(page ? { page } : {}) }), [attemptId, page]);
  const [limitSeconds, setLimitSeconds] = useState(attempt?.time_limit_seconds ?? null);
  const [addedMinutes, setAddedMinutes] = useState(null);
  const [ended, setEnded] = useState(false);
  // class-fix Part 4: the class-test tab-switch policy. warning = { count, max } while the modal shows.
  const isClassTest = attempt?.kind === 'class_test';
  const [warning, setWarning] = useState(null);
  const [policy, setPolicy] = useState(attempt?.tab_policy ?? null);
  // logic-fixes 3.4: messages from the teacher during this test.
  const [messages, setMessages] = useState([]);

  // Answer changes, debounced per question (a slider drag sends once it settles).
  // What the server holds, as far as this page knows: a difference (also a cleared answer) is sent.
  const [held] = useState(() => savedKeys(attempt));
  const sent = useRef(held);
  const pending = useRef({});
  const queued = useRef({});
  const [moved, setMoved] = useState(false);
  const stopped = useRef(false); // the same as moved, at once
  const stop = useCallback(() => {
    stopped.current = true;
    Object.values(pending.current).forEach(clearTimeout);
    queued.current = {};
    sessionStorage.removeItem(`lx_away_${attemptId}`); // not in use: leaving this page is not leaving the test
    setWarning(null);
    setMoved(true);
  }, [attemptId]);
  useEffect(() => (active && page ? watchDraft(attemptId, page, stop) : undefined), [active, attemptId, page, stop]);
  const latest = useRef({}); // question id: its last message. Only that one's confirmation says what the server holds
  const confirmed = useRef(onConfirmed);
  useEffect(() => { confirmed.current = onConfirmed; }, [onConfirmed]);
  const onScreen = useRef({ index, answers, unsure });
  useEffect(() => { onScreen.current = { index, answers, unsure }; }, [index, answers, unsure]);
  const send = useCallback((qid, i, key, response, replay = false) => {
    clearTimeout(pending.current[qid]);
    delete queued.current[qid];
    if (stopped.current) return;
    sent.current[qid] = key;
    const n = messageNo += 1;
    // no: an older message that is still on its way on a lost connection never comes after a newer one (the server's `numbered`).
    const message = { ...self, no: n, questionId: qid, index: i, response, ...(replay ? { replay: true } : {}) };
    latest.current[qid] = n;
    // Without a connection nothing is kept for later: the socket would send it first when it is back, perhaps to a server that
    // was restarted and knows no numbers. join() sends what the page shows then.
    const emit = (m, heard) => { if (socketRef.current?.connected) socketRef.current.emit('test:answer', m, heard); };
    if (saved && !replay) saved.current[qid] = onItsWay(saved.current[qid]);
    // An SQL check can confirm an older message after a newer one.
    const noted = (res) => { if (res?.code === 'TEST_MOVED') stop(); if (!res?.ok || res.superseded || !socketRef.current) return false; if (saved && latest.current[qid] === n) saved.current[qid] = key; return true; };
    if (!marks) { emit(message, (res) => { if (noted(res)) confirmed.current?.(); }); return; }
    const said = key === UNSURE ? UNSURE : null;
    const known = marks.current[qid] ?? [];
    marks.current[qid] = addMark(known, n, itemMark(response, said));
    emit({ ...message, ...(said ? { selfReport: said } : {}), replaces: known.map((e) => e.mark) }, (res) => {
      if (!noted(res)) return; // or the page is gone: a new one has its own list
      marks.current[qid] = confirmMark(marks.current[qid], n);
      confirmed.current?.();
    });
  }, [self, marks, saved, stop]);
  /** What the page shows for a question, as it is sent. */
  const shown = useCallback((qid) => {
    const said = Boolean(onScreen.current.unsure?.[qid]);
    const value = said ? null : onScreen.current.answers?.[qid] ?? null;
    return { said, value, key: said ? UNSURE : JSON.stringify(value) };
  }, []);
  // After every (re)connect: what was sent while the connection was lost may never have arrived, so every answer on
  // the page goes again, also one that was cleared. The server skips what it has already.
  const sendAll = useCallback(() => {
    (attempt?.questions ?? []).forEach((q, i) => {
      const { said, value, key } = shown(q.question_id);
      if (value === null && !said && !(q.question_id in sent.current)) return; // never answered
      send(q.question_id, i, key, value, saved?.current[q.question_id] === key);
    });
    socketRef.current?.emit('test:position', { ...self, index: onScreen.current.index });
  }, [attempt, self, saved, send, shown]);

  const handsIn = useCallback(() => {
    if (!active) return null;
    const n = messageNo += 1;
    for (const { question_id: qid } of attempt.questions ?? []) {
      const { said, value, key } = shown(qid);
      if (!saved || (saved.current[qid] ?? 'null') === key) continue; // the server has just that
      latest.current[qid] = n;
      sent.current[qid] = 'handed in'; // never what is on screen: also taken back at once it is sent (sendAll)
      saved.current[qid] = onItsWay(saved.current[qid]);
      if (marks) marks.current[qid] = addMark(marks.current[qid] ?? [], n, itemMark(value, said ? UNSURE : null));
    }
    return n;
  }, [active, attempt, saved, marks, shown]);
  const resend = useCallback(() => { if (active && socketRef.current?.connected && !stopped.current) sendAll(); }, [active, sendAll]);

  // Connection, focus and idle.
  useEffect(() => {
    if (!active) return undefined;
    const socket = openSocket();
    socketRef.current = socket;
    const receive = (list) => {
      if (!list?.length) return;
      setMessages((prev) => {
        const byId = new Map(prev.map((m) => [m.id, m]));
        list.forEach((m) => byId.set(m.id, { ...m, seen_at: byId.get(m.id)?.seen_at ?? m.seen_at }));
        return [...byId.values()].sort((a, b) => a.id - b.id);
      });
      const fresh = list.filter((m) => !m.delivered_at).map((m) => m.id);
      if (fresh.length) socket.emit('test:message-ack', { attemptId, ids: fresh, state: 'delivered' });
    };
    // Runs on every (re)connect, so a dropped connection re-joins the room and catches up on messages.
    const join = async () => {
      const device = await deviceHints();
      const res = await request(socket, 'test:join', { ...self, device });
      if (res?.ok && res.time_limit_seconds != null) setLimitSeconds(res.time_limit_seconds); // time added while the connection was lost
      if (res?.moved) { stop(); return; }
      if (res?.ok) receive(res.messages);
      sendAll();
    };
    /** Only the page in use reports anything. */
    const report = (event, payload) => { if (!stopped.current) socket.emit(event, { ...self, ...payload }); };
    socket.on('connect', join);
    socket.on('test:moved', (m) => { if (Number(m.attempt_id) === Number(attemptId)) stop(); });
    socket.on('test:message', (m) => {
      if (Number(m.attempt_id) === Number(attemptId)) receive([m.message]);
    });
    socket.on('test:time', (m) => {
      if (Number(m.attempt_id) !== Number(attemptId)) return;
      setLimitSeconds(m.time_limit_seconds);
      setAddedMinutes({ minutes: m.added_minutes, at: Date.now() });
    });
    socket.on('test:ended', (m) => {
      if (Number(m.attempt_id) !== Number(attemptId)) return;
      setEnded(m.reason === 'left_window' ? { reason: 'left_window', count: m.count, max: m.max } : m.reason === 'submitted' ? { reason: 'submitted' } : true);
    });
    socket.on('test:warning', (m) => {
      if (Number(m.attempt_id) !== Number(attemptId)) return;
      setPolicy((p) => ({ ...(p ?? {}), count: m.count, max: m.max }));
      setWarning({ count: m.count, max: m.max });
    });
    socket.on('test:warnings-reset', (m) => {
      if (Number(m.attempt_id) !== Number(attemptId)) return;
      setPolicy((p) => ({ ...(p ?? {}), count: 0, max: m.max }));
      setWarning(null);
    });

    // class-fix Part 4: time hidden, measured here and counted by the server (> 2 s). Kept in
    // sessionStorage so a phone that kills the page while hidden still reports it; a reload or
    // navigating away clears it (pagehide), so a refresh never counts as a switch.
    const awayKey = `lx_away_${attemptId}`;
    const reportAway = async () => {
      const since = Number(sessionStorage.getItem(awayKey));
      sessionStorage.removeItem(awayKey);
      if (!since || stopped.current) return;
      const ms = Date.now() - since;
      if (ms <= 2000) return; // short switches are ignored (the server checks again)
      const res = await request(socket, 'test:away', { ...self, ms }, 15000);
      if (!res?.ok || !res.counted) return;
      setPolicy((p) => ({ ...(p ?? {}), count: res.count, max: res.max }));
      if (res.auto_submitted) setEnded({ reason: 'left_window', count: res.count, max: res.max });
      else setWarning({ count: res.count, max: res.max });
    };
    // Unloading fires pagehide and then visibilitychange(hidden): remember it so a reload is not a switch.
    let unloading = false;
    const onAwayVisibility = () => {
      if (document.hidden) { if (!stopped.current && !unloading && !sessionStorage.getItem(awayKey)) sessionStorage.setItem(awayKey, String(Date.now())); }
      else { unloading = false; reportAway(); }
    };
    const onPageHide = () => { unloading = true; sessionStorage.removeItem(awayKey); };
    // logic-fixes 3.3: on a computer, switching to another window leaves the page visible but blurred.
    // Focus moving inside this page (a message banner, a menu, an input) is not leaving.
    let awayBlur = null;
    const onAwayBlur = () => {
      clearTimeout(awayBlur);
      awayBlur = setTimeout(() => {
        if (!stopped.current && !unloading && !document.hasFocus() && !sessionStorage.getItem(awayKey)) sessionStorage.setItem(awayKey, String(Date.now()));
      }, 100);
    };
    const onAwayFocus = () => { clearTimeout(awayBlur); if (!document.hidden) reportAway(); };
    if (isClassTest) {
      window.addEventListener('blur', onAwayBlur);
      window.addEventListener('focus', onAwayFocus);
      document.addEventListener('visibilitychange', onAwayVisibility);
      window.addEventListener('pagehide', onPageHide);
      window.addEventListener('beforeunload', onPageHide);
      if (!document.hidden) reportAway(); // came back to a page that was killed while hidden
    }

    let focused = !document.hidden && document.hasFocus();
    const focus = (state, via) => {
      const now = state === 'regained';
      if (now === focused) return;
      focused = now;
      report('test:focus', { state, via });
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
      if (idle) { idle = false; report('test:idle', { state: 'active' }); }
    };
    const timer = setInterval(() => {
      if (!idle && Date.now() - lastInput >= IDLE_AFTER_MS) {
        idle = true;
        report('test:idle', { state: 'idle', seconds: Math.round((Date.now() - lastInput) / 1000) });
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
      document.removeEventListener('visibilitychange', onAwayVisibility);
      clearTimeout(awayBlur);
      window.removeEventListener('blur', onAwayBlur);
      window.removeEventListener('focus', onAwayFocus);
      window.removeEventListener('pagehide', onPageHide);
      window.removeEventListener('beforeunload', onPageHide);
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('focus', onFocus);
      inputs.forEach((e) => window.removeEventListener(e, onInput, { capture: true }));
      Object.values(queued.current).forEach((now) => now()); // an answer still waiting (the evaluation was paused)
      socket.emit('test:leave');
      socket.disconnect();
      socketRef.current = null;
    };
  }, [active, attemptId, self, isClassTest, sendAll, stop]);

  // The question on screen. A debounced answer still waiting is sent first: sent after the move, its
  // index (the question answered) would put the teacher's "task x of n" back on the previous task.
  useEffect(() => {
    if (!active || !socketRef.current || stopped.current) return;
    for (const now of Object.values(queued.current)) now();
    socketRef.current.emit('test:position', { ...self, index });
  }, [active, self, index]);

  useEffect(() => {
    if (!active || moved) return undefined;
    const ids = (attempt.questions ?? []).map((q) => q.question_id);
    for (const [i, qid] of ids.entries()) {
      const said = Boolean(unsure?.[qid]);
      const value = said ? null : answers?.[qid];
      const key = said ? UNSURE : JSON.stringify(value ?? null); // an answer 'unsure' would be '"unsure"'
      // Back at what the server has: a change still waiting would now send something the page no longer shows.
      if ((sent.current[qid] ?? 'null') === key) { clearTimeout(pending.current[qid]); delete queued.current[qid]; continue; }
      clearTimeout(pending.current[qid]);
      queued.current[qid] = () => send(qid, i, key, value ?? null);
      pending.current[qid] = setTimeout(queued.current[qid], ANSWER_DEBOUNCE_MS);
    }
    return undefined;
  }, [active, moved, attempt, answers, unsure, send]);

  const markSeen = (ids) => {
    if (!ids.length) return;
    socketRef.current?.emit('test:message-ack', { attemptId, ids, state: 'seen' });
    setMessages((prev) => prev.map((m) => (ids.includes(m.id) ? { ...m, seen_at: m.seen_at ?? new Date().toISOString() } : m)));
  };

  return {
    messages: active ? messages : [], markSeen,
    limitSeconds: active ? limitSeconds : (attempt?.time_limit_seconds ?? null), extend: setLimitSeconds, addedMinutes, ended,
    moved, stop, handsIn, resend,
    warning: active ? warning : null, dismissWarning: () => setWarning(null), policy: active && isClassTest ? policy : null,
  };
}

/** Phase 13 C: when an admin ends the test, load the graded result and finish like a submit. */
export function useEndedByAdmin(ended, attemptId, onComplete) {
  const done = useRef(false);
  useEffect(() => {
    if (!ended || done.current) return;
    done.current = true;
    clearDraft(attemptId);
    // class-fix Part 4: ended by the tab-switch policy rather than by a teacher.
    // 'submitted': the student handed it in on the page that is in use, this one was paused.
    const opts = ended?.reason === 'left_window' ? { leftWindow: ended } : ended?.reason === 'submitted' ? { alreadySubmitted: true } : { endedByAdmin: true };
    assessmentService.getResult(attemptId)
      .then((r) => onComplete(r.data, opts))
      .catch(() => onComplete(null, { alreadySubmitted: true, ...opts }));
  }, [ended, attemptId, onComplete]);
}
