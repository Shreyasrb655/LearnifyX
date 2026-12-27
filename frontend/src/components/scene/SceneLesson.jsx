import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { AnimatePresence, MotionConfig, motion, useReducedMotion } from 'framer-motion';
import { ArrowRight, ChevronDown, ChevronLeft, LayoutList, ListChecks, Lock, PartyPopper, RotateCcw, Sparkles, Star } from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import { useSteve, chatKey } from '../steve/steveContext';
import SteveChatPanel from '../steve/SteveChatPanel';
import { MasteryBadge } from '../assessment/MasteryBadge';
import { SCENES } from './scenes/registry';
import { usableChapters } from './engine/usableChapters';
import { addMissing, chapterAfter, chaptersLeft, EMPTY, isFinished, keptProgress, loadSceneProgress, mergeProgress, placeOf, saveSceneProgress, sceneId, watchSceneProgress, withChapter, XP_PER_MISSION } from './engine/sceneProgress';
import { useSteveVoice } from './engine/useSteveVoice';
import { useMediaQuery } from './engine/useMediaQuery';
import SceneOverlay from './engine/SceneOverlay';
import SteveStage from './engine/SteveStage';
import { useVoiceSettings } from './voice/voiceSettings';
import { localIntent, useSpeechInput } from './voice/speechInput';
import { cancelSpeech } from './voice/voice';
import { isVibrant, topicVars } from './topicTheme';
import { CONFETTI } from './scenes/sceneColors';
import { CHEER_UPS, judgeMove, nextCheerUp, reactionFor } from './engine/reactions';
import { applyActions, chipMisconception, clearMisconception, ideaOf, nextMissionIndex, openTheory, PLAYER_KINDS, specOf, stepKind, trackMisconception } from './approach/approachPlan';
import { DrillCard, MiniLessonBanner, RecapSummary, StoryFrame, StoryPanels, StoryStrip, WorkedPlayer } from './approach/Players';
import ApproachBar from './approach/ApproachBar';
import NextSteps from './approach/NextSteps';
import { helpFor, LEVEL, mistakeKey, countMistake } from './approach/assist';
import { hintAfterFor, isUnsure, lockedLine, pointerFor, predictChipsOf, revealLine, solvedClean, supportOf } from './approach/teach';
import WatchOption from '../videos/WatchOption';

// The scene lesson: a topic is a list of chapters; each chapter is one interactive scene and 3-5
// missions (discover -> apply -> twist -> predict). A mission is done when its success condition holds
// on the scene's state; Steve speaks every intro, narrates moves, nudges wrong ones, hints when the
// student goes quiet and finally shows them with a ghost hand. XP here is cosmetic: mastery and real
// XP only move in the topic test (the visual test at the end is a real, server-graded topic test).
//
// Phase 11: `plan` (approach/approachPlan.js buildPlan) picks the chapters for an approach. Without a
// plan this is the discovery lesson exactly as before. A plan's chapters may hold player steps
// (worked example, story panels, recap summary, drill), problem-first theory gates and "why?" follow-ups;
// a misconception that fires twice detours into its mini-lesson and comes back. `personal` carries the
// approach choice for the header and the event callbacks (missions, misconceptions) for the profile.
// startAt: open at this chapter (a link to one idea). plan.check: "Check yourself", which is not saved as lesson progress.

const IDLE_HINT_MS = 8000;
const IDLE_DEMO_MS = 10000;
const LIVE_SETTLE_MS = 700;
// A result reaction (celebrate / encourage) stays at least this long, even when its line is skipped.
const REACTION_MIN_MS = 1800;
const QUICK = ['yes', 'no', 'again', 'hint', 'next'];
const NUMBER_WORDS = { zero: '0', one: '1', two: '2', three: '3', four: '4', five: '5', six: '6', seven: '7', eight: '8', nine: '9', ten: '10' };


