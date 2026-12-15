/**
 * The admin monitor gets its cards two ways: snapshots (the REST list on load, the monitor:join ack on
 * every connect) and live:card events. A snapshot can arrive after events that happened later than it
 * was taken (a slow REST answer while two students join), so it must not wipe those newer cards.
 *
 * makeLiveCards() keeps a counter of live events. Call begin() just before asking for a snapshot and
 * pass its token to applySnapshot(): cards that arrived by event after that point win over the snapshot.
 */
export function makeLiveCards() {
  let seq = 0;
  const seenAt = new Map(); // attempt_id -> seq of its latest live event
  return {
    begin: () => seq,
    /** Call when the event arrives (not inside a state updater, which React may run later). */
    applyEvent(prev, card) {
      return new Map(prev).set(card.attempt_id, card);
    },
    noteEvent(card) {
      seq += 1;
      seenAt.set(card.attempt_id, seq);
    },
    applySnapshot(prev, list, since) {
      const next = new Map(list.map((c) => [c.attempt_id, c]));
      for (const [id, card] of prev) if ((seenAt.get(id) ?? 0) > since) next.set(id, card);
      return next;
    },
  };
}
