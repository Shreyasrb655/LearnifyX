// Device lock + teacher reset against a live API, no browser.
//
//   node scripts/check_device_reset_live.mjs <API URL>
//
// Asks for a teacher/admin email and password (hidden, never printed or stored), or reads them from
// SMOKE_ADMIN_EMAIL / SMOKE_ADMIN_PASSWORD. Registers one throwaway student (smoke_dev_<timestamp>),
// then: device A logs in; device B is refused (403 + the device message); the teacher's student list
// loads and shows the student; the teacher resets the device; device B logs in; device A's session is
// signed out. The student is deleted at the end, even after a failure. Last line: ALL PASSED or N FAILED.
// The Device lock setting (GET /api/admin/device-lock) is read first: when it is OFF, every device-lock
// step prints "SKIP  device lock is off (admin setting): <step>" and the rest still runs. A skipped
// step is not a failure (the last line is then "ALL PASSED (N skipped: device lock is off)").
import readline from 'node:readline';
import { randomBytes } from 'node:crypto';

const urlArg = process.argv.slice(2).find((a) => !a.startsWith('--'));
if (!/^https?:\/\//.test(urlArg ?? '')) {
  console.log('Usage: node scripts/check_device_reset_live.mjs <API URL, e.g. https://learnifyx-api.onrender.com>');
  process.exit(2);
}
const API = urlArg.replace(/\/+$/, '').replace(/(\/api)?$/, '/api');
const REFUSED = 'This account is registered to another device. Ask your teacher to reset it.';

let failed = 0;
let skipped = 0;
const skip = (name) => { skipped += 1; console.log(`SKIP  device lock is off (admin setting): ${name}`); };
const step = (ok, name, status, note = '') => {
  if (!ok) failed += 1;
  console.log(`${ok ? 'PASS' : 'FAIL'}  [${status ?? '---'}]  ${name}${note ? `  (${note})` : ''}`);
  return ok;
};
async function call(method, path, { token, body } = {}) {
  try {
    const r = await fetch(API + path, {
      method,
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(90000),
    });
    let json = null;
    try { json = await r.json(); } catch { /* not JSON */ }
    return { status: r.status, json, data: json?.data };
  } catch (e) {
    return { status: null, json: null, data: null, error: e.message };
  }
}
function ask(question, { hidden = false } = {}) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: Boolean(process.stdin.isTTY) });
    if (hidden) rl._writeToOutput = (s) => { if (s.includes(question)) rl.output.write(s); };
    rl.question(question, (a) => { rl.close(); if (hidden) process.stdout.write('\n'); resolve(a.trim()); });
  });
}
const msg = (r) => r.json?.message ?? r.error ?? '';

console.log(`LearnifyX device lock + reset check against ${API}\n`);
const adminEmail = process.env.SMOKE_ADMIN_EMAIL || await ask('Teacher/admin email: ');
const adminPassword = process.env.SMOKE_ADMIN_PASSWORD || await ask('Password (hidden): ', { hidden: true });
const lg = await call('POST', '/auth/login', { body: { email: adminEmail, password: adminPassword } });
if (!step(lg.status === 200 && lg.data?.user?.role === 'ADMIN', 'teacher signs in', lg.status, lg.status === 200 ? '' : msg(lg))) {
  console.log('\n1 FAILED');
  process.exit(1);
}
const admin = lg.data.token;
const setting = await call('GET', '/admin/device-lock', { token: admin });
const lockKnown = setting.status === 200 && typeof setting.data?.enabled === 'boolean';
step(lockKnown, 'read the Device lock setting (admin)', setting.status, lockKnown ? (setting.data.enabled ? 'ON' : 'OFF') : `${msg(setting)}; running every step as if it is ON`);
const lockOn = !lockKnown || setting.data.enabled;

const ts = Date.now();
const S = { email: `smoke_dev_${ts}@smoke.learnifyx.test`, password: `Sm0ke!${String(ts).slice(-6)}d` };
const deviceB = randomBytes(24).toString('hex');
try {
  const reg = await call('POST', '/auth/register', {
    body: { first_name: 'Smoke', last_name: `Device ${ts}`, email: S.email, password: S.password, confirmPassword: S.password, age: 20, usn: `SMDV${String(ts).slice(-8)}`, branch: 'ISE', semester: 4 },
  });
  S.id = reg.data?.user?.id;
  const deviceA = reg.data?.device_id ?? randomBytes(24).toString('hex');
  if (!step(reg.status === 201 && S.id, `register throwaway student ${S.email}`, reg.status, reg.status === 201 ? `id ${S.id}` : msg(reg))) throw new Error('stop');

  const a = await call('POST', '/auth/login', { body: { email: S.email, password: S.password, device_id: deviceA } });
  step(a.status === 200 && a.data?.token, 'device A logs in (its device is registered)', a.status, a.status === 200 ? '' : msg(a));
  const tokenA = a.data?.token;

  const b1 = lockOn ? await call('POST', '/auth/login', { body: { email: S.email, password: S.password, device_id: deviceB } }) : null;
  if (lockOn) step(b1.status === 403 && msg(b1) === REFUSED, 'device B is refused with the device message', b1.status, msg(b1));
  else skip('device B is refused with the device message');

  const list = await call('GET', '/admin/students?page=1&limit=500', { token: admin });
  const row = (list.data?.students ?? []).find((x) => x.id === S.id);
  step(list.status === 200 && row, "teacher's student list loads and shows the student", list.status,
    list.status === 200 ? (row ? `${list.data.students.length} students, refused logins ${row.refused_logins}` : 'student not in the list') : msg(list));

  if (!lockOn) {
    for (const name of ['teacher resets the device', 'device B now logs in', "device A's old session is signed out", 'device A is now the refused one']) skip(name);
  } else {
    const reset = await call('POST', `/admin/students/${S.id}/reset-device`, { token: admin });
    step(reset.status === 200, 'teacher resets the device', reset.status, reset.status === 200 ? '' : msg(reset));

    const b2 = await call('POST', '/auth/login', { body: { email: S.email, password: S.password, device_id: deviceB } });
    step(b2.status === 200 && b2.data?.token, 'device B now logs in', b2.status, b2.status === 200 ? '' : msg(b2));

    const me = await call('GET', '/auth/me', { token: tokenA });
    step(me.status === 401, "device A's old session is signed out", me.status, me.status === 401 ? '' : msg(me));

    const a2 = await call('POST', '/auth/login', { body: { email: S.email, password: S.password, device_id: deviceA } });
    step(a2.status === 403, 'device A is now the refused one', a2.status, msg(a2));
  }
} catch (e) {
  if (e.message !== 'stop') step(false, 'unexpected error', null, e.message);
} finally {
  if (S.id) {
    const del = await call('DELETE', `/admin/students/${S.id}`, { token: admin });
    const gone = await call('GET', `/admin/students/${S.id}`, { token: admin });
    step(del.status === 200 && gone.status === 404, 'cleanup: throwaway student deleted and gone', del.status, `then GET ${gone.status}`);
  }
  await call('POST', '/auth/logout', { token: admin });
  console.log(`\n${failed ? `${failed} FAILED` : skipped ? `ALL PASSED (${skipped} skipped: device lock is off)` : 'ALL PASSED'}`);
  process.exitCode = failed ? 1 : 0;
}
