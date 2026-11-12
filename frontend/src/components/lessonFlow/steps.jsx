import { Suspense, useEffect, useRef, useState } from 'react';
import { useAnimate, useReducedMotion } from 'framer-motion';
import { AlertTriangle, BookOpen, CheckCircle2, Eye, HelpCircle, Lightbulb, Sparkles } from 'lucide-react';
import Markdown from '../common/Markdown';
import QuestionRenderer from '../assessment/QuestionRenderer';
import { lessonWidgetsById } from '../lessonWidgets/LessonWidget';
import { WidgetBoundary } from '../lessonWidgets/WidgetFrame';
import { steveEvents } from '../steve/steveBus';
import { gradeCheckpoint } from './gradeCheckpoint';

export const MAX_TRIES = 3;

// Steve's bubble only reacts; the card carries the actual hint, praise and explanation, so the two
// never show the same text.
const CORRECT_REACTIONS = ['Nice one!', 'You got it!', 'Spot on!'];
const WRONG_REACTION = 'Not quite. The hint on the card points the way.';
const REVIEW_REACTION = "Read the explanation on the card. Want to talk it through?";
// Keeps feedback clear of the fixed Back/Continue bar when it scrolls into view.
const clearOfBar = { scrollMarginBottom: 'calc(var(--flow-bar-h, 88px) + 16px)', scrollMarginTop: '80px' };

const card = 'bg-card-bg border border-card-border rounded-2xl p-6 sm:p-8';
const eyebrow = 'flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-accent-ink mb-3';

