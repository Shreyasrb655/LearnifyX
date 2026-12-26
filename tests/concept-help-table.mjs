// P3-01: prints the table of docs/PHASE3_FINAL_FIX_REPORT.md from the content: one row per lesson chapter, the chapter that
// teaches it in each approach, and where "Show me every step" leads. Uses the same rules as the lesson (buildPlan, ideaOf).
//   node tests/concept-help-table.mjs [<chapter id>,<chapter id>...: the ones tested in a browser]
import fs from 'node:fs';
import path from 'node:path';
import { BACKEND } from './lib/env.mjs';

const { buildPlan, chapterOf, ideaOf } = await import('../frontend/src/components/scene/approach/approachPlan.js');
const browser = new Set((process.argv[2] ?? '').split(',').filter(Boolean));
const read = (f) => JSON.parse(fs.readFileSync(path.join(BACKEND, 'scripts/content', `ise4_${f}.json`), 'utf8')).topics[0];
const TOPICS = ['dbms_intro', 'dbms_er', 'dbms_sql', 'dbms_normalization', 'dbms_transactions', 'ai_agents', 'ai_search', 'ai_informed', 'ai_logic', 'ai_bayes', 'ai_ml'];
const kinds = new Proxy({}, { get: () => true });

const rows = [];
for (const key of TOPICS) {
  const t = read(`${key}_scene`);
  const lesson = { scene: t.scene, approaches: read(`${key}_approaches`).approaches };
  const plans = Object.fromEntries(['discovery', 'worked_example', 'problem_first', 'story'].map((a) => [a, buildPlan(lesson, a, kinds)]));
  t.scene.chapters.forEach((c, i) => {
    const idea = ideaOf(lesson, plans.discovery, i);
    const to = plans.worked_example.chapters[chapterOf(lesson, plans.worked_example, idea)];
    rows.push(`| ${t.name ?? key} | ${c.id} (${c.title}) | ${plans.worked_example.chapters[i]?.id} | ${plans.problem_first.chapters[i]?.id} | ${plans.story.chapters[i]?.id} | ${to?.id ?? 'none'} | ${browser.has(c.id) ? 'yes' : 'no'} |`);
  });
}
console.log('| Topic | Lesson chapter (discovery) | Worked example | Problem first | Story | "Show me every step" opens | Browser |');
console.log('|---|---|---|---|---|---|---|');
console.log(rows.join('\n'));
console.log(`\n${rows.length} chapters.`);
