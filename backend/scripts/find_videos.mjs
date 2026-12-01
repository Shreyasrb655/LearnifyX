// Phase 12 catalogue search. Finds video candidates through the YouTube Data API (never by hand),
// then fetches each candidate's real title, channel, duration and embeddable flag (videos.list) and
// verifies it through oEmbed. Writes candidates to a JSON file for picking; nothing touches the DB.
//
// Usage (from backend/): node scripts/find_videos.mjs --topics 42,49 [--out <file>] [--per 8]
// Quota: 100 units per search + 1 per videos.list call; the total is printed at the end.
import 'dotenv/config';
import { writeFileSync } from 'node:fs';
import { isoDurationSec } from '../src/services/youtubeVideos.js';
import { verifyOembed } from '../src/services/oembed.js';
import { classifyVideo } from '../src/services/videoClassify.js';

const API = 'https://www.googleapis.com/youtube/v3';
const key = (process.env.YOUTUBE_API_KEY || '').trim();
if (!key) { console.error('YOUTUBE_API_KEY is not set in backend/.env'); process.exit(1); }

const args = process.argv.slice(2);
const arg = (n, d) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : d; };
const topics = arg('--topics', '42,49').split(',').map(Number);
const out = arg('--out', 'node_modules/.cache/kt/p12/candidates2.json');
const per = Number(arg('--per', '25'));
const onlyTags = arg('--tags', null)?.split(',');

// Searches per topic, aimed at each level and at the topic's concepts and misconceptions. duration =
// the API's bucket (short < 4 min, medium 4-20 min, long > 20 min, any).
export const QUERIES = {
  40: [
    { tag: 'uni', q: 'NPTEL database systems lecture data models architecture', duration: 'long' },
    { tag: 'basic', q: 'introduction to DBMS for beginners database management system', duration: 'any' },
    { tag: 'files', q: 'file system vs DBMS advantages of database', duration: 'any' },
    { tag: 'schema', q: 'three schema architecture data independence DBMS', duration: 'any' },
    { tag: 'models', q: 'data models in DBMS explained', duration: 'any' },
    { tag: 'advanced', q: 'database systems lecture introduction data models', duration: 'long' },
  ],
  41: [
    { tag: 'uni', q: 'NPTEL lecture entity relationship model enhanced ER', duration: 'long' },
    { tag: 'basic', q: 'ER diagram tutorial for beginners entity relationship', duration: 'any' },
    { tag: 'keys', q: 'super key candidate key primary key foreign key DBMS', duration: 'any' },
    { tag: 'mapping', q: 'convert ER diagram to relational tables', duration: 'any' },
    { tag: 'relational', q: 'relational model integrity constraints DBMS', duration: 'any' },
    { tag: 'advanced', q: 'entity relationship model lecture database design', duration: 'long' },
  ],
  43: [
    { tag: 'basic', q: 'database normalization explained 1NF 2NF 3NF', duration: 'any' },
    { tag: 'fd', q: 'functional dependency closure DBMS', duration: 'any' },
    { tag: 'bcnf', q: 'BCNF third normal form examples', duration: 'any' },
    { tag: 'decomposition', q: 'lossless decomposition dependency preserving minimal cover', duration: 'any' },
    { tag: 'advanced', q: 'normalization functional dependencies lecture database design theory', duration: 'long' },
  ],
  44: [
    { tag: 'basic', q: 'ACID properties transactions DBMS explained', duration: 'any' },
    { tag: 'serial', q: 'conflict serializability precedence graph', duration: 'any' },
    { tag: 'problems', q: 'concurrency problems lost update dirty read', duration: 'any' },
    { tag: 'locking', q: 'two phase locking deadlock DBMS', duration: 'any' },
    { tag: 'advanced', q: 'concurrency control transactions lecture', duration: 'long' },
  ],
  45: [
    { tag: 'uni', q: 'lecture intelligent agents Russell Norvig chapter 2', duration: 'long' },
    { tag: 'basic', q: 'intelligent agents in artificial intelligence explained', duration: 'any' },
    { tag: 'peas', q: 'PEAS description agent environment AI', duration: 'any' },
    { tag: 'types', q: 'types of agents simple reflex model based goal based utility', duration: 'any' },
    { tag: 'env', q: 'task environment properties observable deterministic AI', duration: 'any' },
    { tag: 'advanced', q: 'rational agents lecture artificial intelligence', duration: 'long' },
  ],
  46: [
    { tag: 'basic', q: 'BFS DFS explained artificial intelligence search', duration: 'any' },
    { tag: 'formulation', q: 'problem formulation state space search AI', duration: 'any' },
    { tag: 'ucs', q: 'uniform cost search example', duration: 'any' },
    { tag: 'compare', q: 'uninformed search strategies comparison iterative deepening', duration: 'any' },
    { tag: 'advanced', q: 'uninformed search lecture artificial intelligence', duration: 'long' },
  ],
  47: [
    { tag: 'basic', q: 'A star search algorithm explained', duration: 'any' },
    { tag: 'greedy', q: 'greedy best first search example', duration: 'any' },
    { tag: 'admissible', q: 'admissible consistent heuristic A star', duration: 'any' },
    { tag: 'local', q: 'hill climbing simulated annealing AI', duration: 'any' },
    { tag: 'advanced', q: 'informed search heuristics lecture', duration: 'long' },
  ],
  48: [
    { tag: 'basic', q: 'propositional logic introduction truth tables', duration: 'any' },
    { tag: 'fol', q: 'first order logic quantifiers translating English', duration: 'any' },
    { tag: 'implication', q: 'implication truth table if then explained', duration: 'any' },
    { tag: 'inference', q: 'resolution forward chaining backward chaining AI', duration: 'any' },
    { tag: 'advanced', q: 'knowledge representation logic lecture artificial intelligence', duration: 'long' },
  ],
  50: [
    { tag: 'uni', q: 'Stanford machine learning lecture bias variance', duration: 'long' },
    { tag: 'basic', q: 'what is machine learning introduction for beginners', duration: 'any' },
    { tag: 'supervised', q: 'supervised vs unsupervised learning explained', duration: 'any' },
    { tag: 'overfit', q: 'overfitting underfitting train test split', duration: 'any' },
    { tag: 'metrics', q: 'accuracy precision recall confusion matrix', duration: 'any' },
    { tag: 'advanced', q: 'machine learning lecture introduction course', duration: 'long' },
  ],
  42: [
    { tag: 'basic', q: 'SQL for beginners SELECT WHERE explained', duration: 'medium' },
    { tag: 'joins', q: 'SQL joins explained inner left cross join', duration: 'any' },
    { tag: 'group', q: 'SQL GROUP BY HAVING examples', duration: 'any' },
    { tag: 'sets', q: 'SQL UNION INTERSECT EXCEPT explained', duration: 'any' },
    { tag: 'order', q: 'SQL query order of execution', duration: 'any' },
    { tag: 'advanced', q: 'relational algebra and SQL lecture', duration: 'long' },
    { tag: 'advanced2', q: 'advanced SQL correlated subqueries lecture', duration: 'any' },
  ],
  49: [
    { tag: 'basic', q: "Bayes' theorem for beginners", duration: 'any' },
    { tag: 'conditional', q: 'conditional probability explained', duration: 'any' },
    { tag: 'examples', q: "Bayes theorem solved examples", duration: 'medium' },
    { tag: 'base_rate', q: 'base rate fallacy false positives Bayes', duration: 'any' },
    { tag: 'advanced', q: 'Bayesian inference lecture', duration: 'long' },
    { tag: 'networks', q: 'Bayesian networks naive Bayes explained', duration: 'any' },
    { tag: 'quick', q: "Bayes theorem explained quickly", duration: 'short' },
  ],
};

