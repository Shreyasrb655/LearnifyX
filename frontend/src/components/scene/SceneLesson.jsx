import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router';
import { AnimatePresence, MotionConfig, motion, useReducedMotion } from 'framer-motion';
import { ArrowRight, ChevronDown, ChevronLeft, LayoutList, ListChecks, Lock, PartyPopper, RotateCcw, Sparkles, Star } from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import { useSteve, chatKey } from '../steve/steveContext';
import SteveChatPanel from '../steve/SteveChatPanel';
import { MasteryBadge } from '../assessment/MasteryBadge';
import { SCENES } from './scenes/registry';
import { usableChapters } from './engine/usableChapters';
import { evaluate } from './engine/conditions';
import { loadSceneProgress, saveSceneProgress } from './engine/sceneProgress';
import { useSteveVoice } from './engine/useSteveVoice';
import { useMediaQuery } from './engine/useMediaQuery';
import SceneOverlay from './engine/SceneOverlay';
import SteveStage from './engine/SteveStage';
import { useVoiceSettings } from './voice/voiceSettings';
import { localIntent, useSpeechInput } from './voice/speechInput';
import { cancelSpeech } from './voice/voice';
import { isVibrant, topicVars } from './topicTheme';
import { CONFETTI } from './scenes/sceneColors';
import { CHEER_UPS, classifyMove, nextCheerUp, reactionFor } from './engine/reactions';

// The scene lesson: a topic is a list of chapters; each chapter is one interactive scene and 3-5
// missions (discover -> apply -> twist -> predict). A mission is done when its success condition holds
// on the scene's state; Steve speaks every intro, narrates moves, nudges wrong ones, hints when the
// student goes quiet and finally shows them with a ghost hand. XP here is cosmetic: mastery and real
// XP only move in the topic test (the visual test at the end is a real, server-graded topic test).

const XP_PER_MISSION = 10;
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

