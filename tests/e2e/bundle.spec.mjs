// The built app gives nothing away: no server secret (or secret-looking key) in any served file, and
// .env files are not served by the web server or the API.
import fs from 'node:fs';
import path from 'node:path';
import { test, expect } from '@playwright/test';
import { WEB_DIST } from '../lib/services.mjs';

const ROOT = path.resolve(import.meta.dirname, '..', '..');
const SECRET_KEYS = ['DB_PASSWORD', 'JWT_SECRET', 'SMTP_PASS', 'GEMINI_API_KEY', 'ADMIN_SIGNUP_CODE', 'YOUTUBE_API_KEY', 'ML_SERVICE_TOKEN'];
// Values from the developer's backend/.env (never printed), plus the shapes of real keys.
const values = () => {
  const f = path.join(ROOT, 'backend', '.env');
  if (!fs.existsSync(f)) return [];
  return fs.readFileSync(f, 'utf8').split(/\r?\n/).map((l) => l.match(/^([A-Z_]+)=(.*)$/)).filter(Boolean)
    .filter(([, k, v]) => SECRET_KEYS.includes(k) && v.trim().length >= 8).map(([, k, v]) => [k, v.trim().replace(/^["']|["']$/g, '')]);
};
const SHAPES = [/AIza[0-9A-Za-z_-]{35}/, /-----BEGIN [A-Z ]*PRIVATE KEY-----/, /\bsk-[A-Za-z0-9]{20,}/, /mysql:\/\/[^\s"']+:[^\s"']+@/];

function files(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => (d.isDirectory() ? files(path.join(dir, d.name)) : [path.join(dir, d.name)]));
}

test('no secrets in the built frontend', () => {
  const all = files(WEB_DIST).filter((f) => /\.(js|css|html|json|map|txt|svg)$/.test(f));
  expect(all.length).toBeGreaterThan(3);
  const secrets = values();
  const found = [];
  for (const f of all) {
    const text = fs.readFileSync(f, 'utf8');
    for (const [k, v] of secrets) if (text.includes(v)) found.push(`${path.relative(WEB_DIST, f)}: value of ${k}`);
    for (const k of SECRET_KEYS) if (text.includes(`${k}=`)) found.push(`${path.relative(WEB_DIST, f)}: ${k}=`);
    for (const re of SHAPES) if (re.test(text)) found.push(`${path.relative(WEB_DIST, f)}: looks like ${re.source.slice(0, 20)}`);
  }
  expect(found).toEqual([]);
});

for (const p of ['/.env', '/.env.local', '/.env.production', '/backend/.env', '/../backend/.env', '/frontend/.env', '/.git/config']) {
  test(`web server does not serve ${p}`, async ({ request }) => {
    const r = await request.get(p);
    const body = await r.text();
    // An SPA host answers unknown paths with index.html; that is fine as long as no file content comes back.
    expect(body).not.toMatch(/^[A-Z_]+=|\[core\]|DB_PASSWORD|JWT_SECRET/m);
  });
  test(`API does not serve ${p}`, async ({ request }) => {
    const r = await request.get(`${process.env.TEST_API_URL}${p}`);
    expect(await r.text()).not.toMatch(/^[A-Z_]+=|\[core\]|DB_PASSWORD|JWT_SECRET/m);
    expect(r.status()).toBeGreaterThanOrEqual(400);
  });
}
