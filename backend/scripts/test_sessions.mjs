// Phase 13 A2: device sessions end to end against a running backend.
//   node scripts/test_sessions.mjs            (API defaults to http://localhost:5000/api)
// Creates one throwaway student (p13s_<ts>@test.local) and deletes it at the end.
// Final pass B1: several devices per student only exist with the device lock off (logic-fixes 3.2), so the
// lock is switched off for this run and put back as it was afterwards (test_logic_fixes.mjs covers the lock).
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';
import { describeUserAgent } from '../src/utils/userAgent.js';
import { isLanOrigin } from '../src/utils/lan.js';
import dotenv from 'dotenv';
dotenv.config({ quiet: true });
const { default: pool } = await import('../src/config/database.js');

const API = process.env.API || 'http://localhost:5000/api';
const UA_PHONE = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36';
const UA_LAPTOP = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
const UA_IPAD = 'Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';

let passed = 0;
const ok = (name) => { passed++; console.log(`  ✓ ${name}`); };

async function call(method, path, { token, body, ua } = {}) {
  const res = await fetch(API + path, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(ua ? { 'User-Agent': ua } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  let json = null;
  try { json = await res.json(); } catch { /* empty */ }
  return { status: res.status, json };
}

// ── pure helpers ──
assert.deepEqual(describeUserAgent(UA_PHONE), { label: 'Chrome on Android phone', type: 'mobile' });
assert.deepEqual(describeUserAgent(UA_LAPTOP), { label: 'Chrome on Windows computer', type: 'desktop' });
assert.deepEqual(describeUserAgent(UA_IPAD), { label: 'Safari on iPad', type: 'tablet' });
assert.equal(describeUserAgent('').type, 'unknown');
assert.equal(describeUserAgent('node').label, 'Script or app (node)');
ok('user-agent labels');
assert.ok(isLanOrigin('http://192.168.1.3:5173'));
assert.ok(isLanOrigin('http://10.0.0.7:5173'));
assert.ok(isLanOrigin('http://172.20.1.1:5173'));
assert.ok(isLanOrigin('http://localhost:5173'));
assert.ok(!isLanOrigin('http://172.32.0.1:5173'));
assert.ok(!isLanOrigin('https://evil.example.com'));
ok('LAN origin check');

// ── end to end ──
const [[lockRow]] = await pool.query("SELECT value FROM app_settings WHERE name = 'device_lock'");
await pool.query("INSERT INTO app_settings (name, value) VALUES ('device_lock', 'off') ON DUPLICATE KEY UPDATE value = 'off'");
let userId = null;
try {
const stamp = Date.now();
const email = `p13s_${stamp}@test.local`;
const password = 'Test@12345';
const reg = await call('POST', '/auth/register', {
  ua: UA_LAPTOP,
  body: { first_name: 'P13', last_name: 'Sessions', email, password, age: 20, usn: `P13S${String(stamp).slice(-8)}`, branch: 'ISE', semester: 4 },
});
assert.equal(reg.status, 201, JSON.stringify(reg.json));
userId = reg.json.data.user.id;
console.log(`  (test student id ${userId}, ${email})`);
const tLaptop = reg.json.data.token;
assert.ok(jwt.decode(tLaptop).sid, 'register token carries a sid');
ok('register creates a session');

const tPhone = (await call('POST', '/auth/login', { ua: UA_PHONE, body: { email, password } })).json.data.token;
const tIpad = (await call('POST', '/auth/login', { ua: UA_IPAD, body: { email, password } })).json.data.token;

let list = await call('GET', '/auth/sessions', { token: tPhone });
assert.equal(list.status, 200);
assert.equal(list.json.data.length, 3);
const labels = list.json.data.map((s) => s.device_label).sort();
assert.deepEqual(labels, ['Chrome on Android phone', 'Chrome on Windows computer', 'Safari on iPad']);
assert.equal(list.json.data.filter((s) => s.current).length, 1);
assert.equal(list.json.data.find((s) => s.current).device_label, 'Chrome on Android phone');
assert.ok(list.json.data.every((s) => s.ip && s.last_active_at));
ok('three devices listed with label, IP, last active; current flagged');

// Log out one other device remotely (the iPad) from the phone.
const ipadSid = jwt.decode(tIpad).sid;
assert.equal((await call('DELETE', `/auth/sessions/${ipadSid}`, { token: tPhone })).status, 200);
assert.equal((await call('GET', '/auth/me', { token: tIpad })).status, 401);
assert.equal((await call('GET', '/auth/me', { token: tPhone })).status, 200);
ok('revoking one device kills only its token');

// Can't revoke someone else's / unknown session.
assert.equal((await call('DELETE', '/auth/sessions/ffffffffffffffffffffffffffffffff', { token: tPhone })).status, 404);
ok('unknown session -> 404');

// Log out this device.
const tPhone2 = (await call('POST', '/auth/login', { ua: UA_PHONE, body: { email, password } })).json.data.token;
assert.equal((await call('POST', '/auth/logout', { token: tPhone2 })).status, 200);
assert.equal((await call('GET', '/auth/me', { token: tPhone2 })).status, 401);
assert.equal((await call('GET', '/auth/me', { token: tLaptop })).status, 200);
ok('log out this device');

// A pre-Phase-13 style token (no sid/tv) works until "log out all other devices".
const legacy = jwt.sign({ id: userId, email, role: 'STUDENT' }, process.env.JWT_SECRET, { expiresIn: '1h' });
assert.equal((await call('GET', '/auth/me', { token: legacy })).status, 200);
ok('legacy token accepted while token_version is 0');

// Log out all other devices, from the phone.
const others = await call('POST', '/auth/sessions/logout-others', { token: tPhone });
assert.equal(others.status, 200);
assert.ok(others.json.data.revoked >= 1);
const tPhoneNew = others.json.data.token;
assert.equal((await call('GET', '/auth/me', { token: tLaptop })).status, 401, 'laptop out');
assert.equal((await call('GET', '/auth/me', { token: legacy })).status, 401, 'legacy out');
assert.equal((await call('GET', '/auth/me', { token: tPhone })).status, 401, 'old phone token superseded');
assert.equal((await call('GET', '/auth/me', { token: tPhoneNew })).status, 200, 'phone stays in');
list = await call('GET', '/auth/sessions', { token: tPhoneNew });
assert.equal(list.json.data.length, 1);
assert.ok(list.json.data[0].current);
ok('log out all other devices (token version + revocation) keeps only this device');

// A fresh login after that works normally.
const tLaptop2 = (await call('POST', '/auth/login', { ua: UA_LAPTOP, body: { email, password } })).json.data.token;
assert.equal((await call('GET', '/auth/me', { token: tLaptop2 })).status, 200);
ok('new login after logout-others works');

console.log(`\n${passed} checks passed.`);
} catch (e) { console.error('FAIL', e); process.exitCode = 1; }
finally {
  if (lockRow) await pool.query("UPDATE app_settings SET value = ? WHERE name = 'device_lock'", [lockRow.value]);
  else await pool.query("DELETE FROM app_settings WHERE name = 'device_lock'");
  // decision 5: the user's saved knowledge state and device-lock log go too
  if (userId) await (await import('../src/services/userCleanup.js')).deleteUserSideRows(pool, [userId]);
  if (userId) await pool.query("DELETE FROM users WHERE id = ? AND email LIKE 'p13s\\_%@test.local'", [userId]);
  console.log(`  device lock restored (${lockRow?.value ?? 'default on'}); test student ${userId ?? '-'} deleted`);
  await pool.end();
}
