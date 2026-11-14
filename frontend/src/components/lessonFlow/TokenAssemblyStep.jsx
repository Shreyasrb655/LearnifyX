import { useEffect, useRef, useState } from 'react';
import { useAnimate, useReducedMotion } from 'framer-motion';
import { AlertTriangle, CheckCircle2, Lightbulb, Puzzle, Table2, X } from 'lucide-react';
import Markdown from '../common/Markdown';
import { TableView } from '../lessonWidgets/primitives';
import { runQueryText } from '../lessonWidgets/logic';
import { steveEvents } from '../steve/steveBus';
import { fillSkeleton, gradeAssembly, parseSkeleton } from './gradeCheckpoint';
import WhyExplainer from './WhyExplainer';
import {
  card, clearOfBar, CORRECT_REACTIONS, eyebrow, MAX_TRIES, primaryButton, REVIEW_REACTION, WRONG_REACTION,
} from './flowCopy';

const fmt = (n) => (typeof n === 'number' ? Math.round(n * 100) / 100 : n).toLocaleString('en-IN');

/** The live result under the assembly: the query's output over the lesson's fixed data. */
function LiveOutput({ kind, sql }) {
  let body;
  if (kind !== 'sql') return null;
  if (sql === null) {
    body = <p className="text-sm text-text-muted">Fill the blanks to see the result.</p>;
  } else {
    const r = runQueryText(sql);
    body = r.status === 'ok'
      ? (
        <TableView caption={`${r.rows.length} row${r.rows.length === 1 ? '' : 's'}`} rows={r.rows} rowKey={(row) => String(row._key)}
          columns={r.columns.map((c) => ({ ...c, render: c.numeric ? (row) => fmt(row[c.key]) : undefined }))} />
      )
      : <p className="text-sm text-text-muted">This query wouldn't run yet: {r.reason}</p>;
  }
  return (
    <div className="mt-5 rounded-xl border border-card-border bg-app-bg/40 p-4" data-testid="assembly-output" aria-live="polite">
      <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-text-muted mb-2">
        <Table2 className="h-4 w-4" /> Result
      </p>
      {body}
    </div>
  );
}

/**
 * Build the answer from token chips: tapping a chip fills the next empty blank, tapping a filled blank
 * clears it. A used chip leaves an empty slot in the tray, so nothing reflows. Gated like a checkpoint
 * (MAX_TRIES wrong answers unlock it with the explanation and "needs review"). `saved` is the stored
 * { status, value } with value = the token in each blank.
 */
