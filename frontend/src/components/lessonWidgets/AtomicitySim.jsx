import { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Play } from 'lucide-react';
import { ActionButton, ControlRow, TableView, Toggle } from './primitives';
import { useNarration, WidgetFrame } from './WidgetFrame';
import { ATOMICITY_START, atomicityStep, STARTING_TOTAL } from './logic';

const OUTCOME = {
  committed: { text: 'Committed. Both steps happened.', line: 'Both steps ran, so the transfer is complete and no money moved out of thin air.', mood: 'celebrate' },
  rolledBack: { text: 'Rolled back. It is as if the transfer never started.', line: 'That is the A in ACID: all of the transaction happens, or none of it does. The rollback saved the 100.', mood: 'celebrate' },
  lost: { text: 'Anomaly! 100 has vanished from the bank.', line: 'A was debited but B never got credited. Half a transaction is exactly what atomicity forbids.', mood: 'encourage' },
};

const CHECK = {
  prompt: 'Turn the crash on and atomicity off, then run it. What total do the accounts end on?',
  options: [{ text: '800' }, { text: '700', correct: true }, { text: '600' }],
  hint: 'Count how many of the two steps actually finished before the crash. Then run it and read the total.',
  praise: 'Right! The debit landed and the credit never did, so 100 is gone.',
};

export default function AtomicitySim({ topicId, hideCheck = false }) {
  const [crash, setCrash] = useState(false);
  const [atomicity, setAtomicity] = useState(false);
  const [sim, setSim] = useState(ATOMICITY_START);
  const total = sim.a + sim.b;
  const outcome = OUTCOME[sim.outcome];
  const reset = () => setSim(ATOMICITY_START);
  const change = (setter) => (value) => {
    setter(value);
    reset(); // a new setup starts a new transfer
  };
  useNarration(sim.outcome ?? `stage${sim.stage}`, outcome?.line ?? 'Step 1 done: A is down 100 and B has nothing yet. This is the dangerous moment.', outcome?.mood);

  const accounts = [{ name: 'A', balance: sim.a }, { name: 'B', balance: sim.b }];
  return (
    <WidgetFrame title="Atomicity Simulator" topicId={topicId} hideCheck={hideCheck} check={CHECK}
      onReset={() => { reset(); setCrash(false); setAtomicity(false); }}
      intro="Transfer 100 from account A to account B. It takes two steps, and a crash can land between them."
      describe={() => `crash ${crash ? 'on' : 'off'}, atomicity ${atomicity ? 'on' : 'off'}, A=${sim.a}, B=${sim.b}, total ${total}. ${outcome?.text ?? ''}`}>
      <ControlRow>
        <Toggle label="Crash between steps" checked={crash} onChange={change(setCrash)} />
        <Toggle label="Atomicity / rollback" checked={atomicity} onChange={change(setAtomicity)} />
        <ActionButton primary disabled={Boolean(sim.outcome)} onClick={() => setSim((s) => atomicityStep(s, { crash, atomicity }))}>
          <Play className="h-4 w-4" /> {sim.stage === 0 ? 'Run step 1' : 'Run step 2'}
        </ActionButton>
      </ControlRow>

      <div className="grid gap-4 sm:grid-cols-2">
        <TableView caption="accounts" rows={accounts} rowKey={(r) => r.name}
          columns={[{ key: 'name', label: 'account' }, { key: 'balance', label: 'balance', numeric: true }]}
          rowTone={() => (sim.outcome === 'lost' ? 'bad' : undefined)} />
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-text-muted mb-1.5">Total in the bank</p>
          <p data-testid="atomicity-total" className={`text-4xl font-bold tabular-nums transition-colors ${total === STARTING_TOTAL ? 'text-text-main' : 'text-red-400'}`}>{total}</p>
          <p className="text-sm text-text-muted">Should always be {STARTING_TOTAL}</p>
          <ol className="mt-3 space-y-1 text-sm text-text-muted">
            <AnimatePresence initial={false}>
              {sim.log.map((entry) => (
                <motion.li key={entry} initial={{ opacity: 0, x: -6 }} animate={{ opacity: 1, x: 0 }}>{entry}</motion.li>
              ))}
            </AnimatePresence>
          </ol>
        </div>
      </div>
      {outcome && (
        <p data-testid="atomicity-outcome" role="status"
          className={`mt-3 text-sm font-semibold ${sim.outcome === 'lost' ? 'text-red-400' : 'text-positive'}`}>{outcome.text}</p>
      )}
    </WidgetFrame>
  );
}
