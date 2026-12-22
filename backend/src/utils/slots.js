/** At most `max` of the functions given to the returned `run` are working at a time; the rest wait their turn. */
export function slots(max) {
  let busy = 0;
  const waiting = [];
  return async function run(fn) {
    if (busy < max) busy += 1;
    else await new Promise((go) => { waiting.push(go); }); // the one that finishes hands its place over
    try { return await fn(); } finally {
      const next = waiting.shift();
      if (next) next(); else busy -= 1;
    }
  };
}
