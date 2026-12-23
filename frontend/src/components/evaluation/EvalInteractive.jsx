import { useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Check, GripVertical, Minus, Plus } from 'lucide-react';
import { ValueSlider } from '../scene/scenes/sceneUi';
import VisualQuestion from '../scene/visual/VisualQuestion';
import TaskRunner, { TASK_LABELS } from '../tasks/TaskRunner';
import { VISUAL_LABELS, hasVisual, displayPrompt } from '../scene/visual/visualKinds';
import { MAX_TEXT_CHARS } from '../tasks/logic/limits.js';

/**
 * Phase 13 B1: the evaluation's questions drawn as scene interactions. The graded qtype underneath is
 * unchanged and so is the response shape grading.js expects:
 *   mcq        click-one   tap one card               -> "B"
 *   multi      tap-select  tap every card that fits   -> ["A","C"]
 *   ordering   drag-order  drag cards into order      -> ["B","A","C","D"]
 *   numeric    count       step or slide a counter    -> 2
 *   fill_blank fill-gap    type into the sentence     -> "many"
 * Phase 13 B: a question with a presentation (the evaluation pool's own scene questions) is drawn on the
 * same scene canvases as the lessons' visual tests (VisualQuestion), answering in the same shapes.
 * Selection uses the topic's colour only. Nothing here can show right or wrong: the browser never
 * gets the answer key.
 */

const EVAL_KINDS = {
  mcq: { kind: 'click_one', label: 'Tap one' },
  multi: { kind: 'tap_select', label: 'Tap every one that fits' },
  ordering: { kind: 'drag_order', label: 'Drag into order' },
  numeric: { kind: 'count', label: 'Count it' },
  fill_blank: { kind: 'fill_gap', label: 'Fill the gap' },
  code_output: { kind: 'type_output', label: 'Type the output' },
};

const BLANK = /_{2,}/;
// "Visual: map this design..." is shown without its prefix, so start the sentence with a capital.
const capitalise = (t) => (t ? t.charAt(0).toUpperCase() + t.slice(1) : t);

function Cards({ options, isOn, onTap, role }) {
  return (
    <div className={`grid gap-3 ${options.length > 2 ? 'sm:grid-cols-2' : ''}`} role={role === 'radio' ? 'radiogroup' : 'group'}>
      {options.map((o) => {
        const on = isOn(o.key);
        return (
          <button key={o.key} type="button" role={role} aria-checked={on} aria-pressed={on} data-eval-option={o.key}
            aria-label={o.text} onClick={() => onTap(o.key)}
            className="scene-tool tone-topic !justify-start w-full min-h-[3.5rem] px-4 py-3 text-left text-base leading-snug">
            <span className={`grid h-7 w-7 shrink-0 place-items-center rounded-full border-2 text-sm font-extrabold ${on ? 'border-white/80 bg-white/20' : 'border-current'}`} aria-hidden>
              {on && role === 'checkbox' ? <Check className="h-4 w-4" /> : o.key}
            </span>
            <span className="font-bold">{o.text}</span>
          </button>
        );
      })}
    </div>
  );
}

function ClickOne({ options, value, onChange }) {
  return <Cards options={options} role="radio" isOn={(k) => value === k} onTap={onChange} />;
}

function TapSelect({ options, value = [], onChange }) {
  const toggle = (key) => {
    const next = value.includes(key) ? value.filter((k) => k !== key) : [...value, key];
    const keep = options.map((o) => o.key).filter((k) => next.includes(k));
    onChange(keep.length ? keep : undefined);
  };
  return <Cards options={options} role="checkbox" isOn={(k) => value.includes(k)} onTap={toggle} />;
}