function Visual({ visual }) {
  if (!visual) return null;
  if (visual.kind === 'code') {
    return (
      <pre className="mt-5 rounded-xl bg-app-bg border border-card-border p-4 text-sm text-text-main overflow-x-auto font-mono whitespace-pre">
        {visual.code ?? visual.content ?? ''}
      </pre>
    );
  }
  if (visual.kind === 'image' && visual.src) {
    return <img src={visual.src} alt={visual.alt ?? ''} className="mt-5 rounded-xl border border-card-border max-w-full" />;
  }
  if (visual.kind === 'table' && Array.isArray(visual.columns) && Array.isArray(visual.rows)) {
    return (
      <div className="mt-5 overflow-x-auto rounded-xl border border-card-border">
        <table className="w-full text-sm">
          <thead className="bg-app-bg text-text-muted">
            <tr>{visual.columns.map((c) => <th key={c} className="px-3 py-2 text-left font-semibold">{c}</th>)}</tr>
          </thead>
          <tbody>
            {visual.rows.map((r, ri) => (
              <tr key={ri} className="border-t border-card-border">
                {r.map((cell, ci) => <td key={ci} className="px-3 py-2 text-text-main">{String(cell)}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }
  return null;
}

export function ConceptStep({ step }) {
  const [revealed, setRevealed] = useState(false);
  return (
    <section className={card} data-testid="flow-concept">
      <p className={eyebrow}><BookOpen className="h-4 w-4" /> Learn</p>
      <h2 className="text-xl sm:text-2xl font-semibold text-text-main mb-4">{step.title}</h2>
      <Markdown className="text-text-main/90 text-[1.05rem]">{step.body_md}</Markdown>
      <Visual visual={step.visual} />
      {step.reveal_md && (
        revealed ? (
          <div className="mt-6 rounded-xl bg-sage-accent/5 border border-sage-accent/30 p-4" data-testid="flow-reveal">
            <p className="text-xs font-semibold uppercase tracking-wide text-accent-ink mb-2">Solution</p>
            <Markdown className="text-text-main/90">{step.reveal_md}</Markdown>
          </div>
        ) : (
          <button type="button" onClick={() => setRevealed(true)}
            className="mt-6 inline-flex items-center gap-2 px-4 py-2 rounded-full border border-sage-accent/50 text-accent-ink text-sm font-medium hover:bg-sage-accent/10">
            <Eye className="h-4 w-4" /> Show me
          </button>
        )
      )}
    </section>
  );
}

/** A widget by id, or null when the id isn't known (the caller shows "not available"). */
function FlowWidget({ id, topicId }) {
  const Widget = lessonWidgetsById[id];
  if (!Widget) return null;
  return (
    <WidgetBoundary>
      <Suspense fallback={<div className="h-64 bg-card-bg rounded-2xl animate-pulse" />}>
        <Widget topicId={topicId} hideCheck />
      </Suspense>
    </WidgetBoundary>
  );
}

export function WidgetStep({ step, topicId }) {
  return (
    <div className="space-y-4" data-testid="flow-widget">
      {step.intro_md && <Markdown className="text-text-main/90 px-1">{step.intro_md}</Markdown>}
      <FlowWidget id={step.widget} topicId={topicId} />
    </div>
  );
}

export function UnavailableStep() {
  return (
    <section className={`${card} text-center`} data-testid="flow-unavailable">
      <HelpCircle className="h-8 w-8 text-text-muted mx-auto mb-3" />
      <p className="font-medium text-text-main">This step isn't available</p>
      <p className="text-sm text-text-muted mt-1">You can carry on with the next one.</p>
    </section>
  );
}

const sameValue = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/**
 * A question that gates Continue until it's answered right, or until MAX_TRIES wrong answers (then the
 * explanation shows and the step is marked "needs review"). `saved` is the stored result when the
 * step was already answered; it then shows read-only and doesn't gate.
 */
export function CheckpointStep({ step, topicId, saved, onResolve }) {
  const reduceMotion = useReducedMotion();
  const [scope, animate] = useAnimate();
  const [value, setValue] = useState(saved?.value);
  const [tries, setTries] = useState(0);
  const [lastWrong, setLastWrong] = useState(undefined);
  const feedbackRef = useRef(null);
  const acted = useRef(false);
  const status = saved?.status ?? null; // correct | needs_review | null (open)
  const q = step.question;
  const hints = step.hints ?? [];
  const hint = tries > 0 && !status ? hints[Math.min(tries - 1, hints.length - 1)] : null;

  const check = () => {
    if (value === undefined || status) return;
    if (gradeCheckpoint(q, value)) {
      steveEvents.onAnswerCorrect({ line: CORRECT_REACTIONS[tries % CORRECT_REACTIONS.length] });
      acted.current = true;
      onResolve('correct', value);
      return;
    }
    const n = tries + 1;
    setTries(n);
    setLastWrong(value);
    steveEvents.onAnswerWrong({ line: n >= MAX_TRIES ? REVIEW_REACTION : WRONG_REACTION, prompt: q.prompt });
    acted.current = true;
    if (!reduceMotion && scope.current) animate(scope.current, { x: [0, -10, 10, -6, 6, 0] }, { duration: 0.4 });
    if (n >= MAX_TRIES) onResolve('needs_review', value);
  };

  // After a Check, bring the hint or explanation fully into view above the bar (not on a revisit).
  useEffect(() => {
    if (!acted.current) return;
    acted.current = false;
    feedbackRef.current?.scrollIntoView({ block: 'nearest', behavior: reduceMotion ? 'auto' : 'smooth' });
  }, [tries, status, reduceMotion]);

  const canCheck = !status && value !== undefined && !(lastWrong !== undefined && sameValue(value, lastWrong));

  return (
    <div className="space-y-4" data-testid="flow-checkpoint">
      {step.widget && <FlowWidget id={step.widget} topicId={topicId} />}
      <section ref={scope} className={card} data-steve-avoid>
        <div className="flex items-center justify-between gap-3 mb-3">
          <p className={`${eyebrow} mb-0`}><Sparkles className="h-4 w-4" /> Check your understanding</p>
          {status === 'needs_review' && (
            <span data-testid="needs-review" className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-400/15 text-amber-400">
              <AlertTriangle className="h-3.5 w-3.5" /> Needs review
            </span>
          )}
        </div>
        <fieldset disabled={Boolean(status)} className="disabled:opacity-80">
          <QuestionRenderer question={q} value={value} onChange={setValue} />
        </fieldset>

        {!status && (
          <div className="mt-6 flex flex-wrap items-center gap-3">
            <button type="button" onClick={check} disabled={!canCheck} data-testid="checkpoint-check"
              className="px-6 py-2.5 rounded-full bg-sage-accent text-btn-primary-text font-semibold hover:bg-sage-accent/90 disabled:opacity-40 disabled:cursor-not-allowed">
              Check
            </button>
            {tries > 0 && (
              <span className="text-xs text-text-muted tabular-nums">{MAX_TRIES - tries} {MAX_TRIES - tries === 1 ? 'try' : 'tries'} left</span>
            )}
          </div>
        )}

        {hint && (
          <p role="status" data-testid="checkpoint-hint" ref={feedbackRef} style={clearOfBar} className="mt-4 flex gap-2 rounded-xl bg-red-500/10 border border-red-400/30 p-3 text-sm text-text-main">
            <Lightbulb className="h-4 w-4 mt-0.5 shrink-0 text-amber-400" />
            <span><span className="font-semibold">Not quite.</span> {hint}</span>
          </p>
        )}

        {status && (
          <div role="status" data-testid="checkpoint-result" ref={feedbackRef} style={clearOfBar}
            className={`mt-6 rounded-xl p-4 border ${status === 'correct' ? 'bg-positive/10 border-positive/40' : 'bg-amber-400/10 border-amber-400/40'}`}>
            <p className={`flex items-center gap-2 font-semibold mb-2 ${status === 'correct' ? 'text-positive' : 'text-amber-400'}`}>
              {status === 'correct' ? <CheckCircle2 className="h-5 w-5" /> : <AlertTriangle className="h-5 w-5" />}
              {status === 'correct' ? step.praise : "Here's how it works. We've marked this one to review."}
            </p>
            <Markdown className="text-sm text-text-main/90">{step.explanation_md}</Markdown>
          </div>
        )}
      </section>
    </div>
  );
}
