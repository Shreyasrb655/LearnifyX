// Finished lesson steps on their way to the server. A step waits here, in localStorage, from the moment it is done until the server has
// answered: a lost connection, a sleeping server or a closed page does not lose it. Only these steps; every other write of the app is
// sent once and never retried (api.js).
//  - One queue per student: learnifyx.steps.u<student>.<time>.<random>, one entry per step, so two tabs never overwrite each other's.
//    There is no token in it, and a step only goes out with the login of the student who made it.
//  - Every play of a step has an id of its own (event_id), so the server can tell a second try from a second play.
//  - Oldest first, and one tab at a time (Web Locks). While steps wait, the page tries again by itself.
import { someoneElse, currentToken, tokenOf } from './session.js';

const ALL = 'learnifyx.steps.u';
const MOST = 50; // steps of one student
const OLDEST_MS = 7 * 24 * 3600e3;
const WAIT_MS = 25000; // the longest anybody waits for the queue (as long as one request may take)
const AGAIN_MS = [30e3, 60e3, 120e3, 300e3]; // while steps wait: the next try after so long, the last one again and again
const HEAR_MS = 500; // until a tab has surely heard which steps another tab removed (WebKit: up to 30 ms after it got the lock)

/** The id of one play of a step: made once, kept with the step, sent with every try. The database keeps one row per student and id. */
function newId() {
  if (crypto.randomUUID) return crypto.randomUUID(); // only on https and localhost
  const b = crypto.getRandomValues(new Uint8Array(16)); b[6] = (b[6] & 0x0f) | 0x40; b[8] = (b[8] & 0x3f) | 0x80;
  return [...b].map((x) => x.toString(16).padStart(2, '0')).join('').replace(/^(.{8})(.{4})(.{4})(.{4})/, '$1-$2-$3-$4-');
}
/** For an entry without an id: <time>.<random> of its key, the same in every tab. */
const idFromKey = (key) => key.split('.').slice(3).join('.');

const madeAt = (key) => Number(key.split('.')[3]);
/** The keys of this student's steps, oldest first. Steps that are too old (anybody's) or too many are dropped here. */
function waiting(student) {
  try {
    const all = Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i)).filter((k) => k?.startsWith(ALL)).sort();
    const old = all.filter((k) => !(madeAt(k) > Date.now() - OLDEST_MS));
    const mine = all.filter((k) => k.startsWith(`${ALL}${student}.`) && !old.includes(k));
    for (const k of [...old, ...mine.splice(0, Math.max(0, mine.length - MOST))]) localStorage.removeItem(k);
    return mine;
  } catch { return []; }
}
const read = (key) => { try { return JSON.parse(localStorage.getItem(key)); } catch { return null; } };
const drop = (key) => { try { localStorage.removeItem(key); } catch { /* storage is off */ } };

/** Runs work while no other tab does. work(true): nobody else was sending just now; work(false): somebody may have been. */
async function alone(name, work) {
  const locks = globalThis.navigator?.locks;
  if (!locks) return work(false);
  const free = await locks.request(name, { ifAvailable: true }, async (lock) => { if (lock) await work(true); return Boolean(lock); });
  return free ? undefined : locks.request(name, () => work(false));
}
const atMost = (job) => { let t; return Promise.race([job, new Promise((r) => { t = setTimeout(r, WAIT_MS); })]).finally(() => clearTimeout(t)); };

/** No answer, a server fault, signed out, or "not now" (408, 429): the step waits. Any other refusal is final. */
const maybeLater = (status) => !status || status >= 500 || [401, 408, 429].includes(status);

/** post(topicId, step, token) sends one step with this login and rejects as axios does. add and send never reject. */
export function stepQueue(post, hearMs = HEAR_MS) {
  const fresh = new Set(); // made on this page and not sent yet
  const done = new Set(); // answered: never again from this page, also when the browser would not let go of the entry
  const runs = new Map(); // student -> the run that is sending
  let last = 0;
  let alarm = null; // the one timer for the next try: { student, timer }
  let tries = 0; // how many of them went off since the queue was last empty

  async function sendAll(student, free) {
    let heard = false;
    for (;;) {
      const key = waiting(student).find((k) => !done.has(k));
      if (!key) return;
      const first = free && fresh.has(key);
      // Another tab may have sent this step just now: look again after a moment. While this tab has the lock, nobody else sends.
      if (!first && !heard) { await new Promise((r) => { setTimeout(r, hearMs); }); heard = true; continue; }
      fresh.delete(key); const entry = read(key);
      if (entry?.step) {
        const token = tokenOf(student); // looked at once: the step goes out with exactly this login
        if (!token) break;
        try {
          await post(entry.topicId, entry.step.event_id ? entry.step : { ...entry.step, event_id: idFromKey(key) }, token);
        } catch (error) {
          if (maybeLater(error?.response?.status)) break;
        }
      }
      done.add(key); drop(key);
    }
    fresh.clear(); // from now on another tab may send what is left
  }

  /** After every run: a timer while steps of the student who is signed in wait, none otherwise. */
  function setAlarm(student) {
    const waits = tokenOf(student) && waiting(student).some((k) => !done.has(k));
    if (waits && alarm?.student === student) return;
    if (alarm) { clearTimeout(alarm.timer); alarm = null; }
    if (!waits) { tries = 0; return; }
    const timer = setTimeout(() => { alarm = null; tries += 1; send(student); }, AGAIN_MS[Math.min(tries, AGAIN_MS.length - 1)]);
    alarm = { student, timer };
  }

  /** Sends what waits for this student. Called when the app opens, when the connection is back and with every new step. */
  function send(student) {
    if (student == null) return Promise.resolve();
    const id = String(student); const now = runs.get(id);
    if (now) { now.again = true; return atMost(now.over); }
    const run = { again: false }; runs.set(id, run);
    run.over = (async () => {
      try {
        do { run.again = false; await alone(`${ALL}${id}`, (free) => sendAll(id, free)); } while (run.again);
      } catch { /* no lock to be had: the steps wait */ } finally { runs.delete(id); setAlarm(id); }
    })();
    return atMost(run.over);
  }

  /** A step the student has just done. Resolves when it was tried, whatever came of it. */
  function add(student, topicId, played) {
    const step = { ...played, event_id: newId() };
    last = Math.max(Date.now(), last + 1); // two steps never share a time, and the order stays
    const key = `${ALL}${student}.${last}.${Math.random().toString(36).slice(2, 8)}`;
    try {
      if (student == null || step.outcome !== 'completed') throw new Error('not for the queue');
      localStorage.setItem(key, JSON.stringify({ topicId, step }));
    } catch { // or no room for it: sent once, as every write
      const token = currentToken();
      return someoneElse(student, token) ? Promise.resolve() : post(topicId, step, token).then(() => undefined, () => undefined);
    }
    fresh.add(key);
    return send(student);
  }
  return { add, send };
}
