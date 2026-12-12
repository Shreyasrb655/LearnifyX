// Lists everything the app has to test (item 0.1). The coverage gates use the same lists.
//   node tests/inventory.mjs            print the counts
//   node tests/inventory.mjs --write    rewrite the generated part of TEST_PLAN.md
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { BACKEND, FRONTEND, ML, ROOT } from './lib/env.mjs';
import { migrationFiles } from './lib/db.mjs';

const read = (...p) => fs.readFileSync(path.join(...p), 'utf8');
const content = (f) => JSON.parse(read(BACKEND, 'scripts/content', f));
export const APPROACHES = ['discovery', 'worked_example', 'problem_first', 'story', 'recap_drill'];

/** Every route the real Express app has, read from its routers: ['GET /api/…', …]. */
export async function routes() {
  for (const [k, v] of Object.entries({ JWT_SECRET: 'inventory-only-secret-000000000000', DB_NAME: 'learnifyx_test', DB_USER: 'none', DB_HOST: '127.0.0.1', DB_PASSWORD: 'none' })) process.env[k] ??= v;
  const express = createRequire(path.join(BACKEND, 'package.json'))('express');
  const proto = express.Router.prototype;
  const mounts = new WeakMap(); // layer -> mount path
  const original = proto.use;
  proto.use = function use(...args) {
    const before = this.stack.length;
    const r = original.apply(this, args);
    const at = typeof args[0] === 'string' ? args[0] : '';
    for (const l of this.stack.slice(before)) mounts.set(l, at);
    return r;
  };
  let app;
  try { ({ default: app } = await import(pathToFileURL(path.join(BACKEND, 'src/app.js')).href)); } finally { proto.use = original; }
  const out = [];
  const walk = (router, base) => {
    for (const l of router.stack) {
      if (l.route) for (const m of Object.keys(l.route.methods)) out.push(`${m.toUpperCase()} ${(base + l.route.path).replace(/\/$/, '') || '/'}`);
      else if (l.handle?.stack) walk(l.handle, base + (mounts.get(l) ?? ''));
    }
  };
  walk(app.router, '');
  return [...new Set(out)].sort((a, b) => a.split(' ')[1].localeCompare(b.split(' ')[1]) || a.localeCompare(b));
}

function sourceFiles(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? (['node_modules', '__pycache__', '.venv'].includes(e.name) ? [] : sourceFiles(path.join(dir, e.name))) : [path.join(dir, e.name)]));
}

export function socketEvents() {
  const server = { in: new Set(), out: new Set() };
  for (const f of sourceFiles(path.join(BACKEND, 'src'))) {
    const t = read(f);
    for (const m of t.matchAll(/socket\.on\('([^']+)'/g)) server.in.add(m[1]);
    for (const m of t.matchAll(/\.emit\('([a-z]+:[^']+)'/g)) server.out.add(m[1]);
  }
  server.in.delete('disconnect');
  return { in: [...server.in].sort(), out: [...server.out].sort() };
}

/** { public, student, admin }: every page path of the React router. */
export function pages() {
  const text = read(FRONTEND, 'src/routes/AppRouter.jsx').replace(/\{\/\*[\s\S]*?\*\/\}/g, '');
  const out = { public: [], student: [], admin: [] };
  const stack = [{ base: '', role: 'public' }];
  for (const m of text.matchAll(/<Route\b((?:[^<>]|<[^<>]*\/>|=>)*?)(\/?)>|<\/Route>/g)) {
    if (m[0] === '</Route>') { stack.pop(); continue; }
    const top = stack.at(-1);
    const p = /\bpath="([^"]+)"/.exec(m[1])?.[1];
    const role = /requiredRole="STUDENT"/.test(m[1]) ? 'student' : /requiredRole="ADMIN"/.test(m[1]) ? 'admin' : top.role;
    const full = p ? (p.startsWith('/') ? p : `${top.base}/${p}`) : top.base;
    if (m[2]) { if (p && p !== '*') out[role].push(full); else if (/\bindex\b/.test(m[1]) && !/Navigate/.test(m[1])) out[role].push(full); } else stack.push({ base: full, role });
  }
  return out;
}

export function mlEndpoints() {
  const out = [];
  for (const f of sourceFiles(path.join(ML, 'app')).filter((x) => x.endsWith('.py'))) {
    const t = read(f);
    const prefix = /APIRouter\(prefix="([^"]+)"/.exec(t)?.[1] ?? '';
    for (const m of t.matchAll(/@(?:router|app)\.(get|post|put|delete|patch)\("([^"]+)"/g)) out.push(`${m[1].toUpperCase()} ${prefix}${m[2]}`);
  }
  return out.sort();
}

