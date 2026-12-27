// Finished lesson steps on their way to the server. A step waits here, in localStorage, from the moment it is done until the server has
// answered: a lost connection, a sleeping server or a closed page does not lose it. Only these steps; every other write of the app is
// sent once and never retried (api.js).
//  - One queue per student: learnifyx.steps.u<student>.<time>.<random>, one entry per step, so two tabs never overwrite each other's.
//    There is no token in it, and a step only goes out with the login of the student who made it.
//  - Oldest first, and one tab at a time (Web Locks). A step that may have been sent before carries resend: true: the server then looks
//    for it first. Where the browser has no Web Locks (before 2022), every step carries it.
const ALL = 'learnifyx.steps.u';
const MOST = 50; // steps of one student
const OLDEST_MS = 7 * 24 * 3600e3;
const WAIT_MS = 25000; // the longest anybody waits for the queue (as long as one request may take)
const HEAR_MS = 500; // until a tab has surely heard which steps another tab removed (WebKit: up to 30 ms after it got the lock)

/** The student (user id) whose login this browser holds now, or null. */
export function signedIn() {
  try { return JSON.parse(atob(localStorage.getItem('token').split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).id ?? null; } catch { return null; }
}

/** Is somebody else signed in now than the student a page was opened by? Whatever that page sends would go out with their login. */
export function someoneElse(student) {
  const now = signedIn();
  return student != null && now != null && String(now) !== String(student);
}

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

/** post(topicId, step) sends one step and rejects as axios does. add and send never reject. */
export function stepQueue(post, hearMs = HEAR_MS) {
  const fresh = new Set(); // made on this page and not sent yet
  const done = new Set(); // answered: never again from this page, also when the browser would not let go of the entry
  const runs = new Map(); // student -> the run that is sending
  let last = 0;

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
        if (String(signedIn()) !== student) break; // read in the same moment as the token that goes out
        try {
          await post(entry.topicId, first ? entry.step : { ...entry.step, resend: true });
        } catch (error) {
          const status = error?.response?.status;
          if (!status || status >= 500 || status === 401) break; // no answer, a server fault, or signed out: it waits. Any other refusal is final.
        }
      }
      done.add(key); drop(key);
    }
    fresh.clear(); // from now on another tab may send what is left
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
      } catch { /* no lock to be had: the steps wait */ } finally { runs.delete(id); }
    })();
    return atMost(run.over);
  }

  /** A step the student has just done. Resolves when it was tried, whatever came of it. */
  function add(student, topicId, step) {
    last = Math.max(Date.now(), last + 1); // two steps never share a time, and the order stays
    const key = `${ALL}${student}.${last}.${Math.random().toString(36).slice(2, 8)}`;
    try {
      if (student == null || step.outcome !== 'completed') throw new Error('not for the queue');
      localStorage.setItem(key, JSON.stringify({ topicId, step }));
    } catch { return someoneElse(student) ? Promise.resolve() : post(topicId, step).then(() => undefined, () => undefined); } // or no room for it: sent once, as every write
    fresh.add(key);
    return send(student);
  }
  return { add, send };
}
