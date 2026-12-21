import { useEffect, useState } from 'react';
import { knowledgeService } from '../../services/knowledgeService';
import { overallKnowledge } from './knowledgeUtils';

// Phase 15 Part 2: one number per topic outside the Progress report = the knowledge estimate from
// knowledge tracing (GET /ml/kt/me/state), shown as "Knowledge 54 · Weak". Topic-test scores are
// only shown on the Progress report, labelled "Test score".
//
// Returns undefined while loading, null when the model is unavailable, else
// { byTopic: Map(topic_id -> { knowledge, level, answers }), overall, summary, bands, topics }.
// One request per page load is shared by every component that asks.

let pending = null;
let pendingAt = 0;
const FRESH_MS = 15000;

export function loadMyKnowledge() {
  if (!pending || Date.now() - pendingAt > FRESH_MS) {
    pendingAt = Date.now();
    pending = knowledgeService.myState()
      .then((s) => ({
        byTopic: new Map(s.topics.map((t) => [Number(t.topic_id), t])),
        overall: overallKnowledge(s.topics),
        summary: s.summary,
        bands: s.bands,
        topics: s.topics,
        answers: s.answers,
        // Final pass A3: the last saved state while the ML service wakes up ("updating...").
        stale: Boolean(s.stale),
      }))
      .then((k) => { if (k.stale) pendingAt = 0; return k; }) // ask again next time
      .catch(() => { pendingAt = 0; return null; });
  }
  return pending;
}

// personalise-fixes 5: while the page shows the saved knowledge ("Updating..."), ask again every
// STALE_RETRY_MS (up to STALE_RETRIES times) so it turns fresh by itself once the ML service is awake.
export const STALE_RETRY_MS = 10000;
export const STALE_RETRIES = 9;

export function useMyKnowledge() {
  const [k, setK] = useState(undefined);
  useEffect(() => {
    let alive = true;
    let timer = null;
    let tries = 0;
    const load = () => loadMyKnowledge().then((r) => {
      if (!alive) return;
      setK((prev) => (r === null && prev ? prev : r)); // a failed re-ask keeps what is shown
      if ((r?.stale || (r === null && tries > 0)) && tries < STALE_RETRIES) {
        tries += 1;
        timer = setTimeout(load, STALE_RETRY_MS);
      }
    });
    load();
    return () => { alive = false; clearTimeout(timer); };
  }, []);
  return k;
}

/** The knowledge entry for a topic, or a not-started one. */
export function topicKnowledge(k, topicId) {
  const t = k?.byTopic.get(Number(topicId));
  if (!t || t.level === 'unassessed' || t.knowledge == null) return { knowledge: null, level: 'unassessed' };
  return { knowledge: t.knowledge, level: t.level };
}

/** A subject's topics (ids in `id` or `topic_id`) summarised by knowledge: average over started topics
 * (floored like every knowledge number, see fmtKnowledge). */
export function summarizeKnowledge(topics, k) {
  const rows = topics.map((t) => topicKnowledge(k, t.id ?? t.topic_id));
  const started = rows.filter((r) => r.knowledge != null);
  const count = (level) => rows.filter((r) => r.level === level).length;
  return {
    topicCount: topics.length,
    started: started.length,
    avg: started.length ? Math.floor(started.reduce((n, r) => n + r.knowledge, 0) / started.length) : null,
    weak: count('weak'),
    developing: count('developing'),
    strong: count('strong'),
  };
}
