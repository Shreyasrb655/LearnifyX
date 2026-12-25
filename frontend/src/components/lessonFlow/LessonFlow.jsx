import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { AlertTriangle, ArrowLeft, ArrowRight, BookOpen, ChevronLeft, Lightbulb, ListChecks, MessageCircle, PartyPopper } from 'lucide-react';
import Markdown from '../common/Markdown';
import { MasteryBadge } from '../assessment/MasteryBadge';
import SteveChatPanel from '../steve/SteveChatPanel';
import { useSteve } from '../steve/steveContext';
import { steveEvents } from '../steve/steveBus';
import { pointsAtStep, stepLine } from './stepLines';
import { LESSON_FLOW_LAYOUT } from '../steve/lessonFlowLayout';
import ProgressBar from './ProgressBar';
import { lessonWidgetsById } from '../lessonWidgets/LessonWidget';
import { CheckpointStep, ConceptStep, UnavailableStep, WidgetStep } from './steps';
import PredictStep from './PredictStep';
import TokenAssemblyStep from './TokenAssemblyStep';
import { parseSkeleton } from './gradeCheckpoint';
import { useAuth } from '../../hooks/useAuth';
import { loadProgress, saveProgress } from './flowProgress';

const END_LINE = "That's the lesson. The topic test is where your mastery is measured, whenever you're ready.";
const KNOWN_TYPES = ['concept', 'widget', 'checkpoint', 'predict', 'token_assembly'];
// Steps whose Continue stays locked until answered (or soft-gated after MAX_TRIES).
const GATED_TYPES = ['checkpoint', 'token_assembly'];

/** A step the flow can't render (unknown type, unknown widget, malformed checkpoint) never gates. */
function isRenderable(step) {
  if (!step || !KNOWN_TYPES.includes(step.type)) return false;
  if (step.type === 'widget') return Boolean(lessonWidgetsById[step.widget]);
  if (step.type === 'checkpoint') return Boolean(step.question?.qtype && step.question?.prompt);
  if (step.type === 'predict') return Boolean(step.question?.qtype && step.prompt);
  if (step.type === 'token_assembly') {
    const ok = Array.isArray(step.tokens) && Array.isArray(step.solution) && step.solution.length > 0 && typeof step.skeleton === 'string';
    return ok && parseSkeleton(step.skeleton).filter((p) => typeof p !== 'string').length === step.solution.length;
  }
  return true;
}

