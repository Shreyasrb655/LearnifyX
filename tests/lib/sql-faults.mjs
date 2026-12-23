// Test faults for the SQL engine, from outside the app: every worker this process starts loads
// sql-fault-preload.cjs first. The app itself has no switch for this.
import { createRequire, syncBuiltinESMExports } from 'node:module';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const PRELOAD = fileURLToPath(new URL('./sql-fault-preload.cjs', import.meta.url));
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'learnifyx-sql-fault-'));
export const FAULT_FILE = path.join(dir, 'fault.json');
let generation = 0; let LOG; // a file of its own for every fault() call

/**
 * What goes wrong from now on: { startDelayMs, runDelayMs, crash: 'start' | 'start-exit' | 'run', times, only }.
 * times: only the next so many workers. only: these workers (0 = the next one). No argument: nothing goes wrong.
 * each: [first worker's fault, second worker's, ...] instead, for a different fault in every run; the rest are fine.
 */
export function fault(f = {}) {
  LOG = path.join(dir, `started-${generation += 1}.txt`);
  fs.writeFileSync(LOG, '');
  fs.writeFileSync(FAULT_FILE, JSON.stringify({ ...f, log: LOG }));
}
/** How many workers started since the last fault() call. */
export const workersStarted = () => fs.readFileSync(LOG, 'utf8').length;

const alive = new Set(); let peak = 0;
/** Workers of this process (faultsHere) that have not ended yet, and the most at one time since resetPeak(). */
export const workersAlive = () => alive.size;
export const workersPeak = () => peak;
export const resetPeak = () => { peak = alive.size; };

/** The environment that gives another process (a test's own API) the same faults. */
export const faultEnv = () => ({ SQL_FAULT_FILE: FAULT_FILE, NODE_OPTIONS: `--require ${JSON.stringify(PRELOAD.replaceAll('\\', '/'))}` });

/** For services loaded into the test process itself. */
export function faultsHere() {
  process.env.SQL_FAULT_FILE = FAULT_FILE;
  const threads = createRequire(import.meta.url)('node:worker_threads');
  const Real = threads.Worker;
  threads.Worker = class extends Real { constructor(file, options = {}) { 
    super(file, { ...options, execArgv: ['--require', PRELOAD] });
    alive.add(this); peak = Math.max(peak, alive.size);
    this.once('exit', () => alive.delete(this));
  } };
  syncBuiltinESMExports();
}
fault();