const sleep = (ms) => new Promise((r) => { setTimeout(r, ms); });
const words = (s) => String(s).toLowerCase().replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter(Boolean).map((w) => NUMBER_WORDS[w] ?? w);
/** First two sentences of a chat reply, for speaking aloud (the full text stays in the chat). */
/** Where Steve points for a mission: its hint target, else its first highlight, else its demo. */
const targetOf = (m) => m.hint_target ?? m.highlight?.[0] ?? (m.demo ? m.demo.tap ?? m.demo.drag?.[0] : null);
/** A scene's state with the previous mission's selections cleared (scenes opt in via clearSelection). */
const clearedFor = (mod, s) => (mod.clearSelection ? mod.clearSelection(s) : s);
const speakable = (text) => String(text).replace(/[*_`#>]/g, '').split(/(?<=[.!?])\s+/).slice(0, 2).join(' ').slice(0, 260);

function SteveDrawer({ topic, onClose }) {
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-[60]" data-testid="steve-drawer">
      <button type="button" aria-label="Close Steve" onClick={onClose} className="absolute inset-0 bg-scene-scrim/40" />
      <motion.div role="dialog" aria-label="Ask Steve" initial={{ x: '100%' }} animate={{ x: 0 }} transition={{ duration: 0.2 }}
        className="absolute right-0 top-0 h-full w-full sm:w-[26rem] p-2 sm:p-4">
        <SteveChatPanel key={topic.id} topicId={topic.id} topicName={topic.name} variant="floating" onClose={onClose} />
      </motion.div>
    </div>
  );
}

export default function SceneLesson({ topic, lesson, mastery, test, plan = null, personal = null, startAt = null, resume = null }) {
  const chapters = useMemo(() => plan?.chapters ?? usableChapters(lesson.scene), [plan, lesson.scene]);
  const approach = plan?.approach ?? 'discovery';
  const check = Boolean(plan?.check);
  const { user } = useAuth();
  // Each approach resumes on its own, for each student.
  const progressId = `${sceneId(user?.id, topic.id)}${plan?.progressKey ?? ''}`;
  const reduceMotion = useReducedMotion();
  const steve = useSteve();
  const [settings, updateSettings] = useVoiceSettings(user?.id);
  const voice = useSteveVoice(settings);
  const settingsRef = useRef(settings);
  useEffect(() => { settingsRef.current = settings; }, [settings]);
  const { say } = voice;

  // ---------- progress + where we are ----------
  const [progress, setProgress] = useState(() => {
    const p = check ? EMPTY : loadSceneProgress(progressId, chapters); // a check always starts at its first challenge
    // A link to one chapter opens it in the menu too, but the student's own place stays where it was.
    return { ...p, maxChapter: Math.max(p.maxChapter ?? 0, p.chapter, startAt ?? 0) };
  });
  // Progress that changed only because another tab finished something. Saved without the place: the student is working in that tab, not here.
  const heard = useRef(new WeakSet());
  useEffect(() => {
    if (!check) (heard.current.has(progress) ? addMissing : saveSceneProgress)(progressId, progress, chapters);
  }, [check, progressId, progress, chapters]);
  const finished = isFinished(progress, chapters);
  // Replay from the end of the topic: chapter after chapter again, although nothing is missing.
  const replay = useRef(false);
  const hasTest = (test.visual_question_count ?? 0) > 0; // not every topic has a topic test
  // Resume at the start of the saved chapter (a chapter's scene state isn't saved, so its missions replay).
  // P3-01: back from a help visit: the chapter and step the student left (resume, from PersonalisedScene), once.
  // Read when this lesson starts only: the lesson that asked for the help can still be on the screen for a moment while the address changes.
  const [resumed] = useState(() => (resume?.snaps?.[resume.chapter] && !resume.snaps[resume.chapter].done && chapters[resume.chapter] ? resume : null));
  const resumeSnap = resumed ? resumed.snaps[resumed.chapter] : null;
  const [view, setView] = useState(() => (resumeSnap ? { chapter: resumed.chapter, mission: resumeSnap.mission, phase: 'mission' }
    : startAt != null ? { chapter: startAt, mission: 0, phase: 'mission' }
    : finished ? { chapter: chapters.length - 1, mission: 0, phase: 'topic_end' } : { chapter: placeOf(progress, chapters), mission: 0, phase: 'mission' }));
  // A misconception detour runs its mini-lesson chapter in place of the current one, then comes back.
  const detour = view.detour ?? null;
  const chapter = detour ? detour.chapter : chapters[view.chapter];
  const mission = chapter.missions[Math.min(view.mission, chapter.missions.length - 1)];
  const kind = stepKind(mission);
  // A step may bring its own scene (a recap or drill that moves across scenes); else the chapter's.
  const spec = mission.scene ?? chapter.scene;
  const module = SCENES[spec.kind];

  const [sceneState, setSceneState] = useState(() => (resumeSnap ? resumeSnap.state : module.init(spec.config ?? {})));
  const derived = useMemo(() => module.derive(sceneState), [module, sceneState]);
  const [predict, setPredict] = useState({ pending: false, guess: null });
  const [highlight, setHighlight] = useState([]);
  const [demo, setDemo] = useState(null);
  const [burst, setBurst] = useState(null);
  // Phase 9: Steve's reaction to the last judged move. Pose, mood, bubble and voice all come from
  // reactionFor(result) in engine/reactions.js, never from a scene.
  const [reaction, setReaction] = useState(null);
  const [helpOffer, setHelpOffer] = useState(false);
  // Phase 3 (approach/assist.js): the same mistake again gets more help, for the whole visit; after a mini-lesson
  // or a shown step, the student picks how to go on (choiceOffer holds those chips).
  const mistakes = useRef({});
  const remediated = useRef(new Set());
  const [choiceOffer, setChoiceOffer] = useState(null);
  const pendingChoice = useRef(null);
  const playDemoRef = useRef(null);
  const navigate = useNavigate();
  // Phase 3 (approach/teach.js): full worked examples point at the place until a step is solved cleanly.
  const support = supportOf(plan);
  const cleanRun = useRef(false);
  const supportRef = useRef(support);
  useEffect(() => { supportRef.current = support; }, [support]);
  const objectiveRef = useRef(check ? null : plan?.objectives ?? null);
  useEffect(() => { objectiveRef.current = check ? null : plan?.objectives ?? null; }, [check, plan]);
  const wrongStreak = useRef(0);
  const lastCheer = useRef(-1);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [chapterMenu, setChapterMenu] = useState(false);
  const chapterMenuRef = useRef(null);
  const rootRef = useRef(null);
  // Soft feedback on the scene panel: mint glow when a mission lands, a small coral shake on a wrong move.
  const sceneAreaRef = useRef(null);
  const cue = useCallback((cls) => {
    const el = sceneAreaRef.current;
    if (!el) return;
    el.classList.remove('scene-yay', 'scene-oops');
    void el.offsetWidth; // restart the animation
    el.classList.add(cls);
  }, []);
  const reactKey = useRef(0);
  /** Start Steve's reaction to a result (and the scene panel's mint glow / coral shake). */
  const react = useCallback((result, opts = {}) => {
    const r = { ...reactionFor(result, opts), key: ++reactKey.current };
    setReaction(r);
    if (r.effects.glow) cue(r.effects.glow === 'mint' ? 'scene-yay' : 'scene-oops');
    return r;
  }, [cue]);
  /** Say a line in a reaction's bubble tone and voice; the reaction ends a moment after the line. */
  const sayAs = useCallback(async (r, line, opts = {}) => {
    const t0 = Date.now();
    const out = await say(line, { ...opts, pose: r.pose, tone: r.bubble, voice: r.voice });
    const hold = Math.max(500, REACTION_MIN_MS - (Date.now() - t0));
    setTimeout(() => setReaction((x) => (x?.key === r.key ? null : x)), hold);
    return out;
  }, [say]);
  /** A new mission (or chapter) starts with a clean slate: no wrong streak, no pending help offer. */
  const resetStreak = useCallback(() => {
    wrongStreak.current = 0;
    setHelpOffer(false);
    setChoiceOffer(null);
  }, []);
  /** What the choice after a repeated mistake may offer: an easier start and the topic's other approaches. */
  const choiceContext = useCallback(() => {
    const p = personalRef.current;
    const idea = check ? null : ideaOf(lesson, plan, view.chapter);
    // P3-01: in a help visit its own choices are to see it again, try again or leave: no help visit from inside one.
    if (p?.help) return { approach: 'worked_example', variant: null, available: [], idea };
    return { approach, variant: approach === 'worked_example' ? plan?.variant ?? null : null, available: p?.onHelp ? (p.available ?? []).map((a) => a.approach) : [], idea: p?.onHelp ? idea : null };
  }, [approach, plan, lesson, check, view.chapter]);
  // Docked Steve strip on narrow screens (< 1024px, Tailwind's lg).
  const wide = useMediaQuery('(min-width: 1024px)');
  // B2: the docked Steve strip reports its height so the page can pad by exactly that much.
  const [dockH, setDockH] = useState(0);
  // Where each visited chapter was left this session (scene state + mission), so hopping chapters
  // from the menu never throws away mission progress.
  const chapterSnaps = useRef(resumed ? { ...resumed.snaps } : {});

  // Latest values for async handlers and timers.
  const live = useRef({ view, chapter, mission, module, spec, predict, kind, speaking: false });
  const sceneModule = useRef(module); // the scene that sceneRef belongs to: ahead of live.current.module until the next step is on the screen
  useLayoutEffect(() => {
    live.current = { view, chapter, mission, module, spec, predict, kind, progress, speaking: voice.speaking };
    sceneModule.current = module;
  });
  // Phase 11 bookkeeping: problem-first theory state per chapter, the current mission's clock (for the
  // profile's pace / effectiveness), misconception counts and a pending mini-lesson, drill memory.
  const theoryCtx = useRef(resumed ? { ...(resumed.theory ?? {}) } : {});
  const [theoryUi, setTheoryUi] = useState(() => (resumed ? { ...(resumed.theory ?? {}) } : {}));
  const onResumed = personal?.onResumed;
  useEffect(() => { if (resumed) onResumed?.(); }, [resumed, onResumed]); // taken once: the next lesson starts at its own place
  const setTheory = useCallback((i, ctx) => {
    theoryCtx.current[i] = ctx;
    setTheoryUi((t) => ({ ...t, [i]: ctx }));
  }, []);
  const clock = useRef(null);
  const mcCounts = useRef({});
  const pendingDetour = useRef(null);
  const [drillSaved, setDrillSaved] = useState({});
  const drillMisses = useRef({}); // a mini-lesson in the middle of a drill starts a new clock; the misses before it still count
  const personalRef = useRef(personal);
  useEffect(() => { personalRef.current = personal; }, [personal]);
  const sceneRef = useRef(sceneState);
  const landed = useRef(null); // the scene as it was when the step was solved, until the next step begins
  const runToken = useRef(0);

  // While this page is open, Steve lives in it (the floating companion hides).
  const setEmbedded = steve?.setEmbedded;
  useEffect(() => {
    setEmbedded?.(true);
    return () => {
      setEmbedded?.(false);
      runToken.current += 1; // nothing that still waits for Steve goes on, or speaks, after the page is left
      cancelSpeech();
    };
  }, [setEmbedded]);

  // ---------- the same lesson in another tab ----------
  /** What the student has finished, here or in another tab: every decision about "done" is made with this. */
  const known = useCallback(() => (check ? live.current.progress : mergeProgress(live.current.progress, keptProgress(progressId), chapters)), [check, progressId, chapters]);
  // What was finished there counts here at once. The place, the scene and what Steve is saying stay as they are.
  useEffect(() => (check ? undefined : watchSceneProgress(progressId, () => {
    const now = known();
    setProgress((p) => {
      const q = mergeProgress(p, now, chapters);
      if (q !== p) heard.current.add(q);
      return q;
    });
    addMissing(progressId, live.current.progress, chapters);
  })), [check, progressId, chapters, known]);

  // ---------- idle timer ----------
  const drawerOpenRef = useRef(false);
  useEffect(() => { drawerOpenRef.current = drawerOpen; }, [drawerOpen]);
  const lastActivity = useRef(0);
  const idleStage = useRef(0);
  const markActivity = useCallback(() => {
    lastActivity.current = Date.now();
    idleStage.current = 0;
  }, []);

  const full = useCallback((s) => ({ ...s, ...live.current.module.derive(s) }), []);

  // ---------- chapter / mission changes ----------
  const liveTimer = useRef(null);
  const liveBase = useRef(null);
  const introduced = useRef(null);

  /** The step after this one: { index, ctx }, index -1 at the end of the chapter. A plan: problem-first may skip or open theory missions. */
  const stepAfter = useCallback((v, ch) => {
    const ctx = theoryCtx.current[v.chapter] ?? {};
    return plan ? nextMissionIndex(ch, v.mission, ctx) : { index: v.mission + 1 < ch.missions.length ? v.mission + 1 : -1, ctx };
  }, [plan]);
  /** The scene that step begins with. Back at a challenge after its theory: the challenge's scene starts fresh. */
  const sceneFor = useCallback((v, ch, index) => {
    const sp = specOf(ch, index);
    return index <= v.mission || sp !== specOf(ch, v.mission) ? SCENES[sp.kind].init(sp.config ?? {}) : clearedFor(live.current.module, landed.current ?? sceneRef.current);
  }, []);
  /**
   * This chapter was played to its end: the only place where a chapter becomes done. Returns the progress after it.
   * It holds every concept it teaches, in every approach: steps Steve played (worked examples), theory a problem-first student
   * skipped by solving the challenge, a recap's slides. In discovery every mission was completed, so this adds nothing there.
   */
  const closeChapter = useCallback((ch) => {
    const now = known();
    const labels = plan && ch.concepts ? [...new Set(ch.concepts)] : [];
    const close = (p) => {
      const q = withChapter(mergeProgress(p, now, chapters), ch.id);
      const add = labels.filter((label) => !q.concepts.some((c) => c.chapter === ch.id && c.label === label)).map((label) => ({ chapter: ch.id, label }));
      return add.length ? { ...q, concepts: [...q.concepts, ...add] } : q;
    };
    setProgress(close);
    return close(live.current.progress);
  }, [known, plan, chapters]);

  /**
   * Remember where the current chapter is, so coming back to it resumes there. Returns the progress after leaving it.
   * A "why?" that was not answered waits for its answer. When a step is done and only Steve was still talking, the chapter goes on as
   * if he had finished: with the next step, or as done.
   */
  const snapshotChapter = useCallback(() => {
    const { view: v, chapter: ch, mission: m } = live.current;
    if (!ch || v.phase === 'topic_end') return known();
    const keep = (snap) => { chapterSnaps.current[v.chapter] = { state: landed.current ?? sceneRef.current, mission: v.mission, ...snap }; return known(); };
    if (v.detour) return keep({ state: v.detour.back.state, mission: v.detour.back.view.mission }); // back to where the mini-lesson began
    if (v.phase === 'chapter_end') return keep({ done: true });
    if (v.phase === 'mission') {
      const ctx = theoryCtx.current[v.chapter];
      const opening = ctx?.theoryOpen && !ctx.theoryDone && m.gate !== 'theory'; // Steve was just sending the student to the theory
      return keep(opening ? { mission: ch.missions.findIndex((x) => x.gate === 'theory') } : {});
    }
    if (v.phase === 'why' || (m.why && !v.answered)) return keep({ why: true });
    const { index, ctx } = stepAfter(v, ch);
    setTheory(v.chapter, ctx);
    if (index >= 0) return keep({ state: sceneFor(v, ch, index), mission: index });
    keep({ done: true });
    return closeChapter(ch);
  }, [known, stepAfter, sceneFor, setTheory, closeChapter]);

  // Leaving the page while Steve still talks about the last step of a chapter: that chapter was played to its end too.
  useEffect(() => {
    if (check) return undefined;
    const leave = () => {
      const { view: v, chapter: ch, mission: m } = live.current;
      const over = v.phase === 'celebrate' && !v.detour && (!m.why || v.answered) && stepAfter(v, ch).index < 0;
      if (over) saveSceneProgress(progressId, closeChapter(ch), chapters);
    };
    window.addEventListener('pagehide', leave);
    return () => { window.removeEventListener('pagehide', leave); leave(); };
  }, [check, progressId, chapters, stepAfter, closeChapter]);

  // fresh: start the chapter over (Replay on the recap). Otherwise resume its snapshot if there is one.
  // mission: start at a given step (practice: a problem-first chapter's extra challenge).
  const enterChapter = useCallback((i, { fresh = false, mission: at = null } = {}) => {
    runToken.current += 1;
    cancelSpeech();
    clearTimeout(liveTimer.current);
    liveBase.current = null;
    const now = snapshotChapter();
    if (live.current.view.phase === 'topic_end') replay.current = fresh;
    // Opened by a link to one chapter and going on with another: from now on a refresh opens the student's place, not the link again.
    if (startAt != null && i !== startAt) { const url = new URL(window.location.href); url.searchParams.delete('chapter'); url.searchParams.delete('help'); window.history.replaceState(window.history.state, '', url); personalRef.current?.onLeftLink?.(); }
    // Help waiting for the chapter that is left must not open in the next one.
    pendingChoice.current = null;
    pendingDetour.current = null;
    if (fresh) { // from here on everything is played again: nothing counts as done already, and a drill asks all its questions
      const again = chapters.slice(i).flatMap((c) => c.missions.map((m) => m.id));
      for (const k of Object.keys(chapterSnaps.current)) if (Number(k) >= i) delete chapterSnaps.current[k];
      for (const id of again) delete drillMisses.current[id];
      // Problem first: its theory can be opened again too.
      for (const k of Object.keys(theoryCtx.current)) if (Number(k) >= i) delete theoryCtx.current[k];
      setTheoryUi({ ...theoryCtx.current });
      setDrillSaved((d) => Object.fromEntries(Object.entries(d).filter(([id]) => !again.includes(id))));
    }
    clock.current = null;
    const ch = chapters[i];
    const next = chapterAfter(now, chapters, i, { replay: replay.current });
    const left = fresh || at != null ? null : chapterSnaps.current[i];
    // A done chapter of a finished topic is played again, or its pick would only show the end screen. Done is what the progress says, never the snapshot alone.
    const snap = left?.done && (next < 0 || !now.chapters.includes(ch.id)) ? null : left;
    const sp = specOf(ch, at ?? snap?.mission ?? 0);
    landed.current = null;
    const s = snap ? snap.state : SCENES[sp.kind].init(sp.config ?? {});
    if (!snap) cleanRun.current = false; // a new idea: full support points at its first step again
    sceneRef.current = s;
    sceneModule.current = SCENES[sp.kind];
    setSceneState(s);
    setPredict({ pending: false, guess: null });
    setHighlight([]);
    setDemo(null);
    setReaction(null);
    resetStreak();
    introduced.current = null;
    setView(snap?.done
      ? { chapter: i, mission: ch.missions.length - 1, phase: 'chapter_end', next, replay: replay.current }
      : { chapter: i, mission: at ?? snap?.mission ?? 0, phase: snap?.why ? 'why' : 'mission' });
    if (snap?.why) say(ch.missions[snap.mission].why.prompt, { pose: 'think' });
    // Never lowers how far the student got: the saved resume point only moves forward.
    setProgress((p) => ({ ...p, chapter: Math.max(p.chapter ?? 0, i), maxChapter: Math.max(p.maxChapter ?? 0, i) }));
    setChapterMenu(false);
    markActivity();
  }, [chapters, markActivity, snapshotChapter, resetStreak, startAt, say]);

  /** Chapter menu pick: locked chapters and the current one do nothing. */
  const pickChapter = useCallback((i) => {
    const open = i <= (progress.maxChapter ?? 0) || finished;
    if (!open) return;
    setChapterMenu(false);
    if (i === live.current.view.chapter && live.current.view.phase !== 'topic_end') return;
    enterChapter(i);
  }, [progress.maxChapter, finished, enterChapter]);

  // Escape or a click outside closes the chapter menu.
  useEffect(() => {
    if (!chapterMenu) return undefined;
    const onKey = (e) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      setChapterMenu(false);
    };
    const onDown = (e) => { if (!chapterMenuRef.current?.contains(e.target)) setChapterMenu(false); };
    window.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onDown, true);
    return () => {
      window.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onDown, true);
    };
  }, [chapterMenu]);

  // Each mission opens with Steve: the prediction question first if it has one, else the intro line,
  // leaning toward where to start. Once per mission (the ref survives StrictMode's double effects).
  const introKey = `${chapter.id}:${mission.id}:${view.phase}`;
  // A step begins with exactly the scene it was given, whatever was pressed after the step before.
  useLayoutEffect(() => {
    if (view.phase !== 'mission' || !landed.current) return;
    sceneRef.current = landed.current;
    setSceneState(landed.current);
    landed.current = null;
  }, [introKey, view.phase]);
  useEffect(() => {
    if (view.phase !== 'mission' || introduced.current === introKey) return undefined;
    const m = mission;
    const k = kind;
    const inDetour = Boolean(view.detour);
    const chapterId = chapter.id;
    markActivity();
    // At once, not in the timer: what a quick student does in the first moment belongs to this mission too.
    if (clock.current?.key !== introKey) clock.current = { key: introKey, id: m.id, chapter: chapterId, kind: k, t0: Date.now(), wrong: 0, hints: 0, touched: false, done: false, detour: inDetour };
    // Marked inside the timer: StrictMode's mount-unmount-mount clears the first timer, so marking
    // earlier would skip the intro altogether.
    const t = setTimeout(() => {
      if (introduced.current === introKey) return;
      introduced.current = introKey;
      resetStreak();
      if (PLAYER_KINDS.has(k)) {
        // The step's player drives the scene and Steve from here.
        setPredict({ pending: false, guess: null });
        setHighlight([]);
        return;
      }
      // Phase 3: a mini-lesson opens with the reason (the misconception's explanation); a chapter's first step with its objective.
      const first = live.current.view.mission === 0;
      const goal = !inDetour && first ? objectiveRef.current?.[live.current.view.chapter] : null;
      const lead = inDetour && first ? `Hold on. ${live.current.view.detour?.mc?.explain ? `${live.current.view.detour.mc.explain} ` : ''}` : goal ? `This chapter: ${goal} ` : '';
      const lit = pointerFor(m, inDetour ? 'none' : supportRef.current, { clean: cleanRun.current });
      if (m.on_start) {
        const next = applyActions(live.current.module, sceneRef.current, m.on_start, live.current.spec.config);
        sceneRef.current = next;
        setSceneState(next);
      }
      if (m.predict) {
        setPredict({ pending: true, guess: null });
        setHighlight(['predict-chips']);
        say(`${lead}${m.predict.prompt}`, { pose: 'think' });
      } else {
        setPredict({ pending: false, guess: null });
        setHighlight(lit);
        say(`${lead}${m.steve.start}`, { pose: lit.length ? 'point' : 'talk' });
      }
    }, reduceMotion ? 0 : 350);
    return () => clearTimeout(t);
  }, [introKey, view.phase, view.detour, mission, kind, chapter.id, markActivity, say, reduceMotion, resetStreak]);

  // ---------- Phase 11: events for the learner profile ----------
  /** Report the current mission (scene missions and drills; players and mini-lessons aren't timed). */
  const recordMission = useCallback((outcome, { unload = false } = {}) => {
    const c = clock.current;
    const p = personalRef.current;
    if (!c || c.done || c.detour || !p?.onMission || !(c.kind === 'mission' || c.kind === 'drill')) return;
    c.done = true;
    const evt = { approach, chapter_id: c.chapter, mission_id: c.id, outcome, duration_ms: Date.now() - c.t0, wrong_moves: Math.max(c.wrong, c.kind === 'drill' ? drillMisses.current[c.id] ?? 0 : 0), hints: c.hints };
    if (unload) p.onMissionUnload?.(evt);
    else p.onMission(evt);
  }, [approach]);
  // Leaving the lesson mid-mission (after touching it) counts as an abandoned mission.
  useEffect(() => {
    const leave = () => { if (clock.current?.touched) recordMission('abandoned', { unload: true }); };
    window.addEventListener('pagehide', leave);
    return () => {
      window.removeEventListener('pagehide', leave);
      leave();
    };
  }, [recordMission]);

  /** A tagged wrong move. Twice (server count since the last mini-lesson, else the local count) = detour. */
  const fireMisconception = useCallback((id, m) => {
    if (!id || live.current.view.detour) return;
    const local = trackMisconception(mcCounts.current, id);
    mcCounts.current = local.counts;
    const known = plan?.misconceptions?.[id];
    // Phase 3: the same misconception after its mini-lesson in this visit: the choice of how to go on (assist.js).
    if (!check && known && remediated.current.has(id)) {
      const h = helpFor(local.counts[id] ?? 1, { mc: { id, ...known }, remediated: remediated.current, ...choiceContext() });
      if (h?.level === LEVEL.CHOICE) pendingChoice.current = { choices: h.choices, line: `${known.explain ?? ''} Let's try this another way. Pick one.`.trim() };
    }
    const want = (remediate) => { if (remediate && known && !remediated.current.has(id)) pendingDetour.current = id; };
    const p = personalRef.current;
    if (p?.onMisconception) {
      p.onMisconception({ misconception_id: id, mission_id: m?.id ?? null, approach })
        .then((r) => want(r?.remediate ?? local.remediate))
        .catch(() => want(local.remediate));
    } else want(local.remediate);
  }, [plan, approach, check, choiceContext]);

  /** Run a scene action for a player step (Steve's moves): no judging, no narration. */
  const applyAuto = useCallback((action) => {
    const next = applyActions(live.current.module, sceneRef.current, action, live.current.spec.config);
    sceneRef.current = next;
    setSceneState(next);
  }, []);

  const choosePrediction = useCallback((chipId) => {
    const m = live.current.mission;
    if (!m.predict || !live.current.predict.pending) return;
    const chip = predictChipsOf(m.predict).find((c) => c.id === chipId);
    if (!chip) return;
    markActivity();
    if (clock.current) clock.current.touched = true;
    // "Not sure yet" is an honest answer: never a mistake, never a misconception.
    const mc = plan && !isUnsure(chipId) ? chipMisconception(plan, m, chip) : null;
    if (mc) fireMisconception(mc, m);
    setPredict({ pending: false, guess: chipId });
    const lit = pointerFor(m, live.current.view.detour ? 'none' : supportRef.current, { clean: cleanRun.current });
    setHighlight(lit);
    say(`${lockedLine(m.predict, chipId)} ${m.steve.start}`, { pose: lit.length ? 'point' : 'talk' });
  }, [markActivity, say, plan, fireMisconception]);

  // ---------- misconception detour ----------
  const startDetour = useCallback((id) => {
    const mc = plan?.misconceptions?.[id];
    const { view: v } = live.current;
    if (!mc || v.detour || v.phase !== 'mission') return;
    runToken.current += 1;
    cancelSpeech();
    clearTimeout(liveTimer.current);
    liveBase.current = null;
    const back = { view: { chapter: v.chapter, mission: v.mission, phase: 'mission' }, state: sceneRef.current };
    const s = SCENES[mc.chapter.scene.kind].init(mc.chapter.scene.config ?? {});
    sceneRef.current = s;
    sceneModule.current = SCENES[mc.chapter.scene.kind];
    setSceneState(s);
    setPredict({ pending: false, guess: null });
    setHighlight([]);
    setDemo(null);
    setReaction(null);
    resetStreak();
    introduced.current = null;
    setView({ chapter: v.chapter, mission: 0, phase: 'mission', detour: { id, mc, chapter: mc.chapter, back } });
  }, [plan, resetStreak]);
  const endDetour = useCallback(async (d) => {
    personalRef.current?.onMisconception?.({ misconception_id: d.id, approach, event: 'remediated' }).catch(() => {});
    mcCounts.current = clearMisconception(mcCounts.current, d.id);
    remediated.current.add(d.id);
    const token = ++runToken.current;
    await say('Fixed! Back to where you were.', { pose: 'talk' });
    if (token !== runToken.current) return;
    landed.current = null;
    sceneRef.current = d.back.state;
    sceneModule.current = SCENES[specOf(chapters[d.back.view.chapter], d.back.view.mission).kind];
    setSceneState(d.back.state);
    setPredict({ pending: false, guess: null });
    setHighlight([]);
    resetStreak();
    introduced.current = null;
    setView(d.back.view);
  }, [approach, chapters, say, resetStreak]);
  // Phase 3: a pending choice opens once Steve has finished the line about the wrong move.
  useEffect(() => {
    const t = setInterval(() => {
      const c = pendingChoice.current;
      const { view: v, speaking } = live.current;
      if (!c || speaking) return;
      pendingChoice.current = null;
      if (v.detour || v.phase !== 'mission') return;
      setHelpOffer(false);
      setChoiceOffer(c.choices);
      setHighlight(['predict-chips']);
      say(c.line, { pose: 'think' });
    }, 400);
    return () => clearInterval(t);
  }, [say]);
  /** The student's pick after a repeated mistake. Nothing here marks a step right or changes a score. */
  const pickChoice = useCallback((id) => {
    const c = (choiceOffer ?? []).find((x) => x.id === id);
    if (!c) return;
    markActivity();
    setChoiceOffer(null);
    setHighlight([]);
    const p = personalRef.current;
    if ((id === 'simpler' || id === 'other') && p?.onHelp && c.idea) {
      // P3-01: the same idea, taught another way, for this visit. Where the student is now is kept, to come back to.
      cancelSpeech();
      snapshotChapter();
      p.onHelp(c.approach, c.idea, { chapter: live.current.view.chapter, snaps: { ...chapterSnaps.current }, theory: { ...theoryCtx.current } });
      return;
    }
    if (id === 'again') { enterChapter(live.current.view.chapter, { fresh: true }); return; }
    if (id === 'topic') { navigate(`/subjects/${topic.subject_id}`); return; }
    mistakes.current = {}; // a fresh try: the ladder starts again
    say(`Okay, your turn. ${live.current.mission.goal}`, { pose: 'point' });
  }, [choiceOffer, markActivity, enterChapter, navigate, topic.subject_id, say, snapshotChapter]);
  // A pending mini-lesson starts once Steve has finished the line about the wrong move.
  useEffect(() => {
    const t = setInterval(() => {
      const id = pendingDetour.current;
      const { view: v, speaking } = live.current;
      if (!id || v.detour || v.phase !== 'mission' || speaking) return;
      pendingDetour.current = null;
      startDetour(id);
    }, 500);
    return () => clearInterval(t);
  }, [startDetour]);

  // ---------- where to go after a step ----------
  const advance = useCallback((v, ch) => {
    if (v.detour) {
      if (v.mission + 1 < ch.missions.length) {
        const cleared = clearedFor(live.current.module, landed.current ?? sceneRef.current);
        landed.current = cleared;
        sceneRef.current = cleared;
        setSceneState(cleared);
        setHighlight([]);
        setDemo(null);
        setView({ ...v, mission: v.mission + 1, phase: 'mission' });
      } else endDetour(v.detour);
      return;
    }
    const nx = stepAfter(v, ch);
    setTheory(v.chapter, nx.ctx);
    if (nx.index >= 0) {
      // New mission: drop the last one's highlights and scene selections; concept labels stay.
      clearTimeout(liveTimer.current);
      liveBase.current = null;
      const next = sceneFor(v, ch, nx.index);
      landed.current = next; // until the step is on the screen (the effect at introKey): a press in between is still a press after the last step
      if (next !== sceneRef.current) {
        sceneRef.current = next;
        setSceneState(next);
      }
      sceneModule.current = SCENES[specOf(ch, nx.index).kind];
      setHighlight([]);
      setDemo(null);
      setView({ chapter: v.chapter, mission: nx.index, phase: 'mission' });
      return;
    }
    // This chapter is done; the topic only when no chapter of the plan is missing.
    const now = closeChapter(ch);
    if (personalRef.current?.help && !check) {
      // P3-01: a help visit is one idea: at its end the way is back to the lesson, never the next chapter or "Topic complete".
      setView({ chapter: v.chapter, mission: v.mission, phase: 'chapter_end', next: -1, helpEnd: true });
      sayAs(react('correct'), `That's ${ch.title}, step by step. Go back to your lesson when you're ready.`);
      return;
    }
    const next = chapterAfter(now, chapters, v.chapter, { replay: replay.current });
    setProgress((p) => ({ ...p, maxChapter: Math.max(p.maxChapter ?? 0, next) }));
    if (next >= 0) {
      setView({ chapter: v.chapter, mission: v.mission, phase: 'chapter_end', next, replay: replay.current });
      const left = next === v.chapter + 1 ? '' : ` ${chaptersLeft(now, chapters).length === 1 ? 'One chapter is' : `${chaptersLeft(now, chapters).length} chapters are`} left in this topic.`;
      sayAs(react('correct'), `Chapter ${v.chapter + 1} done! Look at what you found.${left} Ready for ${chapters[next].title}? Say yes, or tap Next chapter.`);
      return;
    }
    replay.current = false;
    setView({ chapter: v.chapter, mission: v.mission, phase: 'topic_end' });
    if (check) sayAs(react('correct'), 'That was the check. Look at what you showed on your own, and what to do next.');
    else sayAs(react('correct'), `That's all of ${topic.name}! Here's everything you discovered. When you're ready, ${hasTest ? 'the topic test checks it for real and updates your mastery' : 'check yourself: a few questions on each idea, without my help'}.`);
  }, [chapters, sayAs, react, topic.name, stepAfter, sceneFor, closeChapter, endDetour, setTheory, check, hasTest]);

  // ---------- mission complete ----------
  // Only the success line is spoken: the move's own narration would restate the same fact right before it.
  const completeMission = useCallback(async () => {
    const { view: v, chapter: ch, mission: m, predict: pr } = live.current;
    const token = ++runToken.current;
    landed.current = sceneRef.current;
    recordMission('completed');
    setView((x) => ({ ...x, phase: 'celebrate' }));
    setHighlight([]);
    setDemo(null);
    resetStreak();
    // CORRECT = CELEBRATE: arms-up jump + confetti (Steve), mint glow (scene), +XP pop (mission landed).
    const r = react('correct', { finale: true });
    if (r.effects.xp) {
      const n = Date.now();
      setBurst({ n, xp: XP_PER_MISSION, label: m.concept_reveal ?? null });
      setTimeout(() => setBurst((b) => (b?.n === n ? null : b)), 2000); // the pop is gone after 1.6s
    }
    setProgress((p) => {
      const fresh = !p.done.includes(m.id);
      const hasConcept = m.concept_reveal && p.concepts.some((c) => c.chapter === ch.id && c.label === m.concept_reveal);
      // In an approach only the topic's own (discovery) concepts count; mini-lessons collect none.
      const counts = m.concept_reveal && (!ch.concepts || ch.concepts.includes(m.concept_reveal));
      return {
        ...p,
        done: fresh ? [...p.done, m.id] : p.done,
        xp: p.xp + (fresh ? XP_PER_MISSION : 0),
        concepts: counts && !hasConcept ? [...p.concepts, { chapter: ch.id, label: m.concept_reveal }] : p.concepts,
      };
    });
    const pre = m.predict ? revealLine(m.predict, pr.guess) : '';
    // Phase 3: a step solved without a miss, a hint or the demo; full support then stops pointing until the next miss.
    if (!v.detour && clock.current) cleanRun.current = solvedClean(clock.current);
    await sayAs(r, `${pre}${m.steve.success}`);
    if (token !== runToken.current) return;
    await sleep(reduceMotion ? 50 : 450);
    if (token !== runToken.current) return;
    // Problem first: the challenger asks "why?" before moving on.
    if (m.why && !v.detour) {
      setView((x) => ({ ...x, phase: 'why' }));
      say(m.why.prompt, { pose: 'think' });
      return;
    }
    advance(v, ch);
  }, [sayAs, react, resetStreak, reduceMotion, recordMission, say, advance]);

  /** The "why?" answer (problem first): explain either way, fire the misconception on a tagged miss. */
  const answerWhy = useCallback(async (chipId) => {
    const { view: v, chapter: ch, mission: m } = live.current;
    if (v.phase !== 'why' || !m.why) return;
    const chip = m.why.chips.find((c) => c.id === chipId);
    const token = ++runToken.current;
    markActivity();
    setView((x) => ({ ...x, phase: 'celebrate', answered: true }));
    if (chipId === m.why.answer) await sayAs(react('correct'), `Exactly. ${m.why.explain}`);
    else {
      if (chip?.mc) fireMisconception(chip.mc, m);
      await sayAs(react('wrong', { streak: 1 }), `Not quite. ${m.why.explain}`);
    }
    if (token !== runToken.current) return;
    await sleep(reduceMotion ? 50 : 400);
    if (token !== runToken.current) return;
    advance(v, ch);
  }, [markActivity, sayAs, react, fireMisconception, reduceMotion, advance]);

  /** A player step (worked example, panels, summary, drill) is finished: collect its concept, move on. */
  const finishStep = useCallback(async () => {
    const { view: v, chapter: ch, mission: m, kind: k } = live.current;
    if (v.phase !== 'mission') return;
    const token = ++runToken.current;
    landed.current = sceneRef.current; // Steve's part ends here: what the student presses from now on is not part of the next step
    recordMission('completed');
    setView((x) => ({ ...x, phase: 'celebrate' }));
    setHighlight([]);
    setDemo(null);
    resetStreak();
    const scored = k === 'worked' || k === 'drill';
    if (scored) {
      const n = Date.now();
      react('correct', { finale: true });
      setBurst({ n, xp: XP_PER_MISSION, label: m.concept_reveal ?? null });
      setTimeout(() => setBurst((b) => (b?.n === n ? null : b)), 2000);
    }
    // A worked example collects its concept; a recap summary collects every concept it went over.
    const labels = [...new Set(k === 'summary' ? m.slides.map((x) => x.label) : [...(m.concept_reveals ?? []), m.concept_reveal].filter(Boolean))]
      .filter((label) => !ch.concepts || ch.concepts.includes(label));
    setProgress((p) => {
      const fresh = !p.done.includes(m.id);
      const add = labels.filter((label) => !p.concepts.some((c) => c.chapter === ch.id && c.label === label)).map((label) => ({ chapter: ch.id, label }));
      return {
        ...p,
        done: fresh ? [...p.done, m.id] : p.done,
        xp: p.xp + (fresh && scored ? XP_PER_MISSION : 0),
        concepts: add.length ? [...p.concepts, ...add] : p.concepts,
      };
    });
    await sleep(reduceMotion ? 50 : scored ? 700 : 250);
    if (token !== runToken.current) return;
    advance(v, ch);
  }, [recordMission, resetStreak, react, reduceMotion, advance]);

  /** Problem first: open the theory missions (two misses on the challenge, or "Teach me first"). */
  const openTheoryNow = useCallback((line, r) => {
    const { view: v, chapter: ch } = live.current;
    const o = openTheory(ch, v.mission, theoryCtx.current[v.chapter] ?? {});
    if (!o) return false;
    setTheory(v.chapter, o.ctx);
    const token = ++runToken.current;
    setHelpOffer(false);
    (r ? sayAs(r, line) : say(line, { pose: 'talk' })).then(() => {
      if (token !== runToken.current) return;
      clearTimeout(liveTimer.current);
      liveBase.current = null;
      setHighlight([]);
      setDemo(null);
      setView({ chapter: v.chapter, mission: o.index, phase: 'mission' });
    });
    return true;
  }, [say, sayAs, setTheory]);

  // ---------- wrong move ----------
  // WRONG = ENCOURAGE, with help that grows on repeated mistakes in the same mission:
  //   1st: the scene's correction line; 2nd: Steve leans in and points, and says the hint;
  //   3rd+: he offers the ghost-hand demo with Yes / No chips.
  const lastWrong = useRef(0);
  const wrongMove = useCallback((line, hl, mc = null) => {
    const { mission: m, view: v } = live.current;
    lastWrong.current = Date.now();
    wrongStreak.current += 1;
    cleanRun.current = false;
    if (clock.current) clock.current.wrong += 1;
    // Phase 3 (assist.js): the same untagged mistake again in this visit. A tagged one is the misconception's (above).
    const counted = countMistake(mistakes.current, mistakeKey({ mc, missionId: m.id, line }));
    mistakes.current = counted.memo;
    const assist = !mc && !v.detour && !check && !(m.challenge && !m.extra)
      ? helpFor(counted.count, { line: line ?? m.steve.wrong ?? null, hint: m.steve.hint ?? null, hasDemo: Boolean(m.demo), ...choiceContext() }) : null;
    // Worked examples hint after the first wrong move (hint_after 1); otherwise after the second.
    const hintAfter = hintAfterFor(plan);
    const r = react('wrong', { streak: wrongStreak.current + (hintAfter === 1 ? 1 : 0) });
    const ci = nextCheerUp(lastCheer.current);
    lastCheer.current = ci;
    const cheer = CHEER_UPS[ci];
    if (m.challenge && !m.extra && !v.detour && wrongStreak.current >= 2
      && openTheoryNow(`${cheer} Two misses. Let's build the theory first, then come back to this challenge.`, r)) return;
    const correction = line ?? m.steve.wrong ?? `Not quite. ${m.goal}`;
    const hintTarget = [targetOf(m)].filter(Boolean);
    if (assist?.level === LEVEL.REASON) { // the reason, then Steve's hand shows the move once; the student does it
      setHighlight(hintTarget.length ? hintTarget : hl ?? []);
      const token = runToken.current;
      sayAs(r, `${cheer} ${assist.say.join(' ')}`).then(() => { if (assist.worked === 'demo' && token === runToken.current) playDemoRef.current?.(); });
      return;
    }
    if (assist?.level === LEVEL.CHOICE) {
      setHighlight(hintTarget.length ? hintTarget : hl ?? []);
      sayAs(r, `${cheer} ${correction}`);
      pendingChoice.current = { choices: assist.choices, line: 'That one keeps tripping us up. How do you want to go on?' };
      return;
    }
    if (r.help === 'offer-demo' && m.demo) {
      setHighlight(hintTarget);
      setHelpOffer(true);
      sayAs(r, `${cheer} Want me to show you?`);
      return;
    }
    if (r.help === 'hint' || r.help === 'offer-demo') {
      setHighlight(hintTarget.length ? hintTarget : hl ?? []);
      // Worked examples (hint after 1): the first miss keeps its specific correction and adds the hint.
      if (hintAfter === 1 && wrongStreak.current === 1 && line && m.steve.hint) sayAs(r, `${line} ${m.steve.hint}`);
      else sayAs(r, `${cheer} ${m.steve.hint ?? correction}`);
      return;
    }
    setHighlight(hl?.length ? hl : hintTarget);
    sayAs(r, `${cheer} ${correction}`);
  }, [react, sayAs, plan, openTheoryNow, check, choiceContext]);

  /** A right pick that doesn't finish the mission yet: a small celebrate, no XP. */
  const goodMove = useCallback((line) => {
    wrongStreak.current = 0;
    setHelpOffer(false);
    const r = react('correct');
    sayAs(r, line, { minor: true });
  }, [react, sayAs]);

  // ---------- what happens after the scene changed ----------
  // Every settled action gets ONE result (classifyMove): correct | wrong | neutral.
  const settle = useCallback((action, prevRaw, nextRaw, reject, ok) => {
    const { mission: m, module: mod } = live.current;
    if (live.current.view.phase !== 'mission') return;
    const P = full(prevRaw);
    const N = full(nextRaw);
    const { result, success, why } = judgeMove(m, N, { reject, ok, prev: P });
    if (result === 'correct' && success) {
      completeMission();
      return;
    }
    if (result === 'wrong') {
      const mc = why?.mc ?? (reject ? m.reject_mc?.[action.type] : null);
      if (mc) fireMisconception(mc, m);
      wrongMove(why.line, why.highlight, mc);
      return;
    }
    const line = m.narrate?.[action.type] ?? mod.narrate(action, P, N);
    if (result === 'correct') {
      goodMove(line ?? 'Yes, that one!');
      return;
    }
    if (line) say(line, { minor: true, pose: 'talk' });
  }, [full, wrongMove, goodMove, completeMission, say, fireMisconception]);

  const liveReject = useRef(null);
  const liveAction = useRef(null);
  const liveOk = useRef(false);
  const lastLockNudge = useRef(0);
  useEffect(() => () => clearTimeout(liveTimer.current), []);

  const lastWatchNudge = useRef(0);
  const dispatch = useCallback((action) => {
    const { view: v, module: mod, predict: pr, kind: k } = live.current;
    const auto = Boolean(action.auto);
    // The next step has another scene and is not on the screen yet (a slow phone): a move of the scene still shown has nothing to act on.
    if (sceneModule.current !== mod) return;
    // Player steps: the scene is Steve's to drive (worked example, panels, summary); in a drill the
    // student may explore it, unjudged.
    if (v.phase === 'mission' && k !== 'mission') {
      if (!auto && k !== 'drill') {
        if (Date.now() - lastWatchNudge.current > 4000) {
          lastWatchNudge.current = Date.now();
          say(k === 'worked' ? 'Watch this one first. Your turn is next.' : 'Watch for now. You get to play next.', { pose: 'point' });
        }
        return;
      }
      markActivity();
      const r = mod.reduce(sceneRef.current, action);
      sceneRef.current = r.state;
      setSceneState(r.state);
      return;
    }
    if (!auto && v.phase === 'mission' && clock.current) clock.current.touched = true;
    if (!auto && v.phase === 'mission' && pr.pending) {
      if (Date.now() - lastLockNudge.current > 4000) {
        lastLockNudge.current = Date.now();
        setHighlight(['predict-chips']);
        say('Make your guess first! Tap one of the chips next to me.', { pose: 'think' });
      }
      return;
    }
    markActivity();
    if (!auto) {
      setHighlight([]);
      setDemo(null);
    }
    // Phase 11 (plans only): a tap right after a drag (set the answer bar, then Check) first settles
    // the drag, so the two moves are judged once each, in order, never the drag again afterwards.
    if (plan && !action.live && liveBase.current && v.phase === 'mission') {
      clearTimeout(liveTimer.current);
      const base = liveBase.current;
      liveBase.current = null;
      const t0 = runToken.current;
      settle(liveAction.current ?? action, base, sceneRef.current, liveReject.current, liveOk.current);
      // The drag landed the mission (completeMission bumps runToken synchronously): no second judging.
      if (runToken.current !== t0) {
        const r = mod.reduce(sceneRef.current, action);
        sceneRef.current = r.state;
        setSceneState(r.state);
        return;
      }
    }
    // Too early for this step: the move would take away what the step asks for (3NF: split before the HOD changes). It does nothing,
    // it is no mistake, and Steve says what comes first.
    const early = !auto && v.phase === 'mission' ? mod.tooEarly?.(live.current.mission, sceneRef.current, action) : null;
    if (early) {
      setHighlight(early.highlight ?? []);
      say(early.line, { pose: 'point' });
      return;
    }
    const prev = sceneRef.current;
    const { state: next, reject, ok } = mod.reduce(prev, action);
    sceneRef.current = next;
    if (next !== prev) setSceneState(next);
    // After the mission is done (celebrating, chapter end) the scene stays playable, without judging. What the student tries then
    // does not go into the next step; a run that is still playing (auto) does.
    if (v.phase !== 'mission') {
      if (!auto) landed.current ??= prev;
      else if (landed.current) landed.current = mod.reduce(landed.current, action).state;
      return;
    }
    if (action.live) {
      if (!liveBase.current) liveBase.current = prev;
      liveAction.current = action;
      liveReject.current = reject ?? null;
      liveOk.current = Boolean(ok);
      clearTimeout(liveTimer.current);
      liveTimer.current = setTimeout(() => {
        const base = liveBase.current;
        liveBase.current = null;
        settle(action, base, sceneRef.current, liveReject.current, liveOk.current);
      }, LIVE_SETTLE_MS);
      return;
    }
    settle(action, prev, next, reject, Boolean(ok));
  }, [markActivity, say, settle, plan]);

  // Dev builds only: lets the browser test driver play a mission's scripted moves through the real
  // dispatch (judging, Steve, advancing). Stripped from production builds.
  useEffect(() => {
    if (!import.meta.env.DEV) return undefined;
    window.__learnifyxScene = { dispatch: (a) => dispatch(a) };
    return () => { delete window.__learnifyxScene; };
  }, [dispatch]);

  // ---------- hints, idle nudges, ghost-hand demo ----------
  const giveHint = useCallback(() => {
    const { mission: m, predict: pr, view: v } = live.current;
    if (v.phase === 'chapter_end') {
      say('Say yes, or tap Next chapter, when you want to keep going.', { pose: 'point' });
      setHighlight(['next-chapter']);
      return;
    }
    if (v.phase === 'why') {
      setHighlight(['predict-chips']);
      say('Pick the reason you think is right. Either way, I\'ll explain.', { pose: 'think' });
      return;
    }
    if (v.phase !== 'mission') return;
    if (live.current.kind !== 'mission') {
      say(live.current.kind === 'drill' ? 'Read the scene, then tap the answer you think is right.' : 'Watch Steve, then tap the button below to go on.', { pose: 'point' });
      return;
    }
    if (pr.pending) {
      setHighlight(['predict-chips']);
      say('Take a guess. There\'s no penalty, it just makes the answer stick. Tap a chip.', { pose: 'think' });
      return;
    }
    if (clock.current) clock.current.hints += 1;
    const target = targetOf(m);
    setHighlight([target].filter(Boolean));
    say(m.steve.hint ?? m.steve.progress ?? `Here's where to start: ${m.goal}`, { pose: 'point' });
  }, [say]);

  const playDemo = useCallback(() => {
    const { mission: m, predict: pr, view: v } = live.current;
    if (v.phase !== 'mission' || pr.pending || !m.demo || live.current.kind !== 'mission') {
      giveHint();
      return;
    }
    setHighlight([]);
    setHelpOffer(false);
    say('Watch my hand. Then you try.', { pose: 'point' });
    if (clock.current) clock.current.demo = true;
    setDemo({ ...m.demo, n: Date.now() });
  }, [giveHint, say]);
  useEffect(() => { playDemoRef.current = playDemo; }, [playDemo]);

  useEffect(() => {
    const t = setInterval(() => {
      const { view: v, speaking, kind: k } = live.current;
      if (v.phase !== 'mission' && v.phase !== 'chapter_end') return;
      if (speaking || drawerOpenRef.current || (v.phase === 'mission' && k !== 'mission')) {
        lastActivity.current = Date.now();
        return;
      }
      const idleFor = Date.now() - lastActivity.current;
      if (idleStage.current === 0 && idleFor > IDLE_HINT_MS) {
        idleStage.current = 1;
        lastActivity.current = Date.now();
        giveHint();
      } else if (idleStage.current === 1 && idleFor > IDLE_DEMO_MS && v.phase === 'mission') {
        idleStage.current = 2;
        lastActivity.current = Date.now();
        playDemo();
      }
    }, 400);
    return () => clearInterval(t);
  }, [giveHint, playDemo]);

  // The 3rd-wrong offer: Yes plays the ghost-hand demo, No leaves the student to it.
  const answerHelp = useCallback((yes) => {
    setHelpOffer(false);
    markActivity();
    if (yes) playDemo();
    else say('Okay! You\'ve got this. Say hint any time.', { pose: 'talk' });
  }, [markActivity, playDemo, say]);
  const helpOfferRef = useRef(false);
  useEffect(() => { helpOfferRef.current = helpOffer; }, [helpOffer]);

  // ---------- talking back: mic, tap chips, Ask Steve ----------
  const nextChapter = useCallback(() => {
    const v = live.current.view;
    if (v.phase !== 'chapter_end') return;
    if (v.helpEnd) { personalRef.current?.help?.back(); return; }
    const now = known();
    const next = chapterAfter(now, chapters, v.chapter, { replay: replay.current });
    if (next >= 0) { enterChapter(next); return; }
    setProgress((p) => mergeProgress(p, now, chapters));
    setView({ chapter: v.chapter, mission: v.mission, phase: 'topic_end' });
  }, [enterChapter, known, chapters]);
  // Which chapter "Next chapter" names. Another tab may finish it, or the whole topic, while this one waits here.
  const upNext = view.replay ? view.next : chapterAfter(progress, chapters, view.chapter);
  useEffect(() => {
    if (finished && view.phase === 'chapter_end' && !view.replay && !view.helpEnd) setView((v) => ({ chapter: v.chapter, mission: v.mission, phase: 'topic_end' }));
  }, [finished, view]);

  const handleIntent = useCallback((intent) => {
    const { view: v, mission: m, predict: pr } = live.current;
    markActivity();
    if (pr.pending && m.predict) {
      const yn = m.predict.chips.find((c) => words(c.label)[0] === intent || c.id === intent);
      if (yn) return choosePrediction(yn.id);
    }
    if (helpOfferRef.current && v.phase === 'mission' && (intent === 'yes' || intent === 'no')) return answerHelp(intent === 'yes');
    switch (intent) {
      case 'again': return say(voice.lastLine.current ?? m.steve.start, { pose: 'talk', repeat: true });
      case 'hint': return giveHint();
      case 'yes':
      case 'next':
        if (v.phase === 'chapter_end') return nextChapter();
        if (v.phase === 'topic_end') return say(`Tap "${check ? 'Check again' : hasTest ? 'Take the topic test' : 'Check yourself'}" when you're ready. Good luck!`, { pose: 'point' });
        if (intent === 'yes') return say(`Great! ${m.goal}`, { pose: 'point' });
        return say('Let\'s finish this one first. Here\'s a hint.', { pose: 'talk' }).then(giveHint);
      case 'no':
        if (v.phase === 'chapter_end') return say('No rush. Look around the scene, and say next when you\'re ready.', { pose: 'talk' });
        return say('Okay! Say hint any time you want a nudge.', { pose: 'talk' });
      default: return undefined;
    }
  }, [markActivity, choosePrediction, say, voice.lastLine, giveHint, nextChapter, answerHelp, check, hasTest]);

  // Anything that isn't a short reply goes to Ask Steve; his answer is spoken when it arrives.
  const chat = steve?.chats?.[chatKey(topic.id)];
  const awaitingReply = useRef(null);
  const askSteve = useCallback((text) => {
    if (!steve?.ask) return;
    awaitingReply.current = (chat?.messages?.length ?? 0) + 1;
    steve.ask(topic.id, text);
  }, [steve, topic.id, chat?.messages?.length]);
  useEffect(() => {
    if (awaitingReply.current == null || !chat) return;
    const last = chat.messages[chat.messages.length - 1];
    if (chat.messages.length > awaitingReply.current && last?.role === 'assistant') {
      awaitingReply.current = null;
      say(speakable(last.text), { pose: 'talk' });
    } else if (chat.error && !chat.thinking) {
      awaitingReply.current = null;
      say('My chat brain is resting right now, but I can still help here. Say hint for a nudge.', { pose: 'talk' });
    }
  }, [chat, say]);

  const onTranscript = useCallback((text) => {
    const { mission: m, predict: pr } = live.current;
    markActivity();
    if (pr.pending && m.predict) {
      const heard = words(text);
      const chip = m.predict.chips.find((c) => {
        const w = words(c.label);
        return w.length > 0 && w.every((x) => heard.includes(x));
      });
      if (chip) return choosePrediction(chip.id);
    }
    const intent = localIntent(text);
    if (intent) return handleIntent(intent);
    return askSteve(text);
  }, [markActivity, choosePrediction, handleIntent, askSteve]);
  const mic = useSpeechInput(onTranscript);

  // Any tap or key in the lesson counts as activity (resets the idle nudges).
  useEffect(() => {
    const el = rootRef.current;
    if (!el) return undefined;
    const on = () => markActivity();
    el.addEventListener('pointerdown', on, { passive: true });
    el.addEventListener('keydown', on);
    return () => {
      el.removeEventListener('pointerdown', on);
      el.removeEventListener('keydown', on);
    };
  }, [markActivity]);

  // ---------- Steve's pose ----------
  const [stevePoint, setStevePoint] = useState(-1);
  useEffect(() => {
    // Lean toward the highlighted element (it's almost always left of Steve on wide screens).
    const root = rootRef.current;
    const id = highlight[0];
    if (!root || !id) return;
    const el = root.querySelector(`[data-scene-id="${CSS.escape(id)}"]`);
    const me = root.querySelector('[data-scene-id="steve-stage-avatar"]');
    if (!el || !me) return;
    const a = el.getBoundingClientRect();
    const b = me.getBoundingClientRect();
    setStevePoint(a.left + a.width / 2 < b.left + b.width / 2 ? -1 : 1);
  }, [highlight]);
  // A result reaction (correct / wrong) wins; otherwise the calm neutral gesture for what he's doing.
  // Both come from reactionFor() in engine/reactions.js.
  const capPose = voice.caption?.pose;
  const calm = reactionFor('neutral', { gesture: voice.speaking ? (capPose ?? 'talk') : predict.pending ? 'think' : demo ? 'point' : 'idle' });
  const shown = reaction ?? calm;
  const poseKey = reaction ? `r${reaction.key}` : voice.caption?.id ?? 0;

  // ---------- render ----------
  const conceptsSoFar = progress.concepts;
  const chapterConcepts = conceptsSoFar.filter((c) => c.chapter === chapter.id);
  const SceneComponent = module.Component;
  const phase = view.phase;
  // Mission dots: problem-first theory missions only show once they are open.
  const tctx = theoryUi[view.chapter] ?? {};
  const dotMissions = detour ? chapter.missions : chapter.missions.filter((m) => m.gate !== 'theory' || tctx.theoryOpen);
  const here = Math.max(0, dotMissions.indexOf(mission));
  const missionDone = (i) => (phase !== 'mission' ? i <= here : i < here);
  // "Mission N" counts missions only (a story's panels or a worked example aren't numbered).
  const missionNo = dotMissions.filter((m) => stepKind(m) === 'mission').indexOf(mission) + 1;
  const isPlayer = PLAYER_KINDS.has(kind);
  const objective = !check && !detour ? plan?.objectives?.[view.chapter] ?? null : null;
  const canTeach = Boolean(plan) && kind === 'mission' && mission.challenge && !mission.extra && !detour && !tctx.theoryOpen
    && chapter.missions.some((m) => m.gate === 'theory');
  const STEP_LABEL = { worked: 'Worked example:', panels: 'Story:', summary: 'Recap:', drill: 'Drill:' };
  // Phase 8 vibrant theme: topic gradient band, washed canvas, chunky buttons (sceneTheme.css).
  const vibrant = isVibrant(topic.id);

  const predictChips = phase === 'mission' && predict.pending && mission.predict
    ? predictChipsOf(mission.predict).map((c) => ({ id: c.id, label: c.label, onClick: () => choosePrediction(c.id) }))
    : phase === 'mission' && choiceOffer
      ? choiceOffer.map((c) => ({ id: `choice-${c.id}`, label: c.label, onClick: () => pickChoice(c.id) }))
    : phase === 'mission' && helpOffer
      ? [{ id: 'help-yes', label: 'Yes', onClick: () => answerHelp(true) }, { id: 'help-no', label: 'No', onClick: () => answerHelp(false) }]
      : phase === 'why' && mission.why
        ? mission.why.chips.map((c) => ({ id: `why-${c.id}`, label: c.label, onClick: () => answerWhy(c.id) }))
      : phase === 'chapter_end'
      ? [view.helpEnd ? { id: 'help-back', label: 'Back to your lesson', onClick: nextChapter } : { id: 'next', label: `Next chapter: ${chapters[upNext]?.title}`, onClick: nextChapter }]
      : phase === 'mission' && canTeach
        ? [{ id: 'teach', label: 'Teach me first', onClick: () => openTheoryNow('Good call. Theory first, then back to the challenge.') }]
      : null;

  return (
    <MotionConfig reducedMotion="user" transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}>
    <div className={`scene-surface max-w-[1240px] mx-auto rounded-[28px] p-3 sm:p-5 ${vibrant ? 'scene-vibrant topic-wash' : 'bg-scene-canvas'} ${wide ? 'pb-10' : dockH ? '' : 'pb-48'}`}
      style={{ ...(vibrant ? topicVars(topic.id) : {}), ...(!wide && dockH ? { paddingBottom: dockH + 24 } : {}) }}
      data-testid="scene-lesson" data-theme={vibrant ? 'vibrant' : 'calm'} data-steve-layout={wide ? 'side' : 'dock'} data-chapter={chapter.id} data-mission={mission.id} data-phase={phase}
      data-approach={approach} data-support={support} data-step-kind={kind} data-detour={detour?.id ?? ''}>
      {/* Slim top bar (vibrant: the topic gradient band on top, the mission line on white below) */}
      <header className={`rounded-scene bg-scene-panel shadow-scene ${vibrant ? '' : 'px-3 sm:px-5 py-3'}`}>
        <div className={`flex flex-wrap items-center gap-x-3 gap-y-1.5 ${vibrant ? 'topic-band rounded-t-scene px-3 sm:px-5 py-3' : ''}`} data-testid="lesson-band">
          <Link to={`/subjects/${topic.subject_id}`} className={`tap-link inline-flex items-center ${vibrant ? 'text-white/90 hover:text-white' : 'text-scene-ink-soft hover:text-scene-ink'}`} aria-label={`Back to ${topic.subject_name}`}>
            <ChevronLeft className="h-5 w-5" />
          </Link>
          <h1 className={`font-bold truncate ${vibrant ? 'max-w-[24rem]' : 'max-w-[16rem]'} ${vibrant ? 'text-white text-lg sm:text-xl font-extrabold' : 'text-scene-ink'}`}>{topic.name}</h1>
          <div className="relative" ref={chapterMenuRef}>
            <button type="button" onClick={() => setChapterMenu((o) => !o)} data-testid="chapter-menu" aria-expanded={chapterMenu} aria-haspopup="menu"
              className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-sm text-scene-ink ${vibrant ? 'bg-white font-semibold shadow-sm hover:bg-white/90' : 'bg-scene-canvas hover:bg-scene-line/50'}`}>
              <span className="text-scene-ink-soft">Ch {view.chapter + 1}/{chapters.length}</span> {chapter.title} <ChevronDown className="h-4 w-4 text-scene-ink-soft" />
            </button>
            {chapterMenu && (
              <div role="menu" data-testid="chapter-menu-list" className="absolute z-50 mt-1 w-72 rounded-xl border border-scene-line bg-scene-panel shadow-xl p-1">
                {chapters.map((c, i) => {
                  const open = i <= (progress.maxChapter ?? 0) || finished;
                  const current = i === view.chapter && phase !== 'topic_end';
                  return (
                    <button key={c.id} type="button" role="menuitem" disabled={!open} aria-disabled={!open} aria-current={current ? 'true' : undefined}
                      data-testid={`chapter-item-${i}`} data-state={!open ? 'locked' : current ? 'current' : 'open'}
                      onClick={open ? () => pickChapter(i) : undefined}
                      className={`w-full flex items-center gap-1 text-left px-3 py-2 rounded-lg text-sm ${current ? 'bg-scene-accent/15 text-scene-ink cursor-default' : open ? 'text-scene-ink hover:bg-scene-canvas' : 'text-scene-ink opacity-40 cursor-not-allowed'}`}>
                      <span className="text-scene-ink-soft mr-1">{i + 1}.</span> <span className="flex-1">{c.title}</span>
                      {!open && <Lock className="h-3.5 w-3.5 text-scene-ink-soft" aria-label="Locked" />}
                      {current && <span className="text-[10px] font-semibold uppercase text-scene-accent-ink">Here</span>}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
          <div className="flex items-center gap-1.5" aria-label="Missions in this chapter" data-testid="mission-dots">
            {dotMissions.map((m, i) => (
              <span key={m.id} title={m.goal ?? m.title}
                className={`rounded-full transition-all ${vibrant
                  ? `h-3 ring-2 ring-white/70 ${i === here && phase === 'mission' ? 'w-8 bg-white' : missionDone(i) ? 'w-3 bg-white/85' : 'w-3 bg-white/25'}`
                  : `h-2.5 ${i === here && phase === 'mission' ? 'w-6 bg-scene-accent' : missionDone(i) ? 'w-2.5 bg-scene-accent/70' : 'w-2.5 bg-scene-line'}`}`} />
            ))}
          </div>
          <div className="ml-auto flex items-center gap-2">
            <span className={`relative inline-flex items-center gap-1 text-sm font-semibold text-scene-frontier-ink ${vibrant ? 'rounded-full bg-white px-2.5 py-0.5 font-extrabold shadow-sm' : ''}`} title="Lesson XP (just for fun: the topic test awards real XP)" data-testid="lesson-xp">
              <Star className={`h-4 w-4 ${vibrant ? 'text-scene-frontier' : ''}`} fill="currentColor" /> {progress.xp}
              {/* B3: the +XP pop rises from the counter itself, so it never covers the scene's buttons. */}
              <AnimatePresence>{burst && <XpPop key={burst.n} xp={burst.xp} />}</AnimatePresence>
            </span>
            {/* Phase 11: labelled, because the approach reason quotes the knowledge estimate (KT). */}
            <MasteryBadge state={mastery.state} score={mastery.mastery_score} tone="scene" prefix={personal ? 'Test score' : 'Best topic test'} />
            <Link to="?view=steps" title="Switch to the step-by-step cards" className={`hidden sm:inline-flex items-center gap-1 text-xs ${vibrant ? 'text-white font-semibold hover:underline' : 'text-scene-ink-soft hover:text-scene-ink'}`}>
              <LayoutList className="h-4 w-4" /> Cards
            </Link>
          </div>
        </div>
        {personal && !check && <ApproachBar personal={personal} current={approach} />}
        {check && (
          <p className="border-b border-scene-line/70 px-3 py-2.5 text-sm text-scene-ink sm:px-5" data-testid="check-bar">
            <b>Check yourself.</b> A few questions on each idea, on the live picture and without help. <Link to={`/topics/${topic.id}`} className="font-semibold text-scene-accent-ink underline underline-offset-2">Back to the lesson</Link>
          </p>
        )}
        {/* Phase 11: a CSS fade-in instead of an exit-then-enter swap, so the line is never blank
            between two missions (the swap could stall and leave an empty strip, e.g. entering a mini-lesson). */}
        <p key={`${mission.id}-${phase}`} data-testid="mission-line"
            className={`mission-line-in text-[15px] font-semibold text-scene-ink ${vibrant ? 'px-3 sm:px-5 py-2.5 sm:text-base' : 'mt-1.5'}`}>
            {phase === 'why' && mission.why
              ? <><span className="text-scene-accent-ink mr-1.5">Why?</span>{mission.why.prompt}</>
              : (phase === 'mission' || phase === 'celebrate') && isPlayer
              ? <><span className="text-scene-accent-ink mr-1.5">{STEP_LABEL[kind]}</span>{mission.title}</>
              : (phase === 'mission' || phase === 'celebrate') && detour
              ? <><span className="text-scene-accent-ink mr-1.5">{chapter.title} ·</span>{mission.goal}</>
              : phase === 'mission' || phase === 'celebrate'
              ? <><span className="text-scene-accent-ink mr-1.5">Mission {missionNo || here + 1}:</span>{mission.goal}</>
              : phase === 'chapter_end' ? <><span className="text-scene-accent-ink mr-1.5">Chapter complete.</span>Ready for the next one?</>
                : <><span className="text-scene-accent-ink mr-1.5">{check ? 'Check finished.' : 'Topic complete.'}</span>{check ? 'See what to do next.' : hasTest ? 'Time for the topic test.' : 'Now check yourself.'}</>}
        </p>
        {/* Phase 3: the chapter's one objective, from the approaches content (plan.objectives). */}
        {objective && (phase === 'mission' || phase === 'celebrate') && (
          <p data-testid="chapter-objective" className={`text-[13px] text-scene-ink-soft ${vibrant ? 'px-3 sm:px-5 pb-2' : 'mt-1'}`}>
            <span className="font-semibold text-scene-ink">Goal: </span>{objective}
          </p>
        )}
      </header>

      <div ref={rootRef} className="relative mt-3 grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[minmax(0,1fr)_17rem]">
        {/* Narrow screens: Steve docks at the bottom as a compact strip, never over the scene. */}
        <section ref={sceneAreaRef} onAnimationEnd={(e) => { if (e.target === e.currentTarget) e.currentTarget.classList.remove('scene-yay', 'scene-oops'); }}
          className={`relative rounded-scene min-h-[62vh] ${vibrant ? '' : 'bg-scene-panel shadow-scene p-4 sm:p-6'}`} data-testid="scene-area">
          {/* B1: concept labels live in this docked strip above the scene, never floating over it. */}
          {phase !== 'topic_end' && !check && (
            <div className={`mb-3 flex flex-wrap items-center gap-1.5 min-h-9 ${vibrant ? 'scene-card px-3 py-1.5' : ''}`} data-testid="concept-tray">
              <span className="text-[11px] font-bold uppercase tracking-wide text-scene-ink-soft mr-1">Concepts</span>
              {chapterConcepts.map((c) => (
                <motion.span key={c.label} layout initial={{ opacity: 0, scale: 0.8 }} animate={{ opacity: 1, scale: 1 }} data-testid="concept-chip"
                  className="inline-flex items-center gap-1 rounded-full border border-scene-accent/40 bg-scene-accent/10 px-2.5 py-0.5 text-xs font-semibold text-scene-accent-ink">
                  <Sparkles className="h-3 w-3" /> {c.label}
                </motion.span>
              ))}
              {chapterConcepts.length === 0 && <span className="text-xs text-scene-ink-soft">finish a mission to collect one</span>}
            </div>
          )}

          {detour && phase !== 'topic_end' && <MiniLessonBanner mc={detour.mc} index={view.mission} count={chapter.missions.length} />}
          {/* Story chapters keep the story in view on every mission (character, situation, goal). */}
          {kind === 'mission' && !detour && phase !== 'topic_end' && phase !== 'chapter_end' && (chapter.story
            ? <StoryStrip story={chapter.story} frame={mission.frame} goal={mission.goal} />
            : mission.frame && <StoryFrame text={mission.frame} />)}
          {phase === 'mission' && kind === 'worked' && (
            <WorkedPlayer key={`${chapter.id}:${mission.id}`} step={mission} apply={applyAuto} say={say} setHighlight={setHighlight} onDone={finishStep} />
          )}
          {phase === 'mission' && kind === 'summary' && (
            <RecapSummary key={`${chapter.id}:${mission.id}`} step={mission} apply={applyAuto} say={say} onDone={finishStep} span={stepSpan(chapter, mission, 'summary')} />
          )}
          {phase === 'mission' && kind === 'drill' && (
            <DrillCard key={`${chapter.id}:${mission.id}`} step={mission} apply={applyAuto} say={say} onDone={finishStep}
              span={stepSpan(chapter, mission, 'drill')} carry={drillCarry(chapter, mission, drillSaved)}
              saved={drillSaved[mission.id]} onSave={(st) => { drillMisses.current[mission.id] = st.misses; setDrillSaved((d) => ({ ...d, [mission.id]: st })); }}
              onMiss={(id) => fireMisconception(id, mission)}
              onAnswer={(right) => { if (clock.current) { clock.current.touched = true; if (!right) clock.current.wrong += 1; } }} />
          )}

          {phase === 'topic_end' ? (
            <TopicRecap vibrant={vibrant} topic={topic} chapters={chapters} concepts={conceptsSoFar} xp={progress.xp} hasTest={hasTest} onReplay={(i) => enterChapter(i, { fresh: true })}
              practice={practiceFor(approach, chapters, hasTest)} onPractice={(i, o) => enterChapter(i, o)}
              check={check} canCheck={Boolean(personal?.canCheck)} saved={personal?.saved} />
          ) : (
            <AnimatePresence mode="wait" initial={false}>
              <motion.div key={`${chapter.id}:${spec.kind}`} initial={{ opacity: 0, x: 30 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -30 }} transition={{ duration: 0.25 }}
                className={phase === 'mission' && kind === 'drill' ? 'drill-mode' : undefined} data-drill={phase === 'mission' && kind === 'drill' ? 'true' : undefined}>
                <SceneComponent state={sceneState} derived={derived} dispatch={dispatch} config={spec.config ?? {}} />
              </motion.div>
            </AnimatePresence>
          )}

          {/* Story chapters open with narrated panels laid over the scene. */}
          {phase === 'mission' && kind === 'panels' && (
            <StoryPanels key={`${chapter.id}:${mission.id}`} step={mission} apply={applyAuto} say={say} onDone={finishStep} />
          )}

          {/* Waiting on a prediction: the scene stays visible but locked until a chip is picked. */}
          {phase === 'mission' && predict.pending && (
            <button type="button" data-testid="predict-veil" aria-label="Make a prediction first" onClick={() => dispatch({ type: 'locked' })}
              className="absolute inset-0 z-10 rounded-scene bg-scene-canvas/45 backdrop-blur-[1px] cursor-help flex items-start justify-center pt-6">
              <span className="rounded-full border border-scene-frontier bg-scene-frontier-fill px-4 py-1.5 text-sm font-bold text-scene-frontier-ink shadow-scene">Predict first: pick a chip next to Steve</span>
            </button>
          )}

          {phase === 'chapter_end' && (
            <motion.div data-testid="chapter-end" initial={{ opacity: 0 }} animate={{ opacity: 1 }}
              className="absolute inset-0 z-20 rounded-scene bg-scene-canvas/90 backdrop-blur-sm p-5 sm:p-8 flex flex-col">
              <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-scene-accent-ink"><PartyPopper className="h-4 w-4" /> Chapter {view.chapter + 1} complete</p>
              <h2 className="mt-1 text-2xl font-bold text-scene-ink">{chapter.title}</h2>
              <p className="mt-4 text-sm text-scene-ink-soft">Concepts you've discovered so far</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {conceptsSoFar.map((c, i) => (
                  <motion.span key={`${c.chapter}-${c.label}`} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.06 }}
                    className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-semibold ${c.chapter === chapter.id ? 'bg-scene-accent text-scene-on-accent' : 'border border-scene-accent/40 bg-scene-accent/10 text-scene-accent-ink'}`}>
                    <Sparkles className="h-3.5 w-3.5" /> {c.label}
                  </motion.span>
                ))}
              </div>
              {!check && !finished && !view.helpEnd && (
                <p className="mt-4 text-sm text-scene-ink" data-testid="chapters-left"><b>Still to do in this topic:</b> {chaptersLeft(progress, chapters).map((c) => c.title).join(', ')}</p>
              )}
              <div className="mt-auto pt-6">
                {view.helpEnd ? (
                  <button type="button" data-scene-id="next-chapter" data-testid="help-back-end" onClick={nextChapter}
                    className="scene-primary inline-flex items-center gap-2 px-6 py-3 rounded-full bg-scene-accent text-scene-on-accent font-semibold hover:bg-scene-accent/90">
                    Back to your lesson <ArrowRight className="h-4 w-4" />
                  </button>
                ) : (
                  <button type="button" data-scene-id="next-chapter" data-testid="next-chapter" onClick={nextChapter}
                    className="scene-primary inline-flex items-center gap-2 px-6 py-3 rounded-full bg-scene-accent text-scene-on-accent font-semibold hover:bg-scene-accent/90">
                    Next chapter: {chapters[upNext]?.title} <ArrowRight className="h-4 w-4" />
                  </button>
                )}
              </div>
            </motion.div>
          )}
        </section>

        <SteveStage layout={wide ? 'side' : 'dock'} reaction={shown} poseKey={poseKey} towards={stevePoint} caption={voice.caption} speaking={voice.speaking}
          settings={settings} onSettings={(patch) => { updateSettings(patch); if (patch.muted) cancelSpeech(); }}
          mic={mic} chips={predictChips} chipsLabel={phase === 'chapter_end' ? 'Keep going' : phase === 'why' ? 'Why?' : choiceOffer && !predict.pending ? 'How do you want to go on?' : helpOffer && !predict.pending ? 'Want me to show you?' : canTeach && !predict.pending ? 'Stuck?' : 'Your prediction'}
          quickChips={QUICK} onQuick={handleIntent} onAsk={() => setDrawerOpen(true)} onDockHeight={setDockH} />

        <SceneOverlay rootRef={rootRef} highlight={highlight} demo={demo} onDemoDone={() => setDemo(null)} />
      </div>

      {chat?.thinking && <p className="mt-2 text-xs text-scene-ink-soft" data-testid="ask-note">Steve is thinking about your question…</p>}
      {drawerOpen && <SteveDrawer topic={topic} onClose={() => setDrawerOpen(false)} />}
    </div>
    </MotionConfig>
  );
}

