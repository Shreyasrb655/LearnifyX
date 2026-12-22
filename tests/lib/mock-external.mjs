// Loaded into the API process with --import: nothing leaves this computer during a test run.
// Gemini, the YouTube Data API and YouTube oEmbed are answered here; any other host is refused.
// Also: a "stop" message from the runner exits cleanly, so V8 writes its coverage files.
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

const LOG = process.env.TEST_EXTERNAL_LOG;
const log = (line) => { if (LOG) try { fs.appendFileSync(LOG, `${JSON.stringify(line)}\n`); } catch { /* folder gone */ } };
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const realFetch = globalThis.fetch;

// A server started as production must have a DB_PASSWORD, but the test databases may have none.
if (process.env.DB_PASSWORD === 'test-none') {
  const mysql = createRequire(path.resolve(process.argv[1]))('mysql2/promise');
  const create = mysql.createPool;
  mysql.createPool = (o) => create({ ...o, password: '' });
}

// 12 fallback search results: every level and pace, plus ones the gates must drop.
const FALLBACK = [
  ['ytBasic0001', 'SQL explained for beginners', 'PT9M', true], ['ytBasic0002', 'SQL tutorial for beginners, step by step', 'PT11M', true],
  ['ytInter0001', 'SQL GROUP BY and HAVING examples explained', 'PT12M', true], ['ytInter0002', 'SQL joins worked examples', 'PT14M', true],
  ['ytAdvan0001', 'SQL query processing lecture in depth', 'PT45M', true], ['ytShort0001', 'SQL in 30 seconds #shorts', 'PT30S', true],
  ['ytNoEmb0001', 'SQL not embeddable', 'PT9M', false],
];

function gemini(url, body) {
  const asked = body?.contents?.at(-1)?.parts?.[0]?.text ?? '';
  if (asked.includes('[[steve-down]]')) return json({ error: { code: 403, message: 'Forbidden (test)' } }, 403);
  if (asked.includes('[[steve-busy]]') && url.pathname.includes('gemini-3.6-flash')) return json({ error: { code: 503, message: 'overloaded (test)' } }, 503);
  // "[[steve-context]]": answers with what Steve was told about the student.
  const about = /--- ABOUT THIS STUDENT ---\\n(.*?)\\n--- END/.exec(JSON.stringify(body?.systemInstruction ?? ''))?.[1];
  if (asked.includes('[[steve-context]]')) return json({ candidates: [{ content: { role: 'model', parts: [{ text: about ? JSON.parse(`"${about}"`) : 'no context' }] }, finishReason: 'STOP' }] });
  const grounded = JSON.stringify(body?.systemInstruction ?? '').includes('LESSON MATERIAL');
  return json({ candidates: [{ content: { role: 'model', parts: [{ text: `Mock Steve here${grounded ? ' (lesson open)' : ''}. You said: ${asked.slice(0, 120)}` }] }, finishReason: 'STOP' }] });
}

function youtubeApi(url) {
  if (url.pathname.endsWith('/search')) return json({ items: FALLBACK.map(([id]) => ({ id: { videoId: id } })) });
  const ids = (url.searchParams.get('id') || '').split(',');
  return json({ items: ids.map((id) => {
    const f = FALLBACK.find((x) => x[0] === id);
    return { id, contentDetails: { duration: f?.[2] ?? 'PT10M' }, status: { embeddable: f?.[3] ?? true, privacyStatus: 'public' },
      snippet: { title: f?.[1] ?? `Mock video ${id}`, channelTitle: 'Mock Channel', description: 'A mock description about SQL queries.' } };
  }) });
}

function oembed(url) {
  const id = new URL(url.searchParams.get('url')).searchParams.get('v') ?? '';
  if (id.startsWith('dead')) return new Response('Not Found', { status: 404 });
  if (id.startsWith('noem')) return new Response('Unauthorized', { status: 401 });
  return json({ title: `Mock video ${id}`, author_name: 'Mock Channel' });
}

globalThis.fetch = async (input, init = {}) => {
  const url = new URL(typeof input === 'string' || input instanceof URL ? String(input) : input.url);
  if (['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)) return realFetch(input, init);
  log({ host: url.hostname, path: url.pathname });
  if (url.hostname === 'generativelanguage.googleapis.com') return gemini(url, init.body ? JSON.parse(String(init.body)) : null);
  if (url.hostname === 'www.googleapis.com' && url.pathname.startsWith('/youtube/')) return youtubeApi(url);
  if (url.hostname === 'www.youtube.com' && url.pathname === '/oembed') return oembed(url);
  log({ blocked: url.hostname });
  throw new TypeError(`fetch failed: ${url.hostname} is blocked in tests`);
};

process.on('message', (m) => { if (m === 'stop') process.exit(0); });
process.on('disconnect', () => process.exit(0)); // the runner died: do not stay behind
process.channel?.unref?.();
