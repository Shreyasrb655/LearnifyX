import { useState } from 'react';
import { motion } from 'framer-motion';
import { Eye } from 'lucide-react';
import { ActionButton, GraphCanvas } from './primitives';

// Diagrams for the AI lessons. Wording and numbers come from each lesson's own text.

/** Click through ordered blocks one at a time. steps: [{ title, body }] */
function StepReveal({ steps }) {
  const [shown, setShown] = useState(1);
  return (
    <div className="mt-4">
      <ol className="space-y-2">
        {steps.slice(0, shown).map((s) => (
          <motion.li key={s.title} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }}
            className="rounded-xl border border-card-border p-3 text-sm">
            <span className="font-semibold text-text-main">{s.title}</span>
            <span className="block text-text-muted">{s.body}</span>
          </motion.li>
        ))}
      </ol>
      <div className="mt-3 flex items-center gap-3">
        <ActionButton primary disabled={shown >= steps.length} onClick={() => setShown((n) => n + 1)}>Next</ActionButton>
        <ActionButton disabled={shown <= 1} onClick={() => setShown(1)}>Start over</ActionButton>
        <span className="text-xs text-text-muted tabular-nums">{shown} of {steps.length}</span>
      </div>
    </div>
  );
}

function VisualFrame({ title, children }) {
  return (
    <section data-testid="lesson-visual" className="bg-card-bg border border-card-border rounded-2xl p-6">
      <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-accent-ink mb-2">
        <Eye className="h-4 w-4" /> See it
      </p>
      <h3 className="text-lg font-semibold text-text-main mb-2">{title}</h3>
      {children}
    </section>
  );
}

export function AgentsVisual() {
  return (
    <VisualFrame title="The agent and its environment">
      <GraphCanvas title="An agent perceives its environment through sensors and acts through actuators" height={130}
        nodes={[
          { id: 'e', x: 70, y: 65, w: 120, label: 'Environment' },
          { id: 's', x: 240, y: 25, w: 100, h: 34, label: 'Sensors' },
          { id: 'a', x: 240, y: 105, w: 100, h: 34, label: 'Actuators' },
          { id: 'g', x: 410, y: 65, w: 120, label: 'Agent', tone: 'hi' },
        ]}
        edges={[{ from: 'e', to: 's' }, { from: 's', to: 'g' }, { from: 'g', to: 'a' }, { from: 'a', to: 'e' }]} />
      <StepReveal steps={[
        { title: 'Performance', body: 'Safe, fast, legal, comfortable trips, maximising profit.' },
        { title: 'Environment', body: 'Roads, traffic, pedestrians, weather.' },
        { title: 'Actuators', body: 'Steering, accelerator, brake, signals, display.' },
        { title: 'Sensors', body: 'Cameras, LIDAR, GPS, speedometer.' },
      ]} />
    </VisualFrame>
  );
}

export function HeuristicVisual() {
  const unit = 24;
  return (
    <VisualFrame title="A* adds up f(n) = g(n) + h(n)">
      <svg viewBox="0 0 300 54" role="img" aria-label="g(n) of 7 plus h(n) of 4 makes f(n) of 11" className="w-full max-h-28">
        <rect x="0" y="6" width={7 * unit} height="30" rx="4" className="fill-sage-accent/40" />
        <rect x={7 * unit} y="6" width={4 * unit} height="30" rx="4" className="fill-positive/40" />
        <text x={3.5 * unit} y="26" textAnchor="middle" fontSize="13" fontWeight="600" className="fill-text-main">g(n) = 7</text>
        <text x={9 * unit} y="26" textAnchor="middle" fontSize="13" fontWeight="600" className="fill-text-main">h(n) = 4</text>
      </svg>
      <StepReveal steps={[
        { title: 'g(n) = 7', body: 'The path cost so far.' },
        { title: 'h(n) = 4', body: 'The heuristic estimate of the cost from n to the goal.' },
        { title: 'f(n) = 7 + 4 = 11', body: 'A* always expands the frontier node with the smallest f-value next.' },
      ]} />
    </VisualFrame>
  );
}

export function LogicVisual() {
  return (
    <VisualFrame title="Modus ponens">
      <GraphCanvas title="From P and P implies Q, infer Q" height={120}
        nodes={[
          { id: 'p', x: 90, y: 30, w: 100, h: 36, label: 'P' },
          { id: 'i', x: 90, y: 90, w: 100, h: 36, label: 'P → Q' },
          { id: 'q', x: 390, y: 60, w: 100, h: 40, label: 'Q', tone: 'good' },
        ]}
        edges={[{ from: 'p', to: 'q' }, { from: 'i', to: 'q' }]} />
      <StepReveal steps={[
        { title: 'Start with P', body: 'A fact the agent knows.' },
        { title: 'Add P → Q', body: 'A rule the agent knows.' },
        { title: 'Infer Q', body: 'Sound inference derives only true conclusions.' },
      ]} />
    </VisualFrame>
  );
}

export function BayesVisual() {
  return (
    <VisualFrame title="A positive test moves the belief">
      <svg viewBox="0 0 300 66" role="img" aria-label="Belief in the disease rises from 0.1 to 0.3" className="w-full max-h-32">
        <rect x="0" y="6" width="300" height="22" rx="4" className="fill-app-bg" />
        <rect x="0" y="6" width="30" height="22" rx="4" className="fill-text-muted/50" />
        <text x="38" y="22" fontSize="12" className="fill-text-main">P(H) = 0.1</text>
        <rect x="0" y="38" width="300" height="22" rx="4" className="fill-app-bg" />
        <rect x="0" y="38" width="90" height="22" rx="4" className="fill-sage-accent/60" />
        <text x="98" y="54" fontSize="12" className="fill-text-main">P(H | E) = 0.3</text>
      </svg>
      <StepReveal steps={[
        { title: 'P(E | H) = 0.9, P(H) = 0.1, P(E) = 0.3', body: 'What the problem gives us.' },
        { title: 'P(H | E) = P(E | H) × P(H) / P(E)', body: "Bayes' rule." },
        { title: '(0.9 × 0.1) / 0.3 = 0.09 / 0.3 = 0.3', body: 'Seeing the positive test raises the belief in the disease from 0.1 to 0.3.' },
      ]} />
    </VisualFrame>
  );
}

const MATRIX = [
  { label: 'TP', value: 40, tone: 'bg-positive/15' },
  { label: 'FP', value: 10, tone: 'bg-red-500/10' },
  { label: 'FN', value: 5, tone: 'bg-red-500/10' },
  { label: 'TN', value: 45, tone: 'bg-positive/15' },
];

export function MlVisual() {
  return (
    <VisualFrame title="Reading a confusion matrix">
      <div className="grid grid-cols-2 gap-2 max-w-xs">
        {MATRIX.map((c) => (
          <div key={c.label} className={`rounded-xl p-3 text-center ${c.tone}`}>
            <p className="text-xs font-semibold text-text-muted">{c.label}</p>
            <p className="text-2xl font-bold text-text-main tabular-nums">{c.value}</p>
          </div>
        ))}
      </div>
      <StepReveal steps={[
        { title: 'Accuracy = (40 + 45) / 100 = 0.85', body: '(TP + TN) / total.' },
        { title: 'Precision = 40 / (40 + 10) = 0.8', body: 'How many predicted positives are correct.' },
        { title: 'Recall = 40 / (40 + 5) ≈ 0.89', body: 'How many actual positives were found.' },
      ]} />
    </VisualFrame>
  );
}