/**
 * Where a summary or drill step sits among the chapter's steps of the same kind (a recap that walks
 * through several scenes): { before, total, part, parts } in ms (summary) or questions (drill).
 */
function stepSpan(chapter, mission, kind) {
  const same = chapter.missions.filter((m) => stepKind(m) === kind);
  const size = (m) => (kind === 'summary' ? m.slides.reduce((n, x) => n + x.ms, 0) : m.questions.length);
  const i = same.indexOf(mission);
  return { before: same.slice(0, i).reduce((n, m) => n + size(m), 0), total: same.reduce((n, m) => n + size(m), 0), part: i, parts: same.length };
}
/** A drill step picks up the streak and score of the drill steps before it in the chapter. */
function drillCarry(chapter, mission, saved) {
  const prev = chapter.missions.slice(0, chapter.missions.indexOf(mission)).filter((m) => stepKind(m) === 'drill');
  const last = prev.length ? saved[prev[prev.length - 1].id] : null;
  return { streak: last?.streak ?? 0, best: last?.best ?? 0, right: prev.reduce((n, m) => n + (saved[m.id]?.right ?? 0), 0) };
}

function XpPop({ xp }) {
  return (
    <span className="pointer-events-none absolute left-1/2 top-full z-30" data-testid="xp-pop" aria-hidden>
      {Array.from({ length: 8 }, (_, i) => {
        const a = (i / 8) * Math.PI * 2;
        return (
          <motion.span key={i} className="absolute h-1.5 w-1.5 rounded-full" style={{ background: CONFETTI[i % CONFETTI.length] }}
            initial={{ x: 0, y: 0, opacity: 0.9 }} animate={{ x: Math.cos(a) * 26, y: Math.sin(a) * 16 - 10, opacity: 0 }}
            transition={{ duration: 0.8, ease: [0.22, 1, 0.36, 1] }} />
        );
      })}
      <motion.span initial={{ y: 4, opacity: 0, scale: 0.7 }} animate={{ y: [4, -2, -2, -10], opacity: [0, 1, 1, 0], scale: 1 }} exit={{ opacity: 0 }}
        transition={{ duration: 1.6, times: [0, 0.15, 0.75, 1] }}
        className="absolute -translate-x-1/2 mt-1 whitespace-nowrap rounded-full bg-scene-frontier px-2 py-0.5 text-sm font-black text-scene-on-bright shadow-md">
        +{xp} XP
      </motion.span>
    </span>
  );
}

