import { useRef, useState } from 'react';
import { ArrowDown, ArrowUp, CheckCircle2, Circle, GripVertical, Square, SquareCheck } from 'lucide-react';
import VisualQuestion from '../scene/visual/VisualQuestion';
import TaskRunner, { TASK_LABELS } from '../tasks/TaskRunner';
import { VISUAL_LABELS, hasVisual, displayPrompt } from '../scene/visual/visualKinds';
import { MAX_TEXT_CHARS } from '../tasks/logic/limits.js';

/**
 * Renders one assessment question and reports the learner's response in the exact shape
 * backend/src/services/grading.js gradeAnswer expects:
 *   mcq         "B"                       (option key; compared case-insensitively)
 *   multi       ["A","C"]                 (option keys, any order; set compare + Jaccard partial)
 *   fill_blank  "candidate"               (string; trimmed/lowercased/whitespace-collapsed server-side)
 *   numeric     12.5                      (number; gradeAnswer also accepts {value}, we send the plain number)
 *   code_output "line1\nline2"            (string; trailing spaces per line and outer blank lines ignored)
 *   ordering    ["B","A","C","D"]         (every option key in the chosen order; per-position partial)
 * `value` is undefined until the learner answers.
 * A question with a presentation (the visual test pool) is drawn as a scene instead, but answers in
 * the same shape for its qtype (see scene/visual/VisualQuestion.jsx).
 */

const QTYPE_LABELS = {
  mcq: 'Choose one',
  multi: 'Choose all that apply',
  fill_blank: 'Fill in the blank',
  numeric: 'Enter a number',
  code_output: 'Predict the output',
  ordering: 'Put these in order',
};

const optionBase = 'w-full flex items-center gap-3 p-4 rounded-xl border-2 text-left transition-all';
const optionIdle = 'border-card-border text-text-main hover:border-sage-accent/50 hover:bg-app-bg/50';
const optionActive = 'border-sage-accent bg-sage-accent/10 text-text-main';
const fieldClass = 'w-full rounded-xl border-2 border-card-border bg-app-bg px-4 py-3 text-text-main placeholder:text-text-muted/70 focus:border-sage-accent focus:outline-none';

function SingleChoice({ options, value, onChange }) {
  return (
    <div role="radiogroup" className="space-y-3">
      {options.map((o) => {
        const active = value === o.key;
        return (
          <button key={o.key} type="button" role="radio" aria-checked={active} aria-label={`${o.key}. ${o.text}`}
            onClick={() => onChange(o.key)} className={`${optionBase} ${active ? optionActive : optionIdle}`}>
            {active ? <CheckCircle2 className="h-5 w-5 shrink-0 text-accent-ink" /> : <Circle className="h-5 w-5 shrink-0 text-text-muted" />}
            <span className="font-semibold text-text-muted w-5">{o.key}</span>
            <span className="leading-relaxed">{o.text}</span>
          </button>
        );
      })}
    </div>
  );
}

function MultiChoice({ options, value = [], onChange }) {
  const toggle = (key) => {
    const next = value.includes(key) ? value.filter((k) => k !== key) : [...value, key];
    // Keep served order so the payload is stable; grading is order-independent anyway.
    onChange(options.map((o) => o.key).filter((k) => next.includes(k)));
  };
  return (
    <div role="group" className="space-y-3">
      {options.map((o) => {
        const active = value.includes(o.key);
        return (
          <button key={o.key} type="button" role="checkbox" aria-checked={active} aria-label={`${o.key}. ${o.text}`}
            onClick={() => toggle(o.key)} className={`${optionBase} ${active ? optionActive : optionIdle}`}>
            {active ? <SquareCheck className="h-5 w-5 shrink-0 text-accent-ink" /> : <Square className="h-5 w-5 shrink-0 text-text-muted" />}
            <span className="font-semibold text-text-muted w-5">{o.key}</span>
            <span className="leading-relaxed">{o.text}</span>
          </button>
        );
      })}
    </div>
  );
}

