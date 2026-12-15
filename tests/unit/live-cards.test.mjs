// The admin monitor: a slow snapshot must not wipe a card that arrived live after it was asked for
// (the "1 of 2 students" seen under load in the class-test browser journey).
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeLiveCards } from '../../frontend/src/pages/admin/liveCards.js';

const card = (id, status = 'in_progress') => ({ attempt_id: id, status });
const event = (live, prev, c) => { live.noteEvent(c); return live.applyEvent(prev, c); };

test('a stale snapshot arriving after two live joins keeps both students', () => {
  const live = makeLiveCards();
  let cards = new Map();
  const restSince = live.begin(); // page load: REST list asked for, slow under load
  cards = live.applySnapshot(cards, [], live.begin()); // socket join ack, also from before the joins
  cards = event(live, cards, card(1)); // two students join within ms
  cards = event(live, cards, card(2));
  cards = live.applySnapshot(cards, [], restSince); // the slow REST answer: taken before both joins
  assert.deepEqual([...cards.keys()].sort(), [1, 2]);
});

test('a snapshot still drops old cards and refreshes ones with no newer event', () => {
  const live = makeLiveCards();
  let cards = event(live, new Map(), card(1));
  cards = event(live, cards, card(2));
  const since = live.begin(); // reconnect: ask again
  cards = live.applySnapshot(cards, [card(2, 'submitted'), card(3)], since);
  assert.deepEqual([...cards.values()], [card(2, 'submitted'), card(3)]);
});

test('a newer event beats the same student in an older snapshot', () => {
  const live = makeLiveCards();
  const since = live.begin();
  let cards = event(live, new Map(), card(1, 'submitted'));
  cards = live.applySnapshot(cards, [card(1, 'in_progress')], since);
  assert.equal(cards.get(1).status, 'submitted');
});