function EndScreen({ topic, lesson, test, steps, review, onJump }) {
  const toReview = steps.map((s, i) => ({ s, i })).filter(({ s }) => review.has(s.id));
  return (
    <section className="bg-card-bg border border-sage-accent/30 rounded-2xl p-6 sm:p-8" data-testid="flow-end">
      <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-accent-ink mb-3">
        <PartyPopper className="h-4 w-4" /> Lesson complete
      </p>
      <h2 className="text-xl sm:text-2xl font-semibold text-text-main mb-5">Nice work on {topic.name}</h2>

      {lesson.key_points?.length > 0 && (
        <>
          <h3 className="flex items-center gap-2 font-semibold text-text-main mb-3">
            <Lightbulb className="h-5 w-5 text-accent-ink" /> Key points
          </h3>
          <ul className="space-y-2 mb-6">
            {lesson.key_points.map((k, i) => (
              <li key={i} className="flex gap-3 text-text-main/90">
                <span className="mt-2 h-1.5 w-1.5 rounded-full bg-sage-accent shrink-0" />
                <Markdown>{k}</Markdown>
              </li>
            ))}
          </ul>
        </>
      )}

      {toReview.length > 0 && (
        <div className="mb-6 rounded-xl bg-amber-400/10 border border-amber-400/30 p-4">
          <p className="flex items-center gap-2 text-sm font-semibold text-amber-400 mb-2">
            <AlertTriangle className="h-4 w-4" /> Worth another look
          </p>
          <div className="flex flex-wrap gap-2">
            {toReview.map(({ i }) => (
              <button key={i} type="button" onClick={() => onJump(i)}
                className="px-3 py-1 rounded-full border border-amber-400/40 text-xs font-medium text-text-main hover:bg-amber-400/10">
                Step {i + 1}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="flex flex-col sm:flex-row gap-3">
        {(test.visual_question_count ?? 0) > 0 && (
          <Link to={`/assessments/topic/${topic.id}`} data-testid="flow-take-test"
            className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-full bg-sage-accent text-btn-primary-text font-semibold hover:bg-sage-accent/90">
            <ListChecks className="h-5 w-5" /> Take the topic test <ArrowRight className="h-4 w-4" />
          </Link>
        )}
        <Link to="?view=classic" data-testid="flow-classic"
          className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-full border border-card-border text-text-main font-medium hover:bg-app-bg">
          <BookOpen className="h-5 w-5" /> Review full lesson
        </Link>
      </div>
    </section>
  );
}

function SteveDrawer({ topic, onClose }) {
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-[60]" data-testid="steve-drawer">
      <button type="button" aria-label="Close Steve" onClick={onClose} className="absolute inset-0 bg-black/40" />
      <motion.div role="dialog" aria-label="Ask Steve" initial={{ x: '100%' }} animate={{ x: 0 }} transition={{ duration: 0.2 }}
        className="absolute right-0 top-0 h-full w-full sm:w-[26rem] p-2 sm:p-4">
        <SteveChatPanel key={topic.id} topicId={topic.id} topicName={topic.name} variant="floating" onClose={onClose} />
      </motion.div>
    </div>
  );
}

/**
 * The step-by-step lesson: one card at a time (concept, widget or checkpoint), a segmented progress
 * bar, Back / Continue, and an end screen leading to the topic test. Progress is kept per topic in
 * localStorage (see flowProgress.js). Mastery and XP don't move here; only the topic test does that.
 */
export default function LessonFlow({ topic, lesson, mastery, test }) {
  const steps = useMemo(() => lesson.steps ?? [], [lesson.steps]);
  const total = steps.length;
  const reduceMotion = useReducedMotion();
  const { user } = useAuth();
  const progressId = `u${user?.id ?? 'anon'}.${topic.id}`; // two students on one computer each have their own place
  const [progress, setProgress] = useState(() => loadProgress(progressId, total));
  const [index, setIndex] = useState(() => progress.furthest_index);
  const [direction, setDirection] = useState(1);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const barRef = useRef(null);
  const [barHeight, setBarHeight] = useState(88);

  useEffect(() => saveProgress(progressId, progress), [progressId, progress]);

  // Tell the floating Steve to use the lesson layout (right margin on wide screens, docked in the
  // bar on narrow ones). See steve/lessonFlowLayout.js.
  useEffect(() => {
    document.body.dataset.steveLayout = LESSON_FLOW_LAYOUT;
    return () => {
      if (document.body.dataset.steveLayout === LESSON_FLOW_LAYOUT) delete document.body.dataset.steveLayout;
    };
  }, []);


  // Content keeps clear of the fixed bar: bottom padding and scroll margins follow its real height.
  useLayoutEffect(() => {
    const el = barRef.current;
    if (!el) return undefined;
    const update = () => setBarHeight(Math.ceil(el.getBoundingClientRect().height));
    update();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const atEnd = index >= total;
  const step = atEnd ? null : steps[index];
  const renderable = isRenderable(step);
  const saved = step ? progress.checkpoints[step.id] : undefined;
  const gated = !atEnd && renderable && GATED_TYPES.includes(step.type) && !saved;
  const completed = useMemo(() => new Set(progress.completed_step_ids), [progress.completed_step_ids]);
  const review = useMemo(
    () => new Set(Object.entries(progress.checkpoints).filter(([, c]) => c.status === 'needs_review').map(([id]) => id)),
    [progress.checkpoints],
  );

  const goTo = useCallback((i) => {
    if (i < 0 || i > progress.furthest_index || i === index) return;
    setDirection(i > index ? 1 : -1);
    setIndex(i);
  }, [index, progress.furthest_index]);

  const next = useCallback(() => {
    if (atEnd || gated) return;
    const to = index + 1;
    setProgress((p) => ({
      ...p,
      furthest_index: Math.max(p.furthest_index, to),
      completed_step_ids: p.completed_step_ids.includes(step.id) ? p.completed_step_ids : [...p.completed_step_ids, step.id],
    }));
    setDirection(1);
    setIndex(to);
  }, [atEnd, gated, index, step]);

  const back = useCallback(() => {
    if (index <= 0) return;
    setDirection(-1);
    setIndex(index - 1);
  }, [index]);

  const resolveCheckpoint = useCallback((status, value) => {
    if (!step) return;
    setProgress((p) => ({ ...p, checkpoints: { ...p.checkpoints, [step.id]: { status, value } } }));
  }, [step]);

  const revealPrediction = useCallback(({ value, correct }) => {
    if (!step) return;
    setProgress((p) => ({ ...p, predictions: { ...p.predictions, [step.id]: { value, correct } } }));
  }, [step]);

  // Enter = Continue, except while typing in a textarea, on a focused control (Enter already
  // activates it), or with the Steve drawer open.
  useEffect(() => {
    const onKey = (e) => {
      if (e.key !== 'Enter' || e.shiftKey || e.ctrlKey || e.metaKey || e.altKey || e.isComposing || drawerOpen) return;
      const tag = e.target?.tagName;
      if (tag === 'TEXTAREA' || tag === 'BUTTON' || tag === 'A' || tag === 'SELECT' || e.target?.isContentEditable) return;
      e.preventDefault();
      next();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [next, drawerOpen]);

  // Each step starts with a clean Steve (the last step's bubble and queue dropped), then he says one
  // line about the new step once it has slid in, leaning toward it if it has something to work with.
  // Announced once per step: the ref keeps StrictMode's double effects and the exit callback from
  // repeating it.
  const clearBubble = useSteve()?.clearBubble;
  const stepKey = atEnd ? 'end' : `${step?.id ?? 'step'}-${index}`;
  const announced = useRef(null);
  const latest = useRef({});
  useLayoutEffect(() => {
    latest.current = { stepKey, step, index, atEnd };
  });
  const announce = useCallback(() => {
    const { stepKey: key, step: s, index: i, atEnd: end } = latest.current;
    if (announced.current === key) return;
    announced.current = key;
    if (end) steveEvents.onStep({ line: END_LINE });
    else steveEvents.onStep({ line: stepLine(s, { index: i }), point: pointsAtStep(s) });
  }, []);
  useEffect(() => {
    clearBubble?.();
    const t = setTimeout(announce, reduceMotion ? 0 : 240); // after the 200ms slide
    return () => clearTimeout(t);
  }, [stepKey, clearBubble, announce, reduceMotion]);
  const onExitComplete = useCallback(() => {
    if (announced.current === latest.current.stepKey) return;
    clearBubble?.();
    announce();
  }, [clearBubble, announce]);

  const closeDrawer = useCallback(() => setDrawerOpen(false), []);
  const slide = reduceMotion ? 0 : 40;

  let body;
  if (atEnd) body = <EndScreen topic={topic} lesson={lesson} test={test} steps={steps} review={review} onJump={goTo} />;
  else if (!renderable) body = <UnavailableStep />;
  else if (step.type === 'concept') body = <ConceptStep step={step} />;
  else if (step.type === 'widget') body = <WidgetStep step={step} topicId={topic.id} />;
  else if (step.type === 'predict') body = <PredictStep step={step} saved={progress.predictions[step.id]} onReveal={revealPrediction} />;
  else if (step.type === 'token_assembly') body = <TokenAssemblyStep step={step} saved={saved} onResolve={resolveCheckpoint} />;
  else body = <CheckpointStep step={step} topicId={topic.id} saved={saved} onResolve={resolveCheckpoint} />;

  return (
    <div className="max-w-[680px] mx-auto" data-testid="lesson-flow" data-steve-column
      style={{ '--flow-bar-h': `${barHeight}px`, paddingBottom: `${barHeight}px` }}>
      <header className="mb-6">
        <div className="flex items-center justify-between gap-3">
          <Link to={`/subjects/${topic.subject_id}`} className="inline-flex items-center gap-1 text-sm text-text-muted hover:text-text-main min-w-0">
            <ChevronLeft className="h-4 w-4 shrink-0" /> <span className="truncate">{topic.subject_name}</span>
          </Link>
          <button type="button" onClick={() => setDrawerOpen(true)} data-testid="ask-steve"
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full border border-sage-accent/40 text-sm font-medium text-accent-ink hover:bg-sage-accent/10 shrink-0">
            <MessageCircle className="h-4 w-4" /> Ask Steve
          </button>
        </div>
        <h1 className="mt-3 text-2xl sm:text-3xl font-bold text-text-main">{topic.name}</h1>
        <div className="mt-2"><MasteryBadge state={mastery.state} score={mastery.mastery_score} prefix="Best topic test" /></div>
        <ProgressBar steps={steps} index={index} furthest={progress.furthest_index} completed={completed} review={review} onSelect={goTo} />
      </header>

      <div className="relative overflow-x-clip">
        <AnimatePresence mode="wait" initial={false} custom={direction} onExitComplete={onExitComplete}>
          <motion.div key={atEnd ? 'end' : `${step.id ?? 'step'}-${index}`} custom={direction}
            variants={{
              enter: (d) => ({ x: d * slide, opacity: 0 }),
              center: { x: 0, opacity: 1 },
              exit: (d) => ({ x: -d * slide, opacity: 0 }),
            }}
            initial="enter" animate="center" exit="exit" transition={{ duration: 0.2, ease: 'easeOut' }}>
            {body}
          </motion.div>
        </AnimatePresence>
      </div>

      {/* Fixed, not sticky: the layout's <main> clips overflow, so sticky never engages. It spans the
          content area (right of the lg sidebar), sits above Steve's bubble (z-50), and the column's bottom
          padding matches its height so content can always scroll clear of it. */}
      <div ref={barRef} data-testid="flow-bar" data-steve-bar
        className="fixed bottom-0 right-0 left-0 lg:left-64 z-50 bg-app-bg/90 backdrop-blur border-t border-card-border pb-[env(safe-area-inset-bottom)]">
        <div className="max-w-[680px] mx-auto px-4 py-3 sm:py-4 flex items-center justify-between gap-3">
          <button type="button" onClick={back} disabled={index <= 0} data-testid="flow-back"
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-full text-text-muted font-medium hover:text-text-main hover:bg-card-bg disabled:opacity-30 disabled:hover:bg-transparent">
            <ArrowLeft className="h-4 w-4" /> Back
          </button>
          {/* Steve's seat on narrow screens (he sits in the right margin when there's room). */}
          <div data-steve-dock aria-hidden className="h-11 w-11 shrink-0" />
          {!atEnd && (
            <button type="button" onClick={next} disabled={gated} data-testid="flow-continue"
              title={gated ? 'Answer the question to continue' : undefined}
              className="inline-flex items-center gap-2 px-6 py-2.5 rounded-full bg-sage-accent text-btn-primary-text font-semibold hover:bg-sage-accent/90 disabled:opacity-40 disabled:cursor-not-allowed">
              {index === total - 1 ? 'Finish' : 'Continue'} <ArrowRight className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      {drawerOpen && <SteveDrawer topic={topic} onClose={closeDrawer} />}
    </div>
  );
}