// B6: the light completion screen after a topic's last mission: XP earned, the concepts as chips,
// "Take the visual test" and "Replay", and a small confetti burst (stilled by reduced motion).
function RecapConfetti() {
  const reduce = useReducedMotion();
  if (reduce) return null;
  return (
    <div className="pointer-events-none absolute inset-x-0 top-0 h-40 overflow-hidden" aria-hidden data-testid="recap-confetti">
      {Array.from({ length: 22 }, (_, i) => (
        <motion.span key={i} className="absolute top-0 h-2 w-2 rounded-[3px]" style={{ left: `${4 + ((i * 37) % 92)}%`, background: CONFETTI[i % CONFETTI.length] }}
          initial={{ y: -12, opacity: 0, rotate: 0 }} animate={{ y: 90 + (i % 5) * 14, opacity: [0, 1, 1, 0], rotate: (i % 2 ? 1 : -1) * 160 }}
          transition={{ duration: 1.6 + (i % 4) * 0.2, delay: (i % 6) * 0.05, ease: 'easeOut' }} />
      ))}
    </div>
  );
}

/**
 * Phase 11 E: practice before the visual test, by approach (discovery and story: none).
 *   recap_drill: the topic's drill; problem_first: each chapter's extra challenge;
 *   worked_example: a guided review, replaying each chapter's worked example.
 * Also says in which order the visual test will come (the server orders it the same way).
 */