/** Pointer-event drag (mouse, touch, pen) plus arrow buttons, as in the topic tests. */
function DragOrder({ options, value, onChange }) {
  const byKey = new Map(options.map((o) => [o.key, o]));
  const order = value ?? options.map((o) => o.key);
  const [dragKey, setDragKey] = useState(null);
  const list = useRef(null);
  const move = (from, to) => {
    if (to < 0 || to >= order.length) return;
    const next = [...order];
    const [item] = next.splice(from, 1);
    next.splice(to, 0, item);
    onChange(next);
  };
  const down = (e, key) => {
    if (e.button !== 0 || e.target.closest('button')) return;
    setDragKey(key);
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };
  const over = (e) => {
    if (!dragKey || !list.current) return;
    const items = [...list.current.querySelectorAll('[data-order-key]')];
    const to = items.findIndex((el) => { const r = el.getBoundingClientRect(); return e.clientY >= r.top && e.clientY <= r.bottom; });
    const from = order.indexOf(dragKey);
    if (to >= 0 && to !== from) move(from, to);
  };
  const end = () => setDragKey(null);
  return (
    <div className="space-y-3">
      <ol ref={list} className="space-y-2.5" onPointerMove={over} onPointerUp={end} onPointerCancel={end}>
        {order.map((key, i) => (
          <li key={key} data-order-key={key} onPointerDown={(e) => down(e, key)} aria-pressed={dragKey === key}
            className={`scene-tool tone-topic touch-none select-none !justify-start w-full gap-3 px-3 py-2.5 cursor-grab active:cursor-grabbing ${dragKey === key ? 'shadow-scene-lift' : ''}`}>
            <GripVertical className="h-5 w-5 shrink-0 opacity-70" aria-hidden />
            <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full border-2 border-current text-sm font-extrabold">{i + 1}</span>
            <span className="flex-1 font-bold">{byKey.get(key)?.text ?? key}</span>
            <span className="flex gap-1">
              <button type="button" onClick={() => move(i, i - 1)} disabled={i === 0} aria-label={`Move "${byKey.get(key)?.text}" up`}
                className="grid h-9 w-9 place-items-center rounded-full hover:bg-black/5 disabled:opacity-30"><ArrowUp className="h-4 w-4" /></button>
              <button type="button" onClick={() => move(i, i + 1)} disabled={i === order.length - 1} aria-label={`Move "${byKey.get(key)?.text}" down`}
                className="grid h-9 w-9 place-items-center rounded-full hover:bg-black/5 disabled:opacity-30"><ArrowDown className="h-4 w-4" /></button>
            </span>
          </li>
        ))}
      </ol>
      {!value && (
        <button type="button" onClick={() => onChange(order)} data-testid="keep-order" className="scene-tool tone-topic px-4 py-2 text-sm">
          This order is my answer
        </button>
      )}
    </div>
  );
}

const COUNT_MAX = 9999;
const SLIDER_MAX = 10;

function Count({ value, onChange }) {
  const n = typeof value === 'number' ? value : null;
  const set = (v) => onChange(Math.max(0, Math.min(COUNT_MAX, v)));
  return (
    <div className="space-y-5">
      {/* Phase 15: the field gives way on narrow phones so the stepper never spills out of the card */}
      <div className="flex items-center justify-center gap-2 sm:gap-4">
        <button type="button" aria-label="One fewer" onClick={() => set((n ?? 1) - 1)} className="scene-tool tone-topic h-12 w-12 sm:h-14 sm:w-14 shrink-0 !p-0 !rounded-full"><Minus className="h-6 w-6" /></button>
        <input type="number" inputMode="decimal" step="any" min={0} max={COUNT_MAX} aria-label="Your number" data-testid="count-input"
          value={n ?? ''} placeholder="?"
          onChange={(e) => {
            const v = e.target.value.trim() === '' ? NaN : Number(e.target.value);
            onChange(Number.isFinite(v) ? Math.max(0, Math.min(COUNT_MAX, v)) : undefined);
          }}
          className="no-spin min-w-0 flex-1 max-w-28 rounded-2xl border-2 border-scene-line bg-scene-panel px-2 py-2 text-center text-3xl sm:text-4xl font-extrabold text-scene-ink focus:border-[var(--topic-a)] focus:outline-none" />
        <button type="button" aria-label="One more" onClick={() => set((n ?? -1) + 1)} className="scene-tool tone-topic h-12 w-12 sm:h-14 sm:w-14 shrink-0 !p-0 !rounded-full"><Plus className="h-6 w-6" /></button>
      </div>
      <ValueSlider min={0} max={SLIDER_MAX} step={1} value={n == null ? null : Math.min(SLIDER_MAX, n)} onChange={set}
        ticks={[0, 2, 4, 6, 8, 10]} label="Slide to count" offLabel="not set" thumbId="eval-count-thumb" />
    </div>
  );
}

