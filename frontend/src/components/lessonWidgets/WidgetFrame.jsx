import { Component, useEffect, useRef, useState } from 'react';
import { Check, MessageCircle, RotateCcw, Sparkles, X } from 'lucide-react';
import { useSteve } from '../steve/steveContext';
import { steveEvents } from '../steve/steveBus';

/**
 * Steve narrates when key changes (never for the initial state), once the student stops moving a
 * control. Compares against the last key seen rather than a "first render" flag, so StrictMode's
 * double-run of effects in dev can't make the initial state narrate.
 */
export function useNarration(key, line, mood) {
  const lastKey = useRef(key);
  const latest = useRef({ line, mood });
  useEffect(() => {
    latest.current = { line, mood };
  });
  useEffect(() => {
    if (lastKey.current === key) return undefined;
    lastKey.current = key;
    const timer = setTimeout(() => steveEvents.onWidget(latest.current), 350);
    return () => clearTimeout(timer);
  }, [key]);
}

/**
 * One try-it question under a widget. Wrong answers get Steve's pointer to the idea (hint), never the
 * answer; the student can keep trying.
 * check: { prompt, options: [{ text, correct? }], hint, praise }
 */
function QuickCheck({ check }) {
  const [picked, setPicked] = useState(null);
  const answered = check.options[picked];
  const pick = (i) => {
    setPicked(i);
    if (check.options[i].correct) steveEvents.onAnswerCorrect({ line: check.praise });
    else steveEvents.onAnswerWrong({ line: check.hint, prompt: check.prompt });
  };
  return (
    <div className="mt-5 pt-4 border-t border-card-border">
      <p className="text-sm font-semibold text-text-main mb-2">Try it: {check.prompt}</p>
      <div className="flex flex-wrap gap-2">
        {check.options.map((o, i) => {
          const tone = picked !== i ? 'border-card-border text-text-main hover:border-sage-accent/50'
            : o.correct ? 'border-positive/50 bg-positive/10 text-positive' : 'border-red-400/40 bg-red-500/10 text-red-400';
          return (
            <button key={o.text} type="button" aria-pressed={picked === i} onClick={() => pick(i)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border text-sm font-medium ${tone}`}>
              {picked === i && (o.correct ? <Check className="h-4 w-4" /> : <X className="h-4 w-4" />)}
              {o.text}
            </button>
          );
        })}
      </div>
      {answered && <p className="mt-2 text-sm text-text-muted" role="status">{answered.correct ? check.praise : check.hint}</p>}
    </div>
  );
}

/** The card every lesson widget sits in: heading, the visual, reset, "ask Steve", and a quick check
 * (hideCheck drops the quick check, e.g. when the lesson flow asks its own checkpoint). */
export function WidgetFrame({ title, intro, children, onReset, topicId, describe, check, hideCheck = false }) {
  const steve = useSteve();
  const askSteve = () => steve?.ask(topicId, `I'm trying the ${title} and I see this: ${describe()} Help me understand what's going on here.`);
  return (
    <section data-testid="lesson-widget" className="bg-card-bg border border-sage-accent/30 rounded-2xl p-6">
      <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-accent-ink mb-2">
        <Sparkles className="h-4 w-4" /> Try it yourself
      </p>
      <h3 className="text-lg font-semibold text-text-main">{title}</h3>
      <p className="text-sm text-text-muted mb-4">{intro}</p>
      {children}
      <div className="mt-4 flex flex-wrap gap-4">
        {onReset && (
          <button type="button" onClick={onReset} className="inline-flex items-center gap-1.5 text-sm text-text-muted hover:text-text-main">
            <RotateCcw className="h-4 w-4" /> Reset
          </button>
        )}
        {steve && (
          <button type="button" onClick={askSteve} className="inline-flex items-center gap-1.5 text-sm font-medium text-accent-ink hover:underline">
            <MessageCircle className="h-4 w-4" /> Ask Steve about this
          </button>
        )}
      </div>
      {check && !hideCheck && <QuickCheck check={check} />}
    </section>
  );
}

/** A broken widget disappears and the lesson text carries on. */
export class WidgetBoundary extends Component {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error) {
    console.warn(`Lesson widget failed: ${error?.message ?? error}`);
  }

  render() {
    return this.state.failed ? null : this.props.children;
  }
}