/** Lessons, approaches, misconceptions, tasks, evaluation items and videos, from the content files. */
export async function contentItems() {
  const files = fs.readdirSync(path.join(BACKEND, 'scripts/content')).sort();
  const topics = new Map();
  let evaluation = 0; let questions = 0;
  for (const f of files.filter((x) => !x.startsWith('video'))) {
    const j = content(f);
    for (const s of Array.isArray(j) ? j : j.subjects ?? [j]) for (const t of s.topics) {
      const e = topics.get(t.name) ?? { topic: t.name, subject: s.subject, approaches: [], misconceptions: [] };
      if (t.scene) e.approaches.push('discovery');
      if (t.approaches) { e.approaches.push(...Object.keys(t.approaches.approaches)); e.misconceptions.push(...Object.keys(t.approaches.misconceptions)); }
      topics.set(t.name, e);
      if ((s.pool ?? j.pool) === 'evaluation') evaluation += t.questions?.length ?? 0; else questions += t.questions?.length ?? 0;
    }
  }
  const { TASKS } = await import(pathToFileURL(path.join(BACKEND, 'src/tasks/bank.js')).href);
  const videos = content('videos_ise4.json').topics ?? content('videos_ise4.json');
  return { files, lessons: [...topics.values()], evaluation, questions, tasks: TASKS.map((t) => ({ id: t.id, topic: t.topic, kind: t.kind, pool: t.pool })), videoTopics: Object.keys(videos).length };
}

export const scripts = () => fs.readdirSync(path.join(BACKEND, 'scripts')).filter((f) => /\.(mjs|sql)$/.test(f)).sort();

export async function inventory() {
  return { routes: await routes(), sockets: socketEvents(), pages: pages(), ml: mlEndpoints(), migrations: ['schema.sql', ...migrationFiles()], content: await contentItems(), scripts: scripts() };
}

function markdown(i) {
  const list = (xs) => xs.map((x) => `- \`${x}\``).join('\n');
  const scene = i.content.lessons.filter((l) => l.approaches.length);
  return [
    `### Express routes (${i.routes.length})`, list(i.routes),
    `### Socket.IO events`, `From the browser (${i.sockets.in.length}): ${i.sockets.in.map((x) => `\`${x}\``).join(', ')}`, `From the server (${i.sockets.out.length}): ${i.sockets.out.map((x) => `\`${x}\``).join(', ')}`,
    `### Pages`, ...Object.entries(i.pages).map(([r, p]) => `**${r}** (${p.length}): ${p.map((x) => `\`${x}\``).join(', ')}`),
    `### ML endpoints (${i.ml.length})`, list(i.ml),
    `### Migrations (${i.migrations.length})`, list(i.migrations),
    `### Lessons: ${scene.length} topics x ${APPROACHES.length} approaches`, '| Topic | Approaches | Misconception mini-lessons |\n|---|---|---|\n' + scene.map((l) => `| ${l.topic} | ${l.approaches.join(', ')} | ${l.misconceptions.join(', ')} |`).join('\n'),
    `Topics with a text lesson only: ${i.content.lessons.filter((l) => !l.approaches.length).map((l) => l.topic).join(', ')}.`,
    `### Tasks (${i.content.tasks.length})`, '| Id | Topic | Kind | Pool |\n|---|---|---|---|\n' + i.content.tasks.map((t) => `| ${t.id} | ${t.topic} | ${t.kind} | ${t.pool} |`).join('\n'),
    `### Other content`, `${i.content.questions} topic questions and ${i.content.evaluation} evaluation items of the older types, video catalogue for ${i.content.videoTopics} topics.`, `Files: ${i.content.files.map((f) => `\`${f}\``).join(', ')}`,
    `### Scripts in backend/scripts (${i.scripts.length})`, list(i.scripts),
  ].join('\n\n');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const i = await inventory();
  console.log(`routes ${i.routes.length}, socket events ${i.sockets.in.length} in / ${i.sockets.out.length} out, pages ${Object.values(i.pages).flat().length}, ML endpoints ${i.ml.length}, migrations ${i.migrations.length}, scene lessons ${i.content.lessons.reduce((n, l) => n + l.approaches.length, 0)}, tasks ${i.content.tasks.length}, scripts ${i.scripts.length}`);
  if (process.argv.includes('--write')) {
    const file = path.join(ROOT, 'TEST_PLAN.md');
    const mark = '<!-- generated by: npm run test:inventory -->';
    const head = fs.existsSync(file) ? read(file).split(mark)[0] : '# Test plan\n\n';
    fs.writeFileSync(file, `${head}${mark}\n\n${markdown(i)}\n`);
    console.log('TEST_PLAN.md updated');
  }
  process.exit(0);
}