/** The sentence with its gap drawn inline; the text box below fills it as the learner types. */
function GapSentence({ prompt, value }) {
  const [a, b = ''] = prompt.split(BLANK);
  return (
    <>
      {a}
      <span data-testid="gap" className={`mx-1 inline-block min-w-[5.5rem] rounded-lg border-b-4 px-2 text-center align-baseline ${value ? 'border-[var(--topic-a)] bg-[color-mix(in_srgb,var(--topic-a)_12%,#fff)]' : 'border-dashed border-scene-ink-soft/60'}`}>
        {value || ' '}
      </span>
      {b}
    </>
  );
}

function FillGap({ value, onChange }) {
  return (
    <input type="text" aria-label="Your answer" autoComplete="off" spellCheck={false} maxLength={MAX_TEXT_CHARS} data-testid="gap-input"
      placeholder="Type the missing word" value={value ?? ''} onChange={(e) => onChange(e.target.value === '' ? undefined : e.target.value)}
      className="w-full max-w-md rounded-2xl border-2 border-scene-line bg-scene-panel px-4 py-3 text-lg font-bold text-scene-ink placeholder:font-normal placeholder:text-scene-ink-soft focus:border-[var(--topic-a)] focus:outline-none" />
  );
}

function TypeOutput({ value, onChange }) {
  return (
    <textarea rows={4} aria-label="Predicted output" spellCheck={false} maxLength={MAX_TEXT_CHARS} value={value ?? ''} onChange={(e) => onChange(e.target.value === '' ? undefined : e.target.value)}
      className="w-full rounded-2xl border-2 border-scene-line bg-scene-panel px-4 py-3 font-mono text-sm text-scene-ink focus:border-[var(--topic-a)] focus:outline-none" />
  );
}

function hasGap(question) {
  return question.qtype === 'fill_blank' && BLANK.test(question.prompt ?? '');
}

/** One evaluation question: its kind chip, the prompt and the interaction. */
export default function EvalQuestion({ question, value, onChange }) {
  const { qtype, prompt, options = [] } = question;
  const scene = hasVisual(question);
  const isTask = qtype === 'task';
  const k = isTask ? { kind: `task_${question.presentation?.task}`, label: TASK_LABELS[question.presentation?.task] ?? '' } : scene
    ? { kind: `scene_${question.presentation.kind}`, label: VISUAL_LABELS[question.presentation.kind] }
    : EVAL_KINDS[qtype] ?? { kind: qtype, label: '' };
  let input;
  if (isTask) input = <TaskRunner question={question} value={value} onChange={onChange} />;
  else if (scene) input = <VisualQuestion question={question} value={value} onChange={onChange} />;
  else switch (qtype) {
    case 'mcq': input = <ClickOne options={options} value={value} onChange={onChange} />; break;
    case 'multi': input = <TapSelect options={options} value={value} onChange={onChange} />; break;
    case 'ordering': input = <DragOrder options={options} value={value} onChange={onChange} />; break;
    case 'numeric': input = <Count value={value} onChange={onChange} />; break;
    case 'fill_blank': input = <FillGap value={value} onChange={onChange} />; break;
    case 'code_output': input = <TypeOutput value={value} onChange={onChange} />; break;
    default: input = <p className="text-sm text-scene-ink-soft">This question type isn't supported yet.</p>;
  }
  return (
    <div data-eval-kind={k.kind} data-testid="eval-question">
      <span className="inline-flex rounded-full bg-[color-mix(in_srgb,var(--topic-a)_14%,#fff)] px-3 py-1 text-xs font-extrabold uppercase tracking-wide text-[var(--topic-ink,var(--topic-da))]">{k.label}</span>
      <h2 className={`mt-3 mb-6 text-xl sm:text-2xl font-extrabold leading-relaxed text-scene-ink ${qtype === 'code_output' ? 'whitespace-pre-wrap' : ''}`}>
        {isTask ? prompt : scene ? capitalise(displayPrompt(prompt)) : hasGap(question) ? <GapSentence prompt={prompt} value={value} /> : prompt}
      </h2>
      {input}
    </div>
  );
}