function practiceFor(approach, chapters, hasTest) {
  if (approach === 'recap_drill') {
    const i = chapters.findIndex((c) => c.missions.some((m) => m.kind === 'drill'));
    return i < 0 ? null : { title: 'Practise with the drill', note: null, items: [{ id: 'drill', label: 'Run the drill again', go: [i, { fresh: true }] }] };
  }
  if (approach === 'problem_first') {
    return { title: 'Practise with the extra challenges', note: hasTest ? 'Your topic test starts with the hardest questions.' : null,
      items: chapters.map((c, i) => ({ c, i, at: c.missions.findIndex((m) => m.extra) })).filter((x) => x.at >= 0)
        .map(({ c, i, at }) => ({ id: c.id, label: c.missions[at].goal, go: [i, { mission: at }] })) };
  }
  if (approach === 'worked_example') {
    return { title: 'Guided review: replay the worked examples', note: hasTest ? 'Your topic test starts with the easiest questions.' : null,
      items: chapters.map((c, i) => ({ id: c.id, label: c.missions.find((m) => m.kind === 'worked')?.title ?? c.title, go: [i, { fresh: true }] })) };
  }
  return null;
}

function PracticeCard({ practice, onPractice, topicId, hasTest }) {
  return (
    <div className="relative mt-6 rounded-2xl border-2 border-scene-frontier bg-scene-frontier-fill p-4" data-testid="practice">
      <p className="text-sm font-extrabold text-scene-frontier-ink">{hasTest ? 'Before the test · ' : ''}{practice.title}</p>
      {practice.note && <p className="mt-0.5 text-xs font-semibold text-scene-ink" data-testid="test-order-note">{practice.note}</p>}
      <div className="mt-3 flex flex-wrap gap-2">
        {practice.items.map((x) => (
          <button key={x.id} type="button" onClick={() => onPractice(...x.go)} data-testid={`practice-${x.id}`}
            className="scene-tool tone-amber inline-flex items-center gap-1.5 rounded-full border-2 border-scene-frontier/60 px-3.5 py-1.5 text-left text-sm font-semibold text-scene-ink">
            <RotateCcw className="h-4 w-4 shrink-0" /> {x.label}
          </button>
        ))}
        {/* Phase 12: the student's top video pick for this topic */}
        <WatchOption topicId={topicId} />
      </div>
    </div>
  );
}

