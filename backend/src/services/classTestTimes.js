// When a class test runs and when its results open. Pure and without imports, so every service can ask the same rule
// (classTestService.js imports half the test services: a service they need cannot import it back).

export const endsAt = (ct) => new Date(new Date(ct.starts_at).getTime() + Number(ct.duration_minutes) * 60000);

export function stateOf(ct, now = Date.now()) {
  if (ct.status === 'cancelled') return 'cancelled';
  if (now < new Date(ct.starts_at).getTime()) return 'scheduled';
  if (now < endsAt(ct).getTime()) return 'live';
  return 'finished';
}

/** Results are shown once the window has closed (so nobody shares right/wrong mid-test). */
export const resultsOpen = (ct) => stateOf(ct) === 'finished';
