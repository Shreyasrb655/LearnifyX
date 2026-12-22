// GitHub run 13: an evaluation that was not accepted has no score, and the teacher's page printed
// "score undefined%" (or "score -%"). Every way a test can end must read well with and without a score,
// also for events saved before this fix.
import test from 'node:test';
import assert from 'node:assert/strict';
import { eventText } from '../../frontend/src/pages/admin/liveEvents.js';

const NOT_ACCEPTED = 'not accepted: too few questions attempted';
const ends = {
  ended_by_admin: { by: 't@test.local', answered: 1 },
  submitted: {},
  time_up: { answered: 1 },
  auto_submitted: { reason: 'left_window', count: 4, of: 3, answered: 1 },
};

test('an event without a score says the evaluation was not accepted, never "undefined" or "-%"', () => {
  for (const [type, p] of Object.entries(ends)) {
    // left out (JSON drops undefined), null, and the late hand-in
    for (const payload of [p, { ...p, score_pct: null }, { ...p, score_pct: undefined }, { ...p, late: true, late_by_seconds: 300 }]) {
      const text = eventText({ type, payload });
      assert.ok(text.endsWith(`, ${NOT_ACCEPTED}`), `${type}: ${text}`);
      assert.doesNotMatch(text, /undefined|null|NaN|-%|score/, `${type}: ${text}`);
    }
  }
  assert.equal(eventText({ type: 'ended_by_admin', payload: ends.ended_by_admin }), `Ended by an admin (t@test.local), ${NOT_ACCEPTED}`);
});

test('an event with a score still shows it, zero included', () => {
  for (const score of [0, 45.45, 100]) {
    assert.equal(eventText({ type: 'ended_by_admin', payload: { ...ends.ended_by_admin, score_pct: score } }), `Ended by an admin (t@test.local), score ${score}%`);
    assert.equal(eventText({ type: 'submitted', payload: { score_pct: score } }), `Submitted, score ${score}%`);
    assert.equal(eventText({ type: 'auto_submitted', payload: { ...ends.auto_submitted, score_pct: score } }), `Auto-submitted (left 4 times), score ${score}%`);
    assert.equal(eventText({ type: 'time_up', payload: { answered: 2, score_pct: score } }), 'Time up: submitted by the server');
  }
  assert.equal(eventText({ type: 'submitted', payload: { score_pct: 50, late: true, late_by_seconds: 300 } }), 'Submitted late (5 min after the time ran out), score 50%');
});
