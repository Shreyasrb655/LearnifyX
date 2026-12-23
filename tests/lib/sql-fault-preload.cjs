// Loaded into every SQL worker by tests/lib/sql-faults.mjs (or by NODE_OPTIONS in a test's own API), never by the
// app. Reads the faults from the file named by SQL_FAULT_FILE and makes this worker slow, or makes it crash.
const { isMainThread, parentPort } = require('node:worker_threads');
const fs = require('node:fs');

if (!isMainThread && process.env.SQL_FAULT_FILE) {
  const all = JSON.parse(fs.readFileSync(process.env.SQL_FAULT_FILE, 'utf8'));
  let n = 0; // how many workers started before this one; the ticket files keep two that start together apart
  for (;; n += 1) { try { fs.closeSync(fs.openSync(`${all.log}.${n}`, 'wx')); break; } catch (err) { if (err.code !== 'EEXIST') throw err; } }
  fs.appendFileSync(all.log, '.');
  const f = all.each ? all.each[n] ?? {} : all;
  const on = f.only ? f.only.includes(n) : n < (f.times ?? Infinity);
  const sleep = (ms) => { if (ms > 0) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms); };
  if (on && f.crash === 'start') throw new Error('the engine could not start (test fault)');
  if (on && f.crash === 'start-exit') process.exit(3);
  if (on) sleep(f.startDelayMs); // a server that is slow to start the engine
  if (on && (f.runDelayMs || f.crash === 'run')) { // slow, or gone, once the query was handed over
    parentPort.on('message', () => { if (f.crash === 'run') process.exit(4); sleep(f.runDelayMs); });
  }
}
