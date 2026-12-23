import { useState } from 'react';
import { Check, ChevronDown, CircleHelp, Minus, X } from 'lucide-react';

/**
 * Phase 13 B: the evaluation's answers, revealed only here on the results page (the submit response's
 * review[]: prompt, options, your response, the correct answer and its explanation). Nothing during the
 * test showed right or wrong.
 */

/** An interactive task's answer (the student's trace or the solver's key) in words. */
function taskText(v) {
  if (v.sql) return v.sql;
  if (v.actions) return v.actions.join(', ');
  if (v.tables) return v.tables.map((t) => `(${t.join(', ')})`).join('  ');
  if (v.expand) return `expanded ${v.expand.join(', ') || 'nothing'}; path ${v.path?.join(' → ') || 'none'}`;
  return null;
}

function textOf(item, value) {
  if (value === null || value === undefined || value === '') return null;
  const opt = new Map((item.options ?? []).map((o) => [String(o.key).toUpperCase(), o.text]));
  const one = (k) => opt.get(String(k).toUpperCase()) ?? String(k);
  switch (item.qtype) {
    case 'task': return taskText(value);
    case 'mcq': return one(value);
    case 'multi': return (Array.isArray(value) ? value : [value]).map(one).join(', ');
    case 'ordering': return (Array.isArray(value) ? value : [value]).map(one).join(' → ');
    case 'numeric': return String(typeof value === 'object' ? value.value : value);
    default: return Array.isArray(value) ? value.join(' / ') : String(value);
  }
}

function Item({ item, n }) {
  const [open, setOpen] = useState(false);
  const partial = !item.is_correct && item.partial_score > 0;
  // Phase 1C: said "I don't know this yet": neither right nor wrong.
  const mark = item.unsure
    ? { Icon: CircleHelp, cls: 'border-card-border bg-app-bg text-text-muted', word: "You said you didn't know this yet" }
    : item.is_correct
    ? { Icon: Check, cls: 'border-positive/40 bg-positive/10 text-positive', word: 'Correct' }
    : !item.answered
      ? { Icon: Minus, cls: 'border-card-border bg-app-bg text-text-muted', word: 'Skipped' }
      : { Icon: X, cls: 'border-red-400/40 bg-red-500/10 text-red-400', word: partial ? `Partly right (${Math.round(item.partial_score * 100)}%)` : 'Not quite' };
  return (
    <li className="rounded-xl border border-card-border" data-review-q={item.question_id} data-review-correct={item.unsure ? 'unsure' : item.is_correct ? 'true' : 'false'}>
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open}
        className="flex w-full items-start gap-3 p-3 text-left">
        <span className={`mt-0.5 inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-semibold ${mark.cls}`}>
          <mark.Icon className="h-3.5 w-3.5" /> Q{n}
        </span>
        <span className="flex-1 text-sm text-text-main">{item.prompt}</span>
        <ChevronDown className={`mt-0.5 h-4 w-4 shrink-0 text-text-muted transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <div className="space-y-1.5 break-words border-t border-card-border px-3 py-3 text-sm">
          {item.unsure ? <p className="text-text-muted">{mark.word}.</p>
            : <p><span className="text-text-muted">{mark.word}. Your answer: </span><span className="font-medium text-text-main">{textOf(item, item.response) ?? 'no answer'}</span></p>}
          {!item.is_correct && <p><span className="text-text-muted">Answer: </span><span className="font-medium text-text-main">{textOf(item, item.correct)}</span></p>}
          {item.explanation && <p className="text-text-muted">{item.explanation}</p>}
        </div>
      )}
    </li>
  );
}

export default function EvaluationReview({ review }) {
  const subjects = [];
  for (const r of review) {
    let s = subjects.find((x) => x.name === r.subject_name);
    if (!s) subjects.push((s = { name: r.subject_name, items: [] }));
    s.items.push(r);
  }
  return (
    <div className="bg-card-bg border border-card-border rounded-2xl p-5" data-testid="evaluation-review">
      <h3 className="font-semibold text-text-main">Your answers</h3>
      <p className="mb-4 text-xs text-text-muted">Now you can see how each one went. Tap a question for the answer and why.</p>
      <div className="space-y-5">
        {subjects.map((s) => (
          <section key={s.name}>
            <h4 className="mb-2 text-sm font-semibold text-text-muted">{s.name} · {s.items.filter((i) => i.is_correct).length}/{s.items.length} correct{s.items.some((i) => i.unsure) ? ` · ${s.items.filter((i) => i.unsure).length} not known yet` : ''}</h4>
            <ol className="space-y-2">
              {s.items.map((item) => <Item key={item.question_id} item={item} n={item.position + 1} />)}
            </ol>
          </section>
        ))}
      </div>
    </div>
  );
}
