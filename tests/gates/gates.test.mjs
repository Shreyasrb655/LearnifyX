// Coverage gates over a whole run (node tests/run.mjs all). They read what the other suites left in
// test-results/: the API request log, the page-visit log, the JUnit files and the backend coverage.
// A gate fails when something in the inventory (TEST_PLAN.md) has no test.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { APPROACHES, contentItems, pages, routes } from '../inventory.mjs';
import { BACKEND, RESULTS, RUN_DIR } from '../lib/env.mjs';
import { TOPICS } from '../fixtures/seed.mjs';
import ALLOW from './allow.json' with { type: 'json' };

const whole = process.env.TEST_RUN_ALL === '1';
const opts = { skip: whole ? false : 'only after a whole run (node tests/run.mjs all)' };
const lines = (f) => (fs.existsSync(f) ? fs.readFileSync(f, 'utf8').split(/\r?\n/).filter(Boolean).map((l) => JSON.parse(l)) : []);

/** Passed test names from every JUnit file of this run. */
function passed() {
  const dir = path.join(RESULTS, 'junit');
  const names = new Set();
  for (const f of fs.existsSync(dir) ? fs.readdirSync(dir) : []) {
    const xml = fs.readFileSync(path.join(dir, f), 'utf8');
    for (const m of xml.matchAll(/<testcase\b([^>]*?)(\/>|>([\s\S]*?)<\/testcase>)/g)) {
      if (/<(failure|error|skipped)\b/.test(m[3] ?? '')) continue;
      const name = m[1].match(/\bname="([^"]*)"/)?.[1];
      if (name) names.add(name.replaceAll('&quot;', '"').replaceAll('&apos;', "'").replaceAll('&amp;', '&').replaceAll('&lt;', '<').replaceAll('&gt;', '>'));
    }
  }
  return [...names];
}

test('every API route has a test that got a 2xx from it', opts, async () => {
  const seen = lines(path.join(RUN_DIR, 'requests.jsonl')).filter((r) => r.s >= 200 && r.s < 300);
  const missing = [];
  for (const r of await routes()) {
    const [method, pattern] = r.split(' ');
    if (ALLOW.routes[r]) continue;
    const re = new RegExp(`^${pattern.replace(/^\/api/, '').replace(/:[A-Za-z_]+/g, '[^/]+')}/?$`);
    if (!seen.some((x) => x.m === method && re.test(x.p))) missing.push(r);
  }
  assert.deepEqual(missing, [], 'routes with no successful API test');
});

test('every page is visited in the browser, for its role, at every width', opts, () => {
  const v = lines(path.join(RUN_DIR, 'visits.jsonl'));
  const P = pages();
  const missing = [];
  for (const [role, list] of [['public', P.public], ['student', P.student], ['admin', P.admin]]) {
    for (const p of list) for (const w of [360, 390, 768, 1366]) if (!v.some((x) => x.page === p && x.role === role && x.width === w)) missing.push(`${role} ${p} @${w}`);
  }
  assert.deepEqual(missing, [], 'pages without a browser visit');
});

test('every topic x approach has a lesson test, every misconception a mini-lesson test', opts, async () => {
  const names = passed();
  const has = (prefix) => names.some((n) => n.startsWith(prefix));
  const { lessons } = await contentItems();
  const missing = [];
  for (const l of lessons.filter((x) => x.approaches.length)) { // topics with a scene lesson
    const id = TOPICS.find((t) => t[2] === l.topic)?.[0];
    // The lesson-engine tests name a topic by a short key (SQL, ai_agents); find it by a misconception id.
    const m0 = l.misconceptions[0];
    const alias = (m0 && names.find((n) => n.includes(` misconception ${m0}: `))?.split(` misconception ${m0}: `)[0]) || l.topic;
    for (const a of APPROACHES) {
      if (!has(`lesson ${id} ${a}: `)) missing.push(`${l.topic} ${a}: served and selectable`);
      if (a !== 'discovery' && !has(`${alias} ${a} `)) missing.push(`${l.topic} ${a}: plays`);
    }
    if (!has(`${alias}: discovery is the scene`)) missing.push(`${l.topic} discovery: plays`);
    for (const m of l.misconceptions) if (!has(`${alias} misconception ${m}: `)) missing.push(`${l.topic} misconception ${m}`);
  }
  assert.deepEqual(missing, [], 'lessons without a passing test');
});

test('every task has a passing key test', opts, async () => {
  const names = passed();
  const { tasks } = await contentItems();
  const missing = tasks.filter((t) => !names.some((n) => n.startsWith(`task ${t.id}: `))).map((t) => t.id);
  assert.deepEqual(missing, [], 'tasks without a key test');
});

test('backend services: at least 70% of lines run by the tests', opts, () => {
  const j = JSON.parse(fs.readFileSync(path.join(RESULTS, 'coverage/coverage-summary.json'), 'utf8'));
  const [c, t] = Object.entries(j).filter(([f]) => f.replaceAll('\\', '/').includes('/src/services/')).reduce((a, [, v]) => [a[0] + v.lines.covered, a[1] + v.lines.total], [0, 0]);
  const pct = (100 * c) / t;
  const low = Object.entries(j).filter(([f, v]) => f.includes('services') && v.lines.pct < 50).map(([f, v]) => `${path.basename(f)} ${v.lines.pct}%`);
  assert.ok(pct >= 70, `services ${pct.toFixed(1)}% (under 50%: ${low.join(', ')})`);
});

test('every SQL statement in the backend ran at least once against the test database', opts, () => {
  const cov = JSON.parse(fs.readFileSync(path.join(RESULTS, 'coverage/coverage-final.json'), 'utf8'));
  const missing = [];
  for (const [file, data] of Object.entries(cov)) {
    const rel = path.relative(BACKEND, file).replaceAll('\\', '/');
    if (!rel.startsWith('src/')) continue;
    const src = fs.readFileSync(file, 'utf8').split(/\r?\n/);
    const hit = new Map(); // line -> ran
    for (const [k, loc] of Object.entries(data.statementMap)) {
      for (let l = loc.start.line; l <= loc.end.line; l += 1) if (l === loc.start.line) hit.set(l, (hit.get(l) ?? false) || data.s[k] > 0);
    }
    src.forEach((text, i) => {
      if (!/\.(query|execute)\(/.test(text) || /^\s*(\/\/|\*)/.test(text)) return;
      const key = `${rel}:${text.trim()}`;
      if (hit.get(i + 1) === false && !ALLOW.queries.some((a) => key.startsWith(a.split(' # ')[0]))) missing.push(`${rel}:${i + 1} ${text.trim().slice(0, 90)}`);
    });
  }
  assert.deepEqual(missing, [], 'SQL that no test ran');
});

test('the API logged no unexpected server error', opts, () => {
  const log = fs.existsSync(path.join(RUN_DIR, 'api.log')) ? fs.readFileSync(path.join(RUN_DIR, 'api.log'), 'utf8') : '';
  const errors = [...log.matchAll(/^\[5xx\] (.*)$/gm)].map((m) => JSON.parse(m[1])).filter((e) => !ALLOW.serverErrors.some((a) => `${e.route} ${e.status}`.startsWith(a.split(' # ')[0])));
  assert.deepEqual(errors, [], 'server errors in the API log');
  assert.deepEqual(log.match(/^\[grading\] .*$/gm) ?? [], [], 'a grader gave full marks to an answer that is not correct');
});