function Ordering({ options, value, onChange }) {
  // Untouched: show the served (server-shuffled) order. Answered once the learner moves an item
  // or confirms the order as-is.
  const byKey = new Map(options.map((o) => [o.key, o]));
  const order = value ?? options.map((o) => o.key);
  const move = (from, to) => {
    if (to < 0 || to >= order.length) return;
    const next = [...order];
    const [item] = next.splice(from, 1);
    next.splice(to, 0, item);
    onChange(next);
  };

  // Phase 13: pointer events (mouse, touch and pen) instead of HTML5 drag-and-drop, which never
  // fires on touch screens. The item follows the pointer's row slot; the arrow buttons still work.
  const [dragKey, setDragKey] = useState(null);
  const list = useRef(null);
  const onPointerDown = (e, key) => {
    if (e.button !== 0 || e.target.closest('button')) return;
    setDragKey(key);
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };
  const onPointerMove = (e) => {
    if (!dragKey || !list.current) return;
    const items = [...list.current.querySelectorAll('[data-order-key]')];
    const from = order.indexOf(dragKey);
    const to = items.findIndex((el) => {
      const r = el.getBoundingClientRect();
      return e.clientY >= r.top && e.clientY <= r.bottom;
    });
    if (to >= 0 && to !== from) move(from, to);
  };
  const end = () => setDragKey(null);

  return (
    <div className="space-y-3">
      <ol ref={list} className="space-y-2" onPointerMove={onPointerMove} onPointerUp={end} onPointerCancel={end}>
        {order.map((key, i) => (
          <li key={key} data-order-key={key} onPointerDown={(e) => onPointerDown(e, key)}
            className={`touch-none select-none flex items-center gap-3 p-3 rounded-xl border-2 bg-app-bg/40 cursor-grab active:cursor-grabbing ${dragKey === key ? 'border-sage-accent shadow-lg' : value ? 'border-sage-accent/40' : 'border-card-border'}`}>
            <GripVertical className="h-4 w-4 shrink-0 text-text-muted" aria-hidden />
            <span className="w-6 text-sm font-semibold text-accent-ink">{i + 1}.</span>
            <span className="flex-1 text-text-main">{byKey.get(key)?.text ?? key}</span>
            <div className="flex gap-1">
              <button type="button" onClick={() => move(i, i - 1)} disabled={i === 0} aria-label={`Move "${byKey.get(key)?.text}" up`}
                className="p-1.5 rounded-lg text-text-muted hover:text-text-main hover:bg-card-border disabled:opacity-30 disabled:hover:bg-transparent">
                <ArrowUp className="h-4 w-4" />
              </button>
              <button type="button" onClick={() => move(i, i + 1)} disabled={i === order.length - 1} aria-label={`Move "${byKey.get(key)?.text}" down`}
                className="p-1.5 rounded-lg text-text-muted hover:text-text-main hover:bg-card-border disabled:opacity-30 disabled:hover:bg-transparent">
                <ArrowDown className="h-4 w-4" />
              </button>
            </div>
          </li>
        ))}
      </ol>
      {!value && (
        <button type="button" onClick={() => onChange(order)} className="text-sm font-medium text-accent-ink hover:underline">
          This order is my answer
        </button>
      )}
    </div>
  );
}

export default function QuestionRenderer({ question, value, onChange }) {
  const { qtype, prompt, options } = question;

  const visual = hasVisual(question);
  let input;
  if (visual) input = <VisualQuestion question={question} value={value} onChange={onChange} />;
  else switch (qtype) {
    case 'mcq':
      input = <SingleChoice options={options ?? []} value={value} onChange={onChange} />;
      break;
    case 'multi':
      input = <MultiChoice options={options ?? []} value={value} onChange={onChange} />;
      break;
    case 'ordering':
      input = <Ordering options={options ?? []} value={value} onChange={onChange} />;
      break;
    case 'fill_blank':
      input = (
        <input type="text" aria-label="Your answer" className={fieldClass} placeholder="Type your answer" autoComplete="off" spellCheck={false} maxLength={MAX_TEXT_CHARS}
          value={value ?? ''} onChange={(e) => onChange(e.target.value === '' ? undefined : e.target.value)} />
      );
      break;
    case 'numeric':
      // Keep the raw text while typing ("0.", "-") and only report a finite number.
      input = (
        <input type="number" aria-label="Your numeric answer" inputMode="decimal" step="any" className={`${fieldClass} max-w-xs`} placeholder="Enter a number"
          defaultValue={value ?? ''}
          onChange={(e) => {
            const n = e.target.value.trim() === '' ? NaN : Number(e.target.value);
            onChange(Number.isFinite(n) ? n : undefined);
          }} />
      );
      break;
    case 'code_output':
      input = (
        <textarea rows={4} aria-label="Predicted output" className={`${fieldClass} font-mono text-sm`} placeholder="What does it print / return?" spellCheck={false} maxLength={MAX_TEXT_CHARS}
          value={value ?? ''} onChange={(e) => onChange(e.target.value === '' ? undefined : e.target.value)} />
      );
      break;
    case 'task':
      input = <TaskRunner question={question} value={value} onChange={onChange} />;
      break;
    default:
      input = <p className="text-sm text-text-muted">This question type isn't supported yet.</p>;
  }

  return (
    <div>
      <p className="text-xs font-semibold uppercase tracking-wide text-accent-ink mb-2">{qtype === 'task' ? TASK_LABELS[question.presentation?.task] : visual ? VISUAL_LABELS[question.presentation.kind] : QTYPE_LABELS[qtype] ?? qtype}</p>
      <h2 className={`text-lg sm:text-xl font-semibold text-text-main leading-relaxed mb-6 ${qtype === 'code_output' ? 'whitespace-pre-wrap' : ''}`}>
        {visual ? displayPrompt(prompt) : prompt}
      </h2>
      {input}
    </div>
  );
}