export default function TokenAssemblyStep({ step, saved, onResolve }) {
  const reduceMotion = useReducedMotion();
  const [scope, animate] = useAnimate();
  const parts = parseSkeleton(step.skeleton);
  const blanks = step.solution.length;
  // filled[b] = index into step.tokens, or null.
  const [filled, setFilled] = useState(() => {
    const start = Array(blanks).fill(null);
    (saved?.value ?? []).forEach((t, b) => { const i = step.tokens.indexOf(t); if (b < blanks && i >= 0) start[b] = i; });
    return start;
  });
  const [tries, setTries] = useState(0);
  const [lastWrong, setLastWrong] = useState(null);
  const feedbackRef = useRef(null);
  const acted = useRef(false);
  const status = saved?.status ?? null;
  const hints = step.hints ?? [];
  const hint = tries > 0 && !status ? hints[Math.min(tries - 1, hints.length - 1)] : null;
  const tokensIn = filled.map((i) => (i === null ? null : step.tokens[i]));
  const complete = filled.every((i) => i !== null);

  const place = (tokenIndex) => {
    if (status || filled.includes(tokenIndex)) return;
    const b = filled.indexOf(null);
    if (b < 0) return;
    setFilled((f) => f.map((v, i) => (i === b ? tokenIndex : v)));
  };
  const clear = (b) => {
    if (status) return;
    setFilled((f) => f.map((v, i) => (i === b ? null : v)));
  };

  const check = () => {
    if (!complete || status) return;
    if (gradeAssembly(step.solution, tokensIn)) {
      steveEvents.onAnswerCorrect({ line: CORRECT_REACTIONS[tries % CORRECT_REACTIONS.length], mood: 'happy' });
      acted.current = true;
      onResolve('correct', tokensIn);
      return;
    }
    const n = tries + 1;
    setTries(n);
    setLastWrong(JSON.stringify(filled));
    steveEvents.onAnswerWrong({ line: n >= MAX_TRIES ? REVIEW_REACTION : WRONG_REACTION, prompt: step.prompt });
    acted.current = true;
    if (!reduceMotion && scope.current) animate(scope.current, { x: [0, -10, 10, -6, 6, 0] }, { duration: 0.4 });
    if (n >= MAX_TRIES) onResolve('needs_review', tokensIn);
  };

  useEffect(() => {
    if (!acted.current) return;
    acted.current = false;
    feedbackRef.current?.scrollIntoView({ block: 'nearest', behavior: reduceMotion ? 'auto' : 'smooth' });
  }, [tries, status, reduceMotion]);

  const canCheck = !status && complete && lastWrong !== JSON.stringify(filled);
  const chip = 'inline-flex items-center rounded-lg border px-2.5 py-1.5 font-mono text-xs sm:text-sm text-left';

  return (
    <section ref={scope} className={card} data-testid="flow-assembly" data-steve-avoid>
      <div className="flex items-center justify-between gap-3 mb-3">
        <p className={`${eyebrow} mb-0`}><Puzzle className="h-4 w-4" /> Build it</p>
        {status === 'needs_review' && (
          <span data-testid="needs-review" className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-400/15 text-amber-400">
            <AlertTriangle className="h-3.5 w-3.5" /> Needs review
          </span>
        )}
      </div>
      <h2 className="text-lg sm:text-xl font-semibold text-text-main leading-relaxed mb-4">{step.prompt}</h2>

      {/* The skeleton with its blanks. Filled blanks are buttons: tap to send the chip back. */}
      <div className="rounded-xl bg-app-bg border border-card-border p-4 font-mono text-xs sm:text-sm text-text-main whitespace-pre overflow-x-auto [scrollbar-width:none] leading-8" data-testid="assembly-skeleton">
        {parts.map((p, i) => {
          if (typeof p === 'string') return <span key={i}>{p}</span>;
          const t = filled[p.blank];
          return t === null ? (
            <span key={i} data-testid={`blank-${p.blank + 1}`} aria-label={`Blank ${p.blank + 1}, empty`}
              className={`inline-block align-middle min-w-[7rem] h-7 rounded-md border-2 border-dashed ${filled.indexOf(null) === p.blank && !status ? 'border-sage-accent/70' : 'border-card-border'}`} />
          ) : (
            <button key={i} type="button" onClick={() => clear(p.blank)} disabled={Boolean(status)} data-testid={`blank-${p.blank + 1}`}
              aria-label={`Blank ${p.blank + 1}: ${step.tokens[t]}. Tap to clear.`}
              className="inline-flex items-center gap-1.5 align-middle h-7 rounded-md border border-sage-accent/60 bg-sage-accent/10 px-2 py-0 leading-none text-text-main hover:bg-sage-accent/20 disabled:hover:bg-sage-accent/10 whitespace-nowrap text-left">
              {step.tokens[t]}
              {!status && <X className="h-3.5 w-3.5 shrink-0 text-text-muted" aria-hidden />}
            </button>
          );
        })}
      </div>

      {/* The tray. A used chip keeps its place as an empty outline, so the others never move. */}
      <div className="mt-4 flex flex-wrap gap-2" role="group" aria-label="Pieces" data-testid="assembly-tray">
        {step.tokens.map((t, i) => {
          const used = filled.includes(i);
          return used ? (
            <span key={t} data-testid={`slot-${i}`} aria-hidden className={`${chip} border-dashed border-card-border`}>
              <span className="invisible">{t}</span>
            </span>
          ) : (
            <button key={t} type="button" data-testid={`slot-${i}`} onClick={() => place(i)} disabled={Boolean(status) || complete}
              className={`${chip} border-card-border bg-card-bg hover:border-sage-accent/60 disabled:opacity-50 disabled:cursor-not-allowed`}>
              {t}
            </button>
          );
        })}
      </div>

      {step.live_output && <LiveOutput kind={step.live_output.kind} sql={fillSkeleton(step.skeleton, tokensIn)} />}

      {!status && (
        <div className="mt-6 flex flex-wrap items-center gap-3">
          <button type="button" onClick={check} disabled={!canCheck} data-testid="checkpoint-check" className={primaryButton}>Check</button>
          {tries > 0 && (
            <span className="text-xs text-text-muted tabular-nums">{MAX_TRIES - tries} {MAX_TRIES - tries === 1 ? 'try' : 'tries'} left</span>
          )}
        </div>
      )}

      {hint && (
        <p role="status" data-testid="checkpoint-hint" ref={feedbackRef} style={clearOfBar}
          className="mt-4 flex gap-2 rounded-xl bg-red-500/10 border border-red-400/30 p-3 text-sm text-text-main">
          <Lightbulb className="h-4 w-4 mt-0.5 shrink-0 text-amber-400" />
          <span><span className="font-semibold">Not quite.</span> {hint}</span>
        </p>
      )}

      {status && (
        <div role="status" data-testid="checkpoint-result" ref={feedbackRef} style={clearOfBar}
          className={`mt-6 rounded-xl p-4 border ${status === 'correct' ? 'bg-positive/10 border-positive/40' : 'bg-amber-400/10 border-amber-400/40'}`}>
          <p className={`flex items-center gap-2 font-semibold mb-2 ${status === 'correct' ? 'text-positive' : 'text-amber-400'}`}>
            {status === 'correct' ? <CheckCircle2 className="h-5 w-5" /> : <AlertTriangle className="h-5 w-5" />}
            {status === 'correct' ? step.praise : "Here's how it fits together. We've marked this one to review."}
          </p>
          <Markdown className="text-sm text-text-main/90">{step.explanation_md}</Markdown>
          <WhyExplainer md={step.explanation_md} stepId={step.id} />
        </div>
      )}
    </section>
  );
}