function TopicRecap({ vibrant, topic, chapters, concepts, xp, hasTest, onReplay, practice = null, onPractice, check = false, canCheck = false, saved = null }) {
  if (check) {
    return (
      <div data-testid="topic-end" data-check="true" className={`relative ${vibrant ? 'scene-card edge-result p-5 sm:p-8' : 'p-1 sm:p-3'}`}>
        <h2 className="text-2xl font-extrabold text-scene-ink sm:text-3xl">Check finished: {topic.name}</h2>
        <NextSteps topicId={topic.id} after={saved} tone="scene" />
        <button type="button" onClick={() => onReplay(0)} data-testid="recap-replay"
          className="scene-tool tone-topic mt-6 inline-flex items-center justify-center gap-2 rounded-full border-2 border-scene-line px-6 py-3 font-semibold text-scene-ink">
          <RotateCcw className="h-4 w-4" /> Check again
        </button>
      </div>
    );
  }
  return (
    <div data-testid="topic-end" className={`relative ${vibrant ? 'scene-card edge-result p-5 sm:p-8' : 'p-1 sm:p-3'}`}>
      <RecapConfetti />
      <p className="relative flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-scene-accent-ink"><PartyPopper className="h-4 w-4" /> Topic complete</p>
      <h2 className="relative mt-1 text-2xl sm:text-3xl font-extrabold text-scene-ink">You worked through {topic.name}</h2>

      <div className="relative mt-5 flex flex-wrap items-end gap-x-8 gap-y-3">
        <p className="flex items-end gap-2">
          <b className="topic-num" data-testid="recap-xp">+{xp}</b>
          <span className="pb-1 text-xs font-bold uppercase tracking-wide text-scene-ink-soft">lesson XP earned</span>
        </p>
        <p className="flex items-end gap-2">
          <b className="topic-num">{concepts.filter((x) => chapters.some((c) => c.id === x.chapter)).length}</b>
          <span className="pb-1 text-xs font-bold uppercase tracking-wide text-scene-ink-soft">concept{concepts.length === 1 ? '' : 's'} learned</span>
        </p>
      </div>

      <div className="relative mt-5 space-y-3" data-testid="recap-concepts">
        {chapters.map((c, i) => {
          const mine = concepts.filter((x) => x.chapter === c.id);
          // A chapter that teaches no concepts of its own (a drill) isn't listed.
          if (c.concepts && c.concepts.length === 0) return null;
          return (
            <div key={c.id}>
              <p className="text-xs font-bold uppercase tracking-wide text-scene-ink-soft">{i + 1}. {c.title}</p>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {mine.map((x, j) => (
                  <motion.span key={x.label} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.15 + (i * 3 + j) * 0.05 }}
                    className="inline-flex items-center gap-1 rounded-full bg-scene-accent px-3 py-1 text-sm font-bold text-scene-on-accent">
                    <Sparkles className="h-3.5 w-3.5" /> {x.label}
                  </motion.span>
                ))}
                {mine.length === 0 && <span className="text-xs text-scene-ink-soft">no concepts collected in this chapter yet</span>}
              </div>
            </div>
          );
        })}
      </div>

      {/* Discovery and story have no practice, so their box only offers the video. */}
      <PracticeCard practice={practice && practice.items.length > 0 ? practice : { title: 'Watch a video', note: null, items: [] }}
        onPractice={onPractice} topicId={topic.id} hasTest={hasTest} />
      {canCheck && <NextSteps topicId={topic.id} after={saved} tone="scene" />}

      <div className="relative mt-7 flex flex-col sm:flex-row flex-wrap gap-3">
        {hasTest && (
          <Link to={`/assessments/topic/${topic.id}?pool=visual`} data-testid="take-visual-test"
            className="scene-primary inline-flex items-center justify-center gap-2 px-6 py-3 rounded-full bg-scene-accent text-scene-on-accent font-semibold hover:bg-scene-accent/90">
            <ListChecks className="h-5 w-5" /> Take the topic test <ArrowRight className="h-4 w-4" />
          </Link>
        )}
        {!hasTest && canCheck && (
          <Link to={`/topics/${topic.id}?check=1`} data-testid="take-check"
            className="scene-primary inline-flex items-center justify-center gap-2 px-6 py-3 rounded-full bg-scene-accent text-scene-on-accent font-semibold hover:bg-scene-accent/90">
            <ListChecks className="h-5 w-5" /> Check yourself <ArrowRight className="h-4 w-4" />
          </Link>
        )}
        <button type="button" onClick={() => onReplay(0)} data-testid="recap-replay"
          className="scene-tool tone-topic inline-flex items-center justify-center gap-2 px-6 py-3 rounded-full border-2 border-scene-line text-scene-ink font-semibold">
          <RotateCcw className="h-4 w-4" /> Replay
        </button>
      </div>
    </div>
  );
}
