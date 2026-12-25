import { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { fixedBottomHeight, keepAboveFixedBottom } from '../../steve/fixedBottom';
import {
  ArrowRight, BookOpen, Check, Database, Flame, FlaskConical, GraduationCap, HelpCircle, Landmark, Mail, Map as MapIcon, Pause, Play,
  RotateCcw, ShieldCheck, ShoppingCart, SkipForward, Snowflake, Sparkles, Stethoscope, Sun, Timer, UserRound, Users, Wrench, X,
} from 'lucide-react';

// Phase 11 step players. Each runs inside the scene area, drives the scene through `apply` (no
// judging) and Steve through `say`, and calls onDone when the student moves on.
//   WorkedPlayer  Steve solves an example on the scene, beat by beat (worked_example)
//   StoryPanels   2-3 narrated panels over the scene that open a story chapter (story)
//   RecapSummary  ~2-minute narrated summary of the concept labels, on the scene (recap_drill)
//   DrillCard     8-10 quick questions on the scene, instant feedback, a streak, misses loop back
//   StoryFrame / MiniLessonBanner: small strips for story missions and misconception detours.

const sleep = (ms) => new Promise((r) => { setTimeout(r, ms); });

const PANEL_ICON = {
  stethoscope: Stethoscope, flask: FlaskConical, question: HelpCircle, snow: Snowflake, sun: Sun, doctor: UserRound, mail: Mail,
  shield: ShieldCheck, bank: Landmark, map: MapIcon, database: Database, cart: ShoppingCart, users: Users, book: BookOpen,
};

function Primary({ onClick, children, testid, className = '' }) {
  return (
    <button type="button" onClick={onClick} data-testid={testid}
      className={`scene-primary inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-full bg-scene-accent text-scene-on-accent font-semibold hover:bg-scene-accent/90 ${className}`}>
      {children}
    </button>
  );
}
function Ghost({ onClick, children, testid, label }) {
  return (
    <button type="button" onClick={onClick} data-testid={testid} aria-label={label}
      className="scene-tool tone-topic inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-full border-2 border-scene-line text-sm font-semibold text-scene-ink">
      {children}
    </button>
  );
}

// ---------------- worked example ----------------
export function WorkedPlayer({ step, apply, say, setHighlight, onDone, onBeat }) {
  const [beat, setBeat] = useState(-1);
  const [playing, setPlaying] = useState(true);
  const [done, setDone] = useState(false);
  const token = useRef(0);
  const at = useRef(-1);
  const shown = useRef(-1); // the last beat whose action the scene has had
  const starting = useRef(null);
  const stop = () => { clearTimeout(starting.current); token.current += 1; };

  const showBeat = useCallback((i) => {
    if (i < 0 || shown.current >= i) return;
    shown.current = i;
    if (step.script[i].action) apply(step.script[i].action);
  }, [step, apply]);
  const end = useCallback(() => {
    setHighlight([]);
    setDone(true);
    setPlaying(false);
  }, [setHighlight]);

  const run = useCallback(async (from, { intro = true } = {}) => {
    const t = ++token.current;
    // personalise-fixes 1: the guided variant opens with why Steve only starts the example.
    if (from === 0 && step.intro && intro) {
      await say(step.intro, { pose: 'talk' });
      if (t !== token.current) return;
    }
    for (let i = from; i < step.script.length; i += 1) {
      if (t !== token.current) return;
      const b = step.script[i];
      at.current = i;
      setBeat(i);
      onBeat?.(i);
      setHighlight(b.target ? [b.target] : []);
      await sleep(450);
      if (t !== token.current) return;
      showBeat(i);
      await say(b.line, { pose: b.target ? 'point' : 'talk' });
      if (t !== token.current) return;
      await sleep(350);
    }
    if (t === token.current) end();
  }, [step, say, setHighlight, onBeat, showBeat, end]);

  const restart = useCallback(() => {
    stop();
    if (step.setup) apply(step.setup);
    setDone(false);
    setPlaying(true);
    at.current = -1;
    shown.current = -1;
    setBeat(-1);
    starting.current = setTimeout(() => run(0), 300);
  }, [apply, run, step.setup]);

  useEffect(() => {
    restart();
    return stop;
    // Start once per step.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step.id]);

  // Steve's dock is fixed to the bottom on phones: the example card scrolls clear of it as Steve
  // talks (the whole card when it fits on the screen, else the line he is saying).
  const cardRef = useRef(null);
  useEffect(() => {
    const card = cardRef.current;
    if (beat < 0 || !card) return;
    const fits = card.getBoundingClientRect().height <= window.innerHeight - fixedBottomHeight() - 80;
    keepAboveFixedBottom(fits ? card : card.querySelector(`[data-testid="worked-beat-${beat}"]`));
  }, [beat, done]);

  // Guided: the beats Steve skipped still happen to the scene, so the next mission starts where the full demo ends.
  const finish = () => {
    if (step.rest?.length) apply(step.rest);
    onDone();
  };
  const pause = () => { stop(); setPlaying(false); };
  const resume = () => { showBeat(at.current); setPlaying(true); run(Math.max(0, at.current + 1)); };
  const next = () => {
    stop();
    const i = at.current + 1;
    // Skipping ahead still applies the beats' actions, so the scene stays in step with the script.
    showBeat(at.current);
    if (i >= step.script.length) { end(); return; } // on the last beat: "Your turn", never a dead end
    setPlaying(true);
    run(i, { intro: false }); // "Next step" during the intro goes to the first step, not to the intro again
  };

  return (
    <div ref={cardRef} className="scene-card edge-formula mb-3 px-4 py-3" data-testid="worked-player" data-beat={beat} data-done={done ? 'true' : 'false'} data-guided={step.guided ? 'true' : 'false'} data-beats={step.script.length}>
      <div className="flex flex-wrap items-center gap-2">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-scene-accent/15 px-2.5 py-0.5 text-xs font-bold uppercase tracking-wide text-scene-accent-ink">
          <GraduationCap className="h-3.5 w-3.5" /> {step.guided ? 'Guided example' : 'Worked example'}
        </span>
        <p className="font-bold text-scene-ink">{step.title}</p>
      </div>
      <ol className="mt-2 space-y-1" aria-label="Steps">
        {step.script.map((b, i) => (
          <li key={i} data-testid={`worked-beat-${i}`} data-state={i < beat || done ? 'done' : i === beat ? 'now' : 'todo'}
            className={`flex gap-2 rounded-lg px-2 py-1 text-sm transition-colors ${i === beat && !done ? 'bg-scene-accent/10 text-scene-ink font-semibold' : i < beat || done ? 'text-scene-ink' : 'text-scene-ink-soft'}`}>
            <span className={`mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-black ${i < beat || done ? 'bg-scene-done text-scene-on-bright' : i === beat ? 'bg-scene-accent text-scene-on-accent' : 'bg-scene-line text-scene-ink-soft'}`}>
              {i < beat || done ? <Check className="h-3 w-3" /> : i + 1}
            </span>
            <span>{i <= beat || done ? b.line : '…'}</span>
          </li>
        ))}
        {step.guided && step.faded > 0 && (
          <li data-testid="worked-faded" className="flex gap-2 rounded-lg border border-dashed border-scene-line px-2 py-1 text-sm text-scene-ink-soft">
            <span className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-scene-line text-[11px] font-black text-scene-ink-soft">{step.script.length + 1}</span>
            <span>Steve stops here. You do the next one yourself.</span>
          </li>
        )}
      </ol>
      {step.guided && step.intro && <p className="mt-2 text-sm text-scene-ink" data-testid="worked-guided-intro">{step.intro}</p>}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {done ? (
          <Primary onClick={finish} testid="worked-your-turn">Your turn <ArrowRight className="h-4 w-4" /></Primary>
        ) : playing ? (
          <Ghost onClick={pause} testid="worked-pause"><Pause className="h-4 w-4" /> Pause</Ghost>
        ) : (
          <Ghost onClick={resume} testid="worked-play"><Play className="h-4 w-4" /> Play</Ghost>
        )}
        {!done && <Ghost onClick={next} testid="worked-next"><SkipForward className="h-4 w-4" /> Next step</Ghost>}
        <Ghost onClick={restart} testid="worked-replay"><RotateCcw className="h-4 w-4" /> Replay</Ghost>
      </div>
    </div>
  );
}

// ---------------- story panels ----------------
export function StoryPanels({ step, apply, say, onDone }) {
  const [i, setI] = useState(0);
  const panel = step.panels[i];
  const Icon = PANEL_ICON[panel.icon] ?? BookOpen;
  useEffect(() => {
    if (panel.setup) apply(panel.setup);
    say(`${panel.title}. ${panel.text}`, { pose: 'talk' });
  }, [i, panel, apply, say]);
  const last = i + 1 >= step.panels.length;
  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} data-testid="story-panels" data-panel={i}
      className="absolute inset-0 z-20 flex items-start justify-center rounded-scene bg-scene-canvas/80 p-3 pt-6 backdrop-blur-[2px] sm:p-8">
      <AnimatePresence mode="wait" initial={false}>
        <motion.div key={i} initial={{ opacity: 0, y: 14, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -10 }}
          className="scene-card edge-result w-full max-w-xl p-5 sm:p-7">
          <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-scene-accent-ink">
            <BookOpen className="h-4 w-4" /> {step.title} · {i + 1} of {step.panels.length}
          </p>
          <div className="mt-4 flex items-start gap-4">
            <span className="story-art inline-flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl text-white shadow-scene sm:h-20 sm:w-20" aria-hidden>
              <Icon className="h-9 w-9 sm:h-11 sm:w-11" />
            </span>
            <div>
              <h3 className="text-xl font-extrabold text-scene-ink sm:text-2xl">{panel.title}</h3>
              <p className="mt-1.5 text-[15px] leading-relaxed text-scene-ink sm:text-base" data-testid="panel-text">{panel.text}</p>
            </div>
          </div>
          <div className="mt-5 flex flex-wrap items-center gap-2">
            <div className="mr-auto flex gap-1.5" aria-hidden>
              {step.panels.map((_, k) => <span key={k} className={`h-2.5 rounded-full ${k === i ? 'w-6 bg-scene-accent' : 'w-2.5 bg-scene-line'}`} />)}
            </div>
            {i > 0 && <Ghost onClick={() => setI(i - 1)} testid="panel-back">Back</Ghost>}
            {last
              ? <Primary onClick={onDone} testid="panel-start">Start the story <ArrowRight className="h-4 w-4" /></Primary>
              : <Primary onClick={() => setI(i + 1)} testid="panel-next">Next <ArrowRight className="h-4 w-4" /></Primary>}
          </div>
        </motion.div>
      </AnimatePresence>
    </motion.div>
  );
}

// ---------------- recap summary ----------------
export function RecapSummary({ step, apply, say, onDone, span = null }) {
  const [i, setI] = useState(0);
  const [elapsed, setElapsed] = useState(span?.before ?? 0);
  // span: this step's place in a recap that runs over several scenes (one timer for all of it).
  const before = span?.before ?? 0;
  const total = span?.total ?? step.slides.reduce((n, s) => n + s.ms, 0);
  const lastPart = !span || span.part === span.parts - 1;
  const startOf = (k) => before + step.slides.slice(0, k).reduce((n, s) => n + s.ms, 0);
  const token = useRef(0);
  const finished = i >= step.slides.length;

  useEffect(() => {
    if (finished) return undefined;
    const t = ++token.current;
    const slide = step.slides[i];
    if (slide.setup) apply(slide.setup);
    const t0 = Date.now();
    const tick = setInterval(() => setElapsed(Math.min(total, startOf(i) + (Date.now() - t0))), 250);
    (async () => {
      await say(slide.line, { pose: 'talk' });
      const left = slide.ms - (Date.now() - t0);
      if (left > 0) await sleep(left);
      if (t === token.current) setI((x) => (x === i ? x + 1 : x));
    })();
    return () => {
      token.current += 1;
      clearInterval(tick);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [i]);

  const slide = step.slides[Math.min(i, step.slides.length - 1)];
  const shown = finished ? before + step.slides.reduce((n, s) => n + s.ms, 0) : elapsed;
  // A recap over several scenes flows on by itself; only the last part waits for "Start the drill".
  useEffect(() => {
    if (!finished || lastPart) return undefined;
    const t = setTimeout(onDone, 900);
    return () => clearTimeout(t);
  }, [finished, lastPart, onDone]);
  const mmss = (ms) => `${Math.floor(ms / 60000)}:${String(Math.floor((ms % 60000) / 1000)).padStart(2, '0')}`;
  return (
    <div className="scene-card edge-formula mb-3 px-4 py-3" data-testid="recap-summary" data-slide={i}>
      <div className="flex flex-wrap items-center gap-2">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-scene-accent/15 px-2.5 py-0.5 text-xs font-bold uppercase tracking-wide text-scene-accent-ink">
          <Timer className="h-3.5 w-3.5" /> {step.title}
        </span>
        <span className="font-mono text-xs font-semibold text-scene-ink-soft">{mmss(shown)} / {mmss(total)}</span>
      </div>
      <AnimatePresence mode="wait" initial={false}>
        <motion.p key={finished ? 'end' : i} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }}
          className="mt-2 flex items-center gap-2 text-xl font-extrabold text-scene-ink sm:text-2xl" data-testid="recap-label">
          <Sparkles className="h-5 w-5 shrink-0 text-scene-accent-ink" /> {finished ? (lastPart ? 'Recap done: drill time!' : 'Next: the next part of the recap') : slide.label}
        </motion.p>
      </AnimatePresence>
      <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-scene-line" aria-hidden>
        <div className="slider-fill h-full rounded-full bg-scene-accent transition-[width] duration-200" style={{ width: `${(shown / total) * 100}%` }} />
      </div>
      <div className="mt-1.5 flex flex-wrap gap-1" aria-label="Concepts in the recap">
        {step.slides.map((s, k) => (
          <span key={k} className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${k < i || finished ? 'bg-scene-accent text-scene-on-accent' : k === i ? 'border border-scene-accent bg-scene-accent/10 text-scene-accent-ink' : 'bg-scene-line/60 text-scene-ink-soft'}`}>{s.label}</span>
        ))}
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {finished
          ? <Primary onClick={onDone} testid="summary-done">{lastPart ? 'Start the drill' : 'Next part'} <ArrowRight className="h-4 w-4" /></Primary>
          : <Ghost onClick={() => setI(i + 1)} testid="summary-next"><SkipForward className="h-4 w-4" /> Next</Ghost>}
        {!finished && <Ghost onClick={() => setI(step.slides.length)} testid="summary-skip">Skip to the drill</Ghost>}
      </div>
    </div>
  );
}

// ---------------- drill ----------------
/** Finish an answered turn: a right answer leaves the queue, a miss loops back to the end. */
function settleTurn(s) {
  const queue = s.pending === 'right' ? s.queue.slice(1) : [...s.queue.slice(1), s.queue[0]];
  return { ...s, queue, pending: null, turn: (s.turn ?? 0) + 1 };
}
/** saved / onSave: { queue, streak, best, right, misses } kept by the engine, so a detour can come back to it. */
export function DrillCard({ step, apply, say, onDone, onMiss, onAnswer, saved, onSave, span = null, carry = null }) {
  // The score and streak change the moment a chip is tapped; the queue moves on once Steve has
  // explained (a right answer leaves, a miss goes to the back). `pending` holds that second half,
  // so a mini-lesson that cuts in mid-line can't count an answer twice.
  const [st, setSt] = useState(() => {
    const s0 = saved ?? { queue: step.questions.map((q) => q.id), streak: carry?.streak ?? 0, best: carry?.best ?? 0, right: 0, misses: 0, turn: 0, pending: null };
    return s0.pending ? settleTurn(s0) : { turn: 0, ...s0 };
  });
  const [picked, setPicked] = useState(null);
  const save = useRef(onSave);
  useEffect(() => { save.current = onSave; });
  useEffect(() => { save.current?.(st); }, [st]);
  const q = step.questions.find((x) => x.id === st.queue[0]);
  const done = !q;

  useEffect(() => {
    if (!q) return;
    if (q.setup) apply(q.setup);
    setPicked(null);
    say(q.prompt, { pose: 'think' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q?.id, st.turn]);

  const pick = async (chip) => {
    if (picked || !q) return;
    const right = chip.id === q.answer;
    setPicked({ id: chip.id, right });
    onAnswer?.(right);
    setSt((s) => (right
      ? { ...s, streak: s.streak + 1, best: Math.max(s.best, s.streak + 1), right: s.right + 1, pending: 'right' }
      : { ...s, streak: 0, misses: s.misses + 1, pending: 'wrong' }));
    if (!right && chip.mc) onMiss?.(chip.mc);
    await say(right ? `Right! ${q.explain}` : `Not quite. ${q.explain} This one comes back later.`,
      right ? { tone: 'success', pose: 'celebrate' } : { tone: 'nudge', pose: 'encourage' });
    setSt((s) => (s.pending ? settleTurn(s) : s));
  };

  // A drill can run over several scenes (one step each): the counter covers all of it.
  const total = span?.total ?? step.questions.length;
  const rightSoFar = (carry?.right ?? 0) + st.right;
  const lastPart = !span || span.part === span.parts - 1;
  return (
    <div className="scene-card edge-result mb-3 px-4 py-3" data-testid="drill-card" data-question={q?.id ?? 'done'}>
      <div className="flex flex-wrap items-center gap-2">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-scene-accent/15 px-2.5 py-0.5 text-xs font-bold uppercase tracking-wide text-scene-accent-ink">
          <Wrench className="h-3.5 w-3.5" /> {step.title}
        </span>
        <span className="text-xs font-semibold text-scene-ink-soft" data-testid="drill-progress">{rightSoFar} of {total} right</span>
        <span className={`ml-auto inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-sm font-black ${st.streak > 0 ? 'bg-scene-frontier text-scene-on-bright' : 'bg-scene-line text-scene-ink-soft'}`} data-testid="drill-streak" title="Streak">
          <Flame className="h-4 w-4" /> {st.streak}
        </span>
      </div>
      <div className="mt-2 h-2 overflow-hidden rounded-full bg-scene-line" aria-hidden>
        <div className="slider-fill h-full rounded-full bg-scene-done transition-[width] duration-300" style={{ width: `${(rightSoFar / total) * 100}%` }} />
      </div>
      {done ? (
        <div className="mt-3" data-testid="drill-done">
          <p className="text-lg font-extrabold text-scene-ink">{lastPart ? `Drill complete: ${total} of ${total}, best streak ${st.best}.` : `${rightSoFar} of ${total} done. On to the next scene!`}</p>
          <p className="text-sm text-scene-ink-soft">{st.misses ? `${st.misses} miss${st.misses === 1 ? '' : 'es'} looped back and you got them all.` : 'No misses at all!'}</p>
          <Primary onClick={onDone} testid="drill-finish" className="mt-3">{lastPart ? 'Finish' : 'Next part'} <ArrowRight className="h-4 w-4" /></Primary>
        </div>
      ) : (
        <>
          <p className="mt-3 text-lg font-bold text-scene-ink" data-testid="drill-prompt">{q.prompt}</p>
          <div className="mt-2 flex flex-wrap gap-2" role="group" aria-label="Answers">
            {q.chips.map((c) => {
              const state = picked?.id === c.id ? (picked.right ? 'right' : 'wrong') : picked && !picked.right && c.id === q.answer ? 'answer' : null;
              return (
                <button key={c.id} type="button" onClick={() => pick(c)} disabled={Boolean(picked)} data-testid={`drill-chip-${c.id}`} data-state={state ?? 'open'}
                  className={`inline-flex items-center gap-1.5 rounded-full border-2 px-4 py-2 text-sm font-bold transition-colors ${state === 'right' || state === 'answer'
                    ? 'border-scene-done bg-scene-done-fill text-scene-done-ink' : state === 'wrong' ? 'border-scene-wrong bg-scene-wrong-fill text-scene-wrong-ink'
                      : 'scene-tool tone-topic border-scene-line text-scene-ink'}`}>
                  {state === 'right' && <Check className="h-4 w-4" />}{state === 'wrong' && <X className="h-4 w-4" />}{c.label}
                </button>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}

// ---------------- strips ----------------
/** Story missions: who the story is about, their situation, and what we're doing for them now. */
export function StoryStrip({ story, frame, goal }) {
  const Icon = PANEL_ICON[story.icon] ?? BookOpen;
  return (
    <div className="mb-3 flex items-start gap-3 rounded-2xl border border-scene-special/30 bg-scene-special-fill px-3 py-2.5" data-testid="story-strip">
      <span className="story-art inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-white shadow-scene" aria-hidden>
        <Icon className="h-5 w-5" />
      </span>
      <div className="min-w-0 text-sm leading-snug">
        <p className="text-scene-special-ink"><b className="font-extrabold">{story.character}</b> · {story.situation}</p>
        <p className="mt-0.5 font-semibold text-scene-ink">{frame ? `${frame} ` : ''}<span className="text-scene-special-ink">Now:</span> {goal}</p>
      </div>
    </div>
  );
}

export function StoryFrame({ text }) {
  if (!text) return null;
  return (
    <p className="mb-3 flex items-center gap-2 rounded-2xl border border-scene-special/30 bg-scene-special-fill px-3 py-2 text-sm font-semibold text-scene-special-ink" data-testid="story-frame">
      <BookOpen className="h-4 w-4 shrink-0" /> {text}
    </p>
  );
}

export function MiniLessonBanner({ mc, index, count }) {
  return (
    <div className="mb-3 rounded-2xl border-2 border-scene-frontier bg-scene-frontier-fill px-4 py-3" data-testid="mini-lesson" data-misconception={mc.id}>
      <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-scene-frontier-ink">
        <Wrench className="h-4 w-4" /> Quick fix {index + 1} of {count}: {mc.label}
      </p>
      <p className="mt-1 text-sm text-scene-ink">{mc.explain}</p>
    </div>
  );
}