export default function SceneLesson({ topic, lesson, mastery, test }) {
  const chapters = useMemo(() => usableChapters(lesson.scene), [lesson.scene]);
  const reduceMotion = useReducedMotion();
  const { user } = useAuth();
  const steve = useSteve();
  const [settings, updateSettings] = useVoiceSettings(user?.id);
  const voice = useSteveVoice(settings);
  const settingsRef = useRef(settings);
  useEffect(() => { settingsRef.current = settings; }, [settings]);
  const { say } = voice;

  // ---------- progress + where we are ----------
  const [progress, setProgress] = useState(() => {
    const p = loadSceneProgress(topic.id, chapters);
    return { ...p, maxChapter: Math.max(p.maxChapter ?? 0, p.chapter) };
  });
  useEffect(() => saveSceneProgress(topic.id, progress), [topic.id, progress]);
  // Resume at the start of the saved chapter (a chapter's scene state isn't saved, so its missions replay).
  const [view, setView] = useState(() => ({ chapter: progress.chapter, mission: 0, phase: progress.finished ? 'topic_end' : 'mission' }));
  const chapter = chapters[view.chapter];
  const mission = chapter.missions[Math.min(view.mission, chapter.missions.length - 1)];
  const module = SCENES[chapter.scene.kind];

  const [sceneState, setSceneState] = useState(() => module.init(chapter.scene.config ?? {}));
  const derived = useMemo(() => module.derive(sceneState), [module, sceneState]);
  const [predict, setPredict] = useState({ pending: false, guess: null });
  const [highlight, setHighlight] = useState([]);
  const [demo, setDemo] = useState(null);
  const [burst, setBurst] = useState(null);
  // Phase 9: Steve's reaction to the last judged move. Pose, mood, bubble and voice all come from
  // reactionFor(result) in engine/reactions.js, never from a scene.
  const [reaction, setReaction] = useState(null);
  const [helpOffer, setHelpOffer] = useState(false);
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
  }, []);
  // Docked Steve strip on narrow screens (< 1024px, Tailwind's lg).
  const wide = useMediaQuery('(min-width: 1024px)');
  // B2: the docked Steve strip reports its height so the page can pad by exactly that much.
  const [dockH, setDockH] = useState(0);
  // Where each visited chapter was left this session (scene state + mission), so hopping chapters
  // from the menu never throws away mission progress.
  const chapterSnaps = useRef({});

  // Latest values for async handlers and timers.
  const live = useRef({ view, chapter, mission, module, predict, speaking: false });
  useLayoutEffect(() => {
    live.current = { view, chapter, mission, module, predict, speaking: voice.speaking };
  });
  const sceneRef = useRef(sceneState);
  const runToken = useRef(0);

  // While this page is open, Steve lives in it (the floating companion hides).
  const setEmbedded = steve?.setEmbedded;
  useEffect(() => {
    setEmbedded?.(true);
    return () => {
      setEmbedded?.(false);
      cancelSpeech();
    };
  }, [setEmbedded]);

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

  /** Remember where the current chapter is, so coming back to it resumes there. */
  const snapshotChapter = useCallback(() => {
    const { view: v, chapter: ch } = live.current;
    if (!ch || v.phase === 'topic_end') return;
    const done = v.phase === 'chapter_end' || (v.phase === 'celebrate' && v.mission + 1 >= ch.missions.length);
    const mission = v.phase === 'celebrate' ? v.mission + 1 : v.mission;
    const state = v.phase === 'celebrate' && !done ? clearedFor(live.current.module, sceneRef.current) : sceneRef.current;
    chapterSnaps.current[v.chapter] = { state, mission: Math.min(mission, ch.missions.length - 1), done };
  }, []);

  // fresh: start the chapter over (Replay on the recap). Otherwise resume its snapshot if there is one.
  const enterChapter = useCallback((i, { fresh = false } = {}) => {
    runToken.current += 1;
    cancelSpeech();
    clearTimeout(liveTimer.current);
    liveBase.current = null;
    snapshotChapter();
    const ch = chapters[i];
    const snap = fresh ? null : chapterSnaps.current[i];
    const s = snap ? snap.state : SCENES[ch.scene.kind].init(ch.scene.config ?? {});
    sceneRef.current = s;
    setSceneState(s);
    setPredict({ pending: false, guess: null });
    setHighlight([]);
    setDemo(null);
    setReaction(null);
    resetStreak();
    introduced.current = null;
    const last = i + 1 >= chapters.length;
    setView(snap?.done
      ? { chapter: i, mission: ch.missions.length - 1, phase: last ? 'topic_end' : 'chapter_end' }
      : { chapter: i, mission: snap?.mission ?? 0, phase: 'mission' });
    // Never lowers how far the student got: the saved resume point only moves forward.
    setProgress((p) => ({ ...p, chapter: Math.max(p.chapter ?? 0, i), maxChapter: Math.max(p.maxChapter ?? 0, i) }));
    setChapterMenu(false);
    markActivity();
  }, [chapters, markActivity, snapshotChapter, resetStreak]);

  /** Chapter menu pick: locked chapters and the current one do nothing. */
  const pickChapter = useCallback((i) => {
    const open = i <= (progress.maxChapter ?? 0) || progress.finished;
    if (!open) return;
    setChapterMenu(false);
    if (i === live.current.view.chapter && live.current.view.phase !== 'topic_end') return;
    enterChapter(i);
  }, [progress.maxChapter, progress.finished, enterChapter]);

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
  useEffect(() => {
    if (view.phase !== 'mission' || introduced.current === introKey) return undefined;
    const m = mission;
    markActivity();
    // Marked inside the timer: StrictMode's mount-unmount-mount clears the first timer, so marking
    // earlier would skip the intro altogether.
    const t = setTimeout(() => {
      if (introduced.current === introKey) return;
      introduced.current = introKey;
      resetStreak();
      if (m.on_start) {
        const r = live.current.module.reduce(sceneRef.current, m.on_start);
        sceneRef.current = r.state;
        setSceneState(r.state);
      }
      if (m.predict) {
        setPredict({ pending: true, guess: null });
        setHighlight(['predict-chips']);
        say(m.predict.prompt, { pose: 'think' });
      } else {
        setPredict({ pending: false, guess: null });
        setHighlight(m.highlight ?? []);
        say(m.steve.start, { pose: m.highlight?.length ? 'point' : 'talk' });
      }
    }, reduceMotion ? 0 : 350);
    return () => clearTimeout(t);
  }, [introKey, view.phase, mission, markActivity, say, reduceMotion, resetStreak]);

  const choosePrediction = useCallback((chipId) => {
    const m = live.current.mission;
    if (!m.predict || !live.current.predict.pending) return;
    const chip = m.predict.chips.find((c) => c.id === chipId);
    markActivity();
    setPredict({ pending: false, guess: chipId });
    setHighlight(m.highlight ?? []);
    say(`${chip.label}. Locked in! ${m.steve.start}`, { pose: m.highlight?.length ? 'point' : 'talk' });
  }, [markActivity, say]);

  // ---------- mission complete ----------
  // Only the success line is spoken: the move's own narration would restate the same fact right before it.
  const completeMission = useCallback(async () => {
    const { view: v, chapter: ch, mission: m, predict: pr } = live.current;
    const token = ++runToken.current;
    setView((x) => ({ ...x, phase: 'celebrate' }));
    setHighlight([]);
    setDemo(null);
    resetStreak();
    // CORRECT = CELEBRATE: arms-up jump + confetti (Steve), mint glow (scene), +XP pop (mission landed).
    const r = react('correct', { finale: true });
    if (r.effects.xp) setBurst({ n: Date.now(), xp: XP_PER_MISSION, label: m.concept_reveal ?? null });
    setProgress((p) => {
      const fresh = !p.done.includes(m.id);
      const hasConcept = m.concept_reveal && p.concepts.some((c) => c.chapter === ch.id && c.label === m.concept_reveal);
      return {
        ...p,
        done: fresh ? [...p.done, m.id] : p.done,
        xp: p.xp + (fresh ? XP_PER_MISSION : 0),
        concepts: m.concept_reveal && !hasConcept ? [...p.concepts, { chapter: ch.id, label: m.concept_reveal }] : p.concepts,
      };
    });
    let pre = '';
    if (m.predict && pr.guess) {
      const ans = m.predict.chips.find((c) => c.id === m.predict.answer)?.label;
      const got = m.predict.chips.find((c) => c.id === pr.guess)?.label;
      pre = pr.guess === m.predict.answer ? `You called it: ${ans}! ` : `You guessed ${got}, but it's ${ans}. That's the surprise here. `;
    }
    await sayAs(r, `${pre}${m.steve.success}`);
    if (token !== runToken.current) return;
    await sleep(reduceMotion ? 50 : 450);
    if (token !== runToken.current) return;

    if (v.mission + 1 < ch.missions.length) {
      // New mission: drop the last one's highlights and scene selections; concept labels stay.
      clearTimeout(liveTimer.current);
      liveBase.current = null;
      const cleared = clearedFor(live.current.module, sceneRef.current);
      if (cleared !== sceneRef.current) {
        sceneRef.current = cleared;
        setSceneState(cleared);
      }
      setHighlight([]);
      setDemo(null);
      setView({ chapter: v.chapter, mission: v.mission + 1, phase: 'mission' });
      return;
    }
    if (v.chapter + 1 < chapters.length) {
      setView({ chapter: v.chapter, mission: v.mission, phase: 'chapter_end' });
      setProgress((p) => ({ ...p, maxChapter: Math.max(p.maxChapter ?? 0, v.chapter + 1) }));
      const next = chapters[v.chapter + 1];
      sayAs(react('correct'), `Chapter ${v.chapter + 1} done! Look at what you found. Ready for ${next.title}? Say yes, or tap Next chapter.`);
      return;
    }
    setView({ chapter: v.chapter, mission: v.mission, phase: 'topic_end' });
    setProgress((p) => ({ ...p, finished: true }));
    sayAs(react('correct'), `That's all of ${topic.name}! Here's everything you discovered. When you're ready, the visual test checks it for real and updates your mastery.`);
  }, [chapters, sayAs, react, resetStreak, topic.name, reduceMotion]);

  // ---------- wrong move ----------
  // WRONG = ENCOURAGE, with help that grows on repeated mistakes in the same mission:
  //   1st: the scene's correction line; 2nd: Steve leans in and points, and says the hint;
  //   3rd+: he offers the ghost-hand demo with Yes / No chips.
  const lastWrong = useRef(0);
  const wrongMove = useCallback((line, hl) => {
    const m = live.current.mission;
    lastWrong.current = Date.now();
    wrongStreak.current += 1;
    const r = react('wrong', { streak: wrongStreak.current });
    const ci = nextCheerUp(lastCheer.current);
    lastCheer.current = ci;
    const cheer = CHEER_UPS[ci];
    const correction = line ?? m.steve.wrong ?? `Not quite. ${m.goal}`;
    const hintTarget = [targetOf(m)].filter(Boolean);
    if (r.help === 'offer-demo' && m.demo) {
      setHighlight(hintTarget);
      setHelpOffer(true);
      sayAs(r, `${cheer} Want me to show you?`);
      return;
    }
    if (r.help === 'hint' || r.help === 'offer-demo') {
      setHighlight(hintTarget.length ? hintTarget : hl ?? []);
      sayAs(r, `${cheer} ${m.steve.hint ?? correction}`);
      return;
    }
    setHighlight(hl?.length ? hl : hintTarget);
    sayAs(r, `${cheer} ${correction}`);
  }, [react, sayAs]);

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
    const success = evaluate(m.success, N);
    const w = !success && !reject ? (m.wrong ?? []).find((x) => evaluate(x.when, N)) : null;
    const result = classifyMove({ success, reject, wrongHit: Boolean(w), ok });
    if (result === 'correct' && success) {
      completeMission();
      return;
    }
    if (result === 'wrong') {
      const why = reject ?? w;
      wrongMove(why.line, why.highlight);
      return;
    }
    const line = m.narrate?.[action.type] ?? mod.narrate(action, P, N);
    if (result === 'correct') {
      goodMove(line ?? 'Yes, that one!');
      return;
    }
    if (line) say(line, { minor: true, pose: 'talk' });
  }, [full, wrongMove, goodMove, completeMission, say]);

  const liveReject = useRef(null);
  const liveOk = useRef(false);
  const lastLockNudge = useRef(0);
  useEffect(() => () => clearTimeout(liveTimer.current), []);

  const dispatch = useCallback((action) => {
    const { view: v, module: mod, predict: pr } = live.current;
    const auto = Boolean(action.auto);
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
    const prev = sceneRef.current;
    const { state: next, reject, ok } = mod.reduce(prev, action);
    sceneRef.current = next;
    if (next !== prev) setSceneState(next);
    // After the mission is done (celebrating, chapter end) the scene stays playable, without judging.
    if (v.phase !== 'mission') return;
    if (action.live) {
      if (!liveBase.current) liveBase.current = prev;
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
  }, [markActivity, say, settle]);

  // ---------- hints, idle nudges, ghost-hand demo ----------
  const giveHint = useCallback(() => {
    const { mission: m, predict: pr, view: v } = live.current;
    if (v.phase === 'chapter_end') {
      say('Say yes, or tap Next chapter, when you want to keep going.', { pose: 'point' });
      setHighlight(['next-chapter']);
      return;
    }
    if (v.phase !== 'mission') return;
    if (pr.pending) {
      setHighlight(['predict-chips']);
      say('Take a guess. There\'s no penalty, it just makes the answer stick. Tap a chip.', { pose: 'think' });
      return;
    }
    const target = targetOf(m);
    setHighlight([target].filter(Boolean));
    say(m.steve.hint ?? m.steve.progress ?? `Here's where to start: ${m.goal}`, { pose: 'point' });
  }, [say]);

  const playDemo = useCallback(() => {
    const { mission: m, predict: pr, view: v } = live.current;
    if (v.phase !== 'mission' || pr.pending || !m.demo) {
      giveHint();
      return;
    }
    setHighlight([]);
    setHelpOffer(false);
    say('Watch my hand. Then you try.', { pose: 'point' });
    setDemo({ ...m.demo, n: Date.now() });
  }, [giveHint, say]);

  useEffect(() => {
    const t = setInterval(() => {
      const { view: v, speaking } = live.current;
      if (v.phase !== 'mission' && v.phase !== 'chapter_end') return;
      if (speaking || drawerOpenRef.current) {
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
    if (v.chapter + 1 < chapters.length) enterChapter(v.chapter + 1);
  }, [chapters.length, enterChapter]);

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
        if (v.phase === 'topic_end') return say('Tap "Take the visual test" when you\'re ready. Good luck!', { pose: 'point' });
        if (intent === 'yes') return say(`Great! ${m.goal}`, { pose: 'point' });
        return say('Let\'s finish this one first. Here\'s a hint.', { pose: 'talk' }).then(giveHint);
      case 'no':
        if (v.phase === 'chapter_end') return say('No rush. Look around the scene, and say next when you\'re ready.', { pose: 'talk' });
        return say('Okay! Say hint any time you want a nudge.', { pose: 'talk' });
      default: return undefined;
    }
  }, [markActivity, choosePrediction, say, voice.lastLine, giveHint, nextChapter, answerHelp]);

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
  const missionDone = (i) => (phase !== 'mission' ? i <= view.mission : i < view.mission);
  const visualCount = test.visual_question_count ?? 0;
  // Phase 8 vibrant theme: topic gradient band, washed canvas, chunky buttons (sceneTheme.css).
  const vibrant = isVibrant(topic.id);

  const predictChips = phase === 'mission' && predict.pending && mission.predict
    ? mission.predict.chips.map((c) => ({ id: c.id, label: c.label, onClick: () => choosePrediction(c.id) }))
    : phase === 'mission' && helpOffer
      ? [{ id: 'help-yes', label: 'Yes', onClick: () => answerHelp(true) }, { id: 'help-no', label: 'No', onClick: () => answerHelp(false) }]
      : phase === 'chapter_end'
      ? [{ id: 'next', label: `Next chapter: ${chapters[view.chapter + 1]?.title}`, onClick: nextChapter }]
      : null;

  return (
    <MotionConfig reducedMotion="user" transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}>
    <div className={`scene-surface max-w-[1240px] mx-auto rounded-[28px] p-3 sm:p-5 ${vibrant ? 'scene-vibrant topic-wash' : 'bg-scene-canvas'} ${wide ? 'pb-10' : dockH ? '' : 'pb-48'}`}
      style={{ ...(vibrant ? topicVars(topic.id) : {}), ...(!wide && dockH ? { paddingBottom: dockH + 24 } : {}) }}
      data-testid="scene-lesson" data-theme={vibrant ? 'vibrant' : 'calm'} data-steve-layout={wide ? 'side' : 'dock'} data-chapter={chapter.id} data-mission={mission.id} data-phase={phase}>
      {/* Slim top bar (vibrant: the topic gradient band on top, the mission line on white below) */}
      <header className={`rounded-scene bg-scene-panel shadow-scene ${vibrant ? '' : 'px-3 sm:px-5 py-3'}`}>
        <div className={`flex flex-wrap items-center gap-x-3 gap-y-1.5 ${vibrant ? 'topic-band rounded-t-scene px-3 sm:px-5 py-3' : ''}`} data-testid="lesson-band">
          <Link to={`/subjects/${topic.subject_id}`} className={`inline-flex items-center ${vibrant ? 'text-white/90 hover:text-white' : 'text-scene-ink-soft hover:text-scene-ink'}`} aria-label={`Back to ${topic.subject_name}`}>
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
                  const open = i <= (progress.maxChapter ?? 0) || progress.finished;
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
            {chapter.missions.map((m, i) => (
              <span key={m.id} title={m.goal}
                className={`rounded-full transition-all ${vibrant
                  ? `h-3 ring-2 ring-white/70 ${i === view.mission && phase === 'mission' ? 'w-8 bg-white' : missionDone(i) ? 'w-3 bg-white/85' : 'w-3 bg-white/25'}`
                  : `h-2.5 ${i === view.mission && phase === 'mission' ? 'w-6 bg-scene-accent' : missionDone(i) ? 'w-2.5 bg-scene-accent/70' : 'w-2.5 bg-scene-line'}`}`} />
            ))}
          </div>
          <div className="ml-auto flex items-center gap-2">
            <span className={`relative inline-flex items-center gap-1 text-sm font-semibold text-scene-frontier-ink ${vibrant ? 'rounded-full bg-white px-2.5 py-0.5 font-extrabold shadow-sm' : ''}`} title="Lesson XP (just for fun: the visual test awards real XP)" data-testid="lesson-xp">
              <Star className={`h-4 w-4 ${vibrant ? 'text-scene-frontier' : ''}`} fill="currentColor" /> {progress.xp}
              {/* B3: the +XP pop rises from the counter itself, so it never covers the scene's buttons. */}
              <AnimatePresence>{burst && <XpPop key={burst.n} xp={burst.xp} />}</AnimatePresence>
            </span>
            <MasteryBadge state={mastery.state} score={mastery.mastery_score} tone="scene" />
            <Link to="?view=steps" title="Switch to the step-by-step cards" className={`hidden sm:inline-flex items-center gap-1 text-xs ${vibrant ? 'text-white font-semibold hover:underline' : 'text-scene-ink-soft hover:text-scene-ink'}`}>
              <LayoutList className="h-4 w-4" /> Cards
            </Link>
          </div>
        </div>
        <AnimatePresence mode="wait" initial={false}>
          <motion.p key={`${mission.id}-${phase}`} data-testid="mission-line" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.22 }} className={`text-[15px] font-semibold text-scene-ink ${vibrant ? 'px-3 sm:px-5 py-2.5 sm:text-base' : 'mt-1.5'}`}>
            {phase === 'mission' || phase === 'celebrate'
              ? <><span className="text-scene-accent-ink mr-1.5">Mission {view.mission + 1}:</span>{mission.goal}</>
              : phase === 'chapter_end' ? <><span className="text-scene-accent-ink mr-1.5">Chapter complete.</span>Ready for the next one?</>
                : <><span className="text-scene-accent-ink mr-1.5">Topic complete.</span>Time for the visual test.</>}
          </motion.p>
        </AnimatePresence>
      </header>

      <div ref={rootRef} className="relative mt-3 grid gap-4 lg:grid-cols-[minmax(0,1fr)_17rem]">
        {/* Narrow screens: Steve docks at the bottom as a compact strip, never over the scene. */}
        <section ref={sceneAreaRef} onAnimationEnd={(e) => { if (e.target === e.currentTarget) e.currentTarget.classList.remove('scene-yay', 'scene-oops'); }}
          className={`relative rounded-scene min-h-[62vh] ${vibrant ? '' : 'bg-scene-panel shadow-scene p-4 sm:p-6'}`} data-testid="scene-area">
          {/* B1: concept labels live in this docked strip above the scene, never floating over it. */}
          {phase !== 'topic_end' && (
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

          {phase === 'topic_end' ? (
            <TopicRecap vibrant={vibrant} topic={topic} chapters={chapters} concepts={conceptsSoFar} xp={progress.xp} visualCount={visualCount} test={test} onReplay={(i) => enterChapter(i, { fresh: true })} />
          ) : (
            <AnimatePresence mode="wait" initial={false}>
              <motion.div key={chapter.id} initial={{ opacity: 0, x: 30 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -30 }} transition={{ duration: 0.25 }}>
                <SceneComponent state={sceneState} derived={derived} dispatch={dispatch} config={chapter.scene.config ?? {}} />
              </motion.div>
            </AnimatePresence>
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
              <div className="mt-auto pt-6">
                <button type="button" data-scene-id="next-chapter" data-testid="next-chapter" onClick={nextChapter}
                  className="scene-primary inline-flex items-center gap-2 px-6 py-3 rounded-full bg-scene-accent text-scene-on-accent font-semibold hover:bg-scene-accent/90">
                  Next chapter: {chapters[view.chapter + 1]?.title} <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            </motion.div>
          )}
        </section>

        <SteveStage layout={wide ? 'side' : 'dock'} reaction={shown} poseKey={poseKey} towards={stevePoint} caption={voice.caption} speaking={voice.speaking}
          settings={settings} onSettings={(patch) => { updateSettings(patch); if (patch.muted) cancelSpeech(); }}
          mic={mic} chips={predictChips} chipsLabel={phase === 'chapter_end' ? 'Keep going' : helpOffer && !predict.pending ? 'Want me to show you?' : 'Your prediction'}
          quickChips={QUICK} onQuick={handleIntent} onAsk={() => setDrawerOpen(true)} onDockHeight={setDockH} />

        <SceneOverlay rootRef={rootRef} highlight={highlight} demo={demo} onDemoDone={() => setDemo(null)} />
      </div>

      {chat?.thinking && <p className="mt-2 text-xs text-scene-ink-soft" data-testid="ask-note">Steve is thinking about your question…</p>}
      {drawerOpen && <SteveDrawer topic={topic} onClose={() => setDrawerOpen(false)} />}
    </div>
    </MotionConfig>
  );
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

function TopicRecap({ vibrant, topic, chapters, concepts, xp, visualCount, test, onReplay }) {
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
          <b className="topic-num">{concepts.length}</b>
          <span className="pb-1 text-xs font-bold uppercase tracking-wide text-scene-ink-soft">concept{concepts.length === 1 ? '' : 's'} learned</span>
        </p>
      </div>

      <div className="relative mt-5 space-y-3" data-testid="recap-concepts">
        {chapters.map((c, i) => {
          const mine = concepts.filter((x) => x.chapter === c.id);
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

      <div className="relative mt-7 flex flex-col sm:flex-row flex-wrap gap-3">
        {visualCount > 0 && (
          <Link to={`/assessments/topic/${topic.id}?pool=visual`} data-testid="take-visual-test"
            className="scene-primary inline-flex items-center justify-center gap-2 px-6 py-3 rounded-full bg-scene-accent text-scene-on-accent font-semibold hover:bg-scene-accent/90">
            <ListChecks className="h-5 w-5" /> Take the visual test <ArrowRight className="h-4 w-4" />
          </Link>
        )}
        <button type="button" onClick={() => onReplay(0)} data-testid="recap-replay"
          className="scene-tool tone-topic inline-flex items-center justify-center gap-2 px-6 py-3 rounded-full border-2 border-scene-line text-scene-ink font-semibold">
          <RotateCcw className="h-4 w-4" /> Replay
        </button>
        {test.question_count > 0 && (
          <Link to={`/assessments/topic/${topic.id}?pool=standard`} data-testid="take-standard-test"
            className="self-center text-sm font-semibold text-scene-accent-ink hover:underline">
            or the standard topic test
          </Link>
        )}
      </div>
    </div>
  );
}
