import { useEffect, useRef, useState } from 'react';
import { useReducedMotion } from 'framer-motion';
import { CheckCircle2, Eye, Lightbulb } from 'lucide-react';
import Markdown from '../common/Markdown';
import QuestionRenderer from '../assessment/QuestionRenderer';
import { steveEvents } from '../steve/steveBus';
import { gradeCheckpoint } from './gradeCheckpoint';
import WhyExplainer from './WhyExplainer';
import { card, clearOfBar, eyebrow, PREDICT_RIGHT_REACTION, PREDICT_WRONG_REACTION, primaryButton } from './flowCopy';

/**
 * Guess first, then see. Never gates Continue, has no retries, awards nothing. `saved` is the stored
 * { value, correct } once revealed; a revisit shows that revealed state.
 */
export default function PredictStep({ step, saved, onReveal }) {
  const reduceMotion = useReducedMotion();
  const [value, setValue] = useState(saved?.value);
  const revealRef = useRef(null);
  const acted = useRef(false);
  const revealed = Boolean(saved);
  const question = { ...step.question, prompt: step.prompt };

  const reveal = () => {
    if (value === undefined || revealed) return;
    const correct = gradeCheckpoint(step.question, value);
    // One short line from Steve; the card holds the explanation.
    if (correct) steveEvents.onAnswerCorrect({ line: PREDICT_RIGHT_REACTION, mood: 'happy' });
    else steveEvents.onWidget({ line: PREDICT_WRONG_REACTION, mood: 'encourage', pose: 'encourage' });
    acted.current = true;
    onReveal({ value, correct });
  };

  useEffect(() => {
    if (!acted.current || !revealed) return;
    acted.current = false;
    revealRef.current?.scrollIntoView({ block: 'nearest', behavior: reduceMotion ? 'auto' : 'smooth' });
  }, [revealed, reduceMotion]);

  return (
    <section className={card} data-testid="flow-predict" data-steve-avoid>
      <p className={eyebrow}><Lightbulb className="h-4 w-4" /> Predict</p>
      <p className="text-sm text-text-muted mb-4">Make your best guess. There's no score here.</p>
      <fieldset disabled={revealed} className="disabled:opacity-80">
        <QuestionRenderer question={question} value={value} onChange={setValue} />
      </fieldset>

      {!revealed && (
        <button type="button" onClick={reveal} disabled={value === undefined} data-testid="predict-reveal"
          className={`mt-6 inline-flex items-center gap-2 ${primaryButton}`}>
          <Eye className="h-4 w-4" /> Reveal
        </button>
      )}

      {revealed && (
        <div ref={revealRef} role="status" data-testid="predict-result" style={clearOfBar}
          className={`mt-6 rounded-xl p-4 border ${saved.correct ? 'bg-positive/10 border-positive/40' : 'bg-sage-accent/5 border-sage-accent/30'}`}>
          <p className={`flex items-center gap-2 font-semibold mb-2 ${saved.correct ? 'text-positive' : 'text-accent-ink'}`}>
            {saved.correct ? <CheckCircle2 className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
            {saved.correct ? step.praise : "Not quite. Here's what really happens."}
          </p>
          <Markdown className="text-sm text-text-main/90">{step.reveal_md}</Markdown>
          <WhyExplainer md={step.reveal_md} stepId={step.id} />
        </div>
      )}
    </section>
  );
}