let units = 0;
async function api(path, params) {
  const url = new URL(`${API}/${path}`);
  for (const [k, v] of Object.entries({ ...params, key })) url.searchParams.set(k, v);
  const res = await fetch(url, { signal: AbortSignal.timeout(15000) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`YouTube API ${res.status} ${data?.error?.errors?.[0]?.reason || ''}`);
  return data;
}
const decode = (s) => String(s || '').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>');

const result = { searched_at: new Date().toISOString(), topics: {} };
for (const topicId of topics) {
  const qs = QUERIES[topicId];
  if (!qs) { console.error(`no queries for topic ${topicId}`); continue; }
  result.topics[topicId] = [];
  for (const q of qs.filter((x) => !onlyTags || onlyTags.includes(x.tag))) {
    const params = { part: 'snippet', type: 'video', maxResults: String(per), q: q.q, safeSearch: 'strict', relevanceLanguage: 'en', videoEmbeddable: 'true' };
    if (q.duration !== 'any') params.videoDuration = q.duration;
    const s = await api('search', params);
    units += 100;
    const ids = (s.items || []).map((i) => i.id?.videoId).filter(Boolean);
    const list = ids.length ? await api('videos', { part: 'contentDetails,snippet,status', id: ids.join(',') }) : { items: [] };
    units += ids.length ? 1 : 0;
    const byId = new Map((list.items || []).map((v) => [v.id, v]));
    const cands = [];
    for (const [rank, id] of ids.entries()) {
      const v = byId.get(id);
      if (!v || v.status?.embeddable === false || v.status?.privacyStatus !== 'public') continue;
      const lang = v.snippet?.defaultAudioLanguage || v.snippet?.defaultLanguage || null;
      if (lang && !/^en/i.test(lang)) continue;
      const o = await verifyOembed(id);
      if (!o.ok) continue;
      const base = { youtube_id: id, title: o.title, channel: o.channel, duration_sec: isoDurationSec(v.contentDetails?.duration),
        description: decode(v.snippet?.description).slice(0, 1500) };
      cands.push({ rank, ...base, lang, classification: classifyVideo(base, topicId) });
    }
    result.topics[topicId].push({ tag: q.tag, q: q.q, candidates: cands });
    console.log(`topic ${topicId} ${q.tag}: ${cands.length} verified of ${ids.length}`);
  }
}
result.quota_units = units;
writeFileSync(out, JSON.stringify(result, null, 2));
console.log(`wrote ${out}; quota used ${units} units`);
