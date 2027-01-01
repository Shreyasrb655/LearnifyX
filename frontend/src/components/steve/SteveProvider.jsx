import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { SteveContext, chatKey } from './steveContext';
import { steveEvents, subscribeSteve, isAiUnavailable } from './steveBus';
import { STEVE_LINES, pickLine, routeLines, greetingLines, topicOpener } from './steveLines';
import { steveService } from '../../services/steveService';
import { rewardService } from '../../services/rewardService';
import { assessmentService } from '../../services/assessmentService';
import { useEvaluationGate } from '../evaluation/evaluationGateContext';

const DEFAULT_SKIN = { key: 'default', name: 'Steve' };
const IDLE_REST_MS = 3 * 60 * 1000; // no input for this long -> Steve naps
const AI_DOWN_MS = 60 * 1000; // how long Steve rests after the AI fails, unless a reply arrives sooner
const OPENER_MS = 7000;
const STEP_LINE_MS = 7000;

// Poses: short framer-motion gestures layered over the mood (see StevePose.jsx). Each event plays a
// sequence of [pose, ms] and then settles back to idle.
const POSE_FOR = {
  answerCorrect: () => [['happy', 1100]],
  answerWrong: () => [['encourage', 1300]],
  widget: (e) => [[e.pose === 'encourage' ? 'encourage' : 'point', 1500]],
  step: (e) => (e.point ? [['think', 650], ['point', 2600]] : [['think', 900]]),
  explain: (e) => [[{ open: 'think', yes: 'happy', no: 'encourage' }[e.beat] ?? 'think', e.beat === 'yes' ? 800 : 1100]],
  testComplete: (e) => [[e.score >= 50 ? 'happy' : 'encourage', 1300]],
  badgeEarned: () => [['happy', 1300]],
  levelUp: () => [['happy', 1300]],
};
const OPEN_CHAT = { label: 'Walk me through it', type: 'openChat' };
const QUIZ_ME = 'Quiz me on this topic';
// Sent for the student when they tap a wrong answer's nudge. Steve never sees the answer key.
const nudgeAction = (prompt) => ({
  label: 'Give me a nudge',
  type: 'openChat',
  ask: `I got this question wrong: "${prompt}". Don't tell me the answer. Point me to the idea I missed, one small hint at a time.`,
});

/** What Steve does for a bus event: { mood, text, action?, duration, replaceable? } or null. */
function reactionFor(event, { greeted, isNew }) {
  switch (event.type) {
    case 'routeChange':
      return { mood: 'wave', text: pickLine(greeted ? routeLines(event.pathname, isNew) : greetingLines(isNew)), duration: 3200, replaceable: true };
    case 'answerCorrect':
      return { mood: event.mood ?? 'celebrate', text: event.line ?? pickLine(STEVE_LINES.correct), duration: 3200, replaceable: true };
    case 'answerWrong':
      return {
        mood: event.mood ?? 'encourage',
        text: event.line ?? pickLine(STEVE_LINES.wrong),
        action: event.prompt ? nudgeAction(event.prompt) : OPEN_CHAT,
        duration: 6000,
        replaceable: true,
      };
    case 'widget':
      return { mood: event.mood ?? 'happy', text: event.line, duration: 4500, replaceable: true };
    case 'step':
      // The lesson flow's line for the step that just loaded; the pose layer does the body language.
      return event.line ? { mood: 'idle', text: event.line, duration: STEP_LINE_MS, replaceable: true } : null;
    case 'testComplete': {
      if (event.score >= 80) return { mood: 'celebrate', text: pickLine(STEVE_LINES.testStrong), duration: 4000 };
      if (event.score >= 50) return { mood: 'celebrate', text: pickLine(STEVE_LINES.testPassed), duration: 4000 };
      return { mood: 'encourage', text: pickLine(STEVE_LINES.testLow), action: OPEN_CHAT, duration: 5000 };
    }
    case 'badgeEarned':
      return { mood: 'celebrate', text: pickLine(STEVE_LINES.badge(event.badge?.name ?? 'a badge')), duration: 3500 };
    case 'levelUp':
      return { mood: 'celebrate', text: pickLine(STEVE_LINES.levelUp(event.level)), duration: 3500 };
    case 'aiUnavailable':
      return { mood: 'rest', text: pickLine(STEVE_LINES.aiDown), duration: 4000 };
    default:
      return null;
  }
}

/**
 * Owns everything about Steve that outlives a page: the bus subscription that turns events into
 * moods and speech bubbles, the chat conversations (so the floating and in-page panels share one),
 * the open lesson, and the selected skin. Mounted once in StudentLayout.
 */
export default function SteveProvider({ children }) {
  // ---- reactions: a queue of { mood, text, action, duration }, one shown at a time ----
  const [current, setCurrent] = useState(null);
  const currentRef = useRef(null);
  const queue = useRef([]);
  const timer = useRef(null);
  const kept = useRef(false); // the student opened the shown message: no timer until it is closed
  const greeted = useRef(false);

  const show = useCallback(function showEntry(entry) {
    clearTimeout(timer.current);
    kept.current = false;
    currentRef.current = entry;
    setCurrent(entry);
    if (entry) timer.current = setTimeout(() => showEntry(queue.current.shift() ?? null), entry.duration);
  }, []);
  const showNext = useCallback(() => show(queue.current.shift() ?? null), [show]);

  const enqueue = useCallback((reaction) => {
    const entry = { ...reaction, id: `${Date.now()}-${Math.random()}` };
    const shown = currentRef.current;
    // A newer page/answer reaction replaces a stale one instead of queueing behind it.
    if (entry.replaceable) queue.current = queue.current.filter((r) => !r.replaceable);
    if (!shown || (entry.replaceable && shown.replaceable)) return show(entry);
    queue.current.push(entry);
    if (kept.current) showNext(); // an opened message has no timer to make room
  }, [show, showNext]);

  const say = useCallback((text, mood = 'wave', extra = {}) => enqueue({ mood, text, duration: 3200, replaceable: true, ...extra }), [enqueue]);
  const dismissBubble = useCallback(() => showNext(), [showNext]);
  // Drops the shown bubble and everything queued behind it. Only the lesson flow calls this (between
  // steps, so one step's line never lingers on the next); nothing else changes behaviour.
  const clearBubble = useCallback(() => {
    queue.current = [];
    show(null);
  }, [show]);
  useEffect(() => () => clearTimeout(timer.current), []);
  // A message the student opened on a phone (its bubble id) stays until they close it or a new one arrives.
  // The returned function lets it go: from then on it leaves after its own time, like one never opened.
  const keepBubble = useCallback((id) => {
    if (currentRef.current?.id !== id) return undefined;
    clearTimeout(timer.current);
    kept.current = true;
    return () => {
      if (currentRef.current?.id !== id) return;
      kept.current = false;
      clearTimeout(timer.current);
      timer.current = setTimeout(showNext, currentRef.current.duration);
    };
  }, [showNext]);

  // ---- pose: { name, n }; n changes on every play so a repeated pose replays ----
  const [pose, setPose] = useState({ name: 'idle', n: 0 });
  const poseTimers = useRef([]);
  const playPose = useCallback((sequence) => {
    poseTimers.current.forEach(clearTimeout);
    poseTimers.current = [];
    let at = 0;
    for (const [name, ms] of [...sequence, ['idle', 0]]) {
      poseTimers.current.push(setTimeout(() => setPose((p) => ({ name, n: p.n + 1 })), at));
      at += ms;
    }
  }, []);
  useEffect(() => () => poseTimers.current.forEach(clearTimeout), []);

  // ---- background states: thinking (AI calls in flight), resting (AI down or long idle) ----
  const [thinkingCount, setThinkingCount] = useState(0);
  const [aiDown, setAiDown] = useState(false);
  const [idle, setIdle] = useState(false);
  const aiDownTimer = useRef(null);

  // ---- unlock reveals: a queue, shown one at a time ----
  const [reveals, setReveals] = useState([]);
  const revealed = useRef(new Set());
  const nextReveal = useCallback(() => setReveals((queued) => queued.slice(1)), []);

  // ---- skin (the whole character) ----
  const [skin, setSkin] = useState(DEFAULT_SKIN);
  const loadSkin = useCallback(() => {
    rewardService.get()
      .then((r) => setSkin(r.skins.find((s) => s.selected) ?? DEFAULT_SKIN))
      .catch(() => {}); // keep the current look
  }, []);
  useEffect(loadSkin, [loadSkin]);

  // ---- new vs returning student (same rule as the dashboard greeting); null until known ----
  const isNew = useRef(null);
  // Before the evaluation the mastery route answers 403 (the gate): such a student is new by definition.
  const { status: gate, loading: gateLoading } = useEvaluationGate();
  const gated = gateLoading || Boolean(gate?.required);
  const beginner = gate?.reason === 'beginner';
  const loadActivity = useCallback(() => {
    if (gated) { if (gate?.required) isNew.current = true; return; }
    assessmentService.getMastery()
      .then((res) => {
        const m = res.data;
        // Phase 1C: a beginner has done two evaluations; "your first step: the evaluation" is not for them.
        isNew.current = !beginner && !gate?.subject_tests && (m.tests_completed?.evaluation ?? 0) === 0 && (m.attempts ?? []).length === 0;
      })
      .catch(() => {}); // stay neutral
  }, [gated, gate?.required, beginner]);
  useEffect(loadActivity, [loadActivity]);

  // Layout effect so the subscription exists before children's effects fire (the companion
  // announces the first route from its own effect).
  useLayoutEffect(() => subscribeSteve((event) => {
    const poseSequence = POSE_FOR[event.type]?.(event);
    if (poseSequence) playPose(poseSequence);
    switch (event.type) {
      case 'explain': return;
      case 'thinkStart': setThinkingCount((n) => n + 1); return;
      case 'thinkEnd': setThinkingCount((n) => Math.max(0, n - 1)); return;
      case 'replied':
        clearTimeout(aiDownTimer.current);
        setAiDown(false);
        return;
      case 'rewardsChanged': loadSkin(); return;
      case 'aiUnavailable':
        setAiDown(true);
        clearTimeout(aiDownTimer.current);
        aiDownTimer.current = setTimeout(() => setAiDown(false), AI_DOWN_MS);
        break;
      case 'testComplete': loadSkin(); isNew.current = false; break;
      case 'reveal': {
        // Only ids never shown this session: the same unlock can't be revealed twice, so nothing can loop.
        const fresh = (event.items ?? []).filter((item) => !revealed.current.has(item.id));
        fresh.forEach((item) => revealed.current.add(item.id));
        if (fresh.length) setReveals((queued) => [...queued, ...fresh]);
        return;
      }
      default:
    }
    const reaction = reactionFor(event, { greeted: greeted.current, isNew: isNew.current });
    if (event.type === 'routeChange') greeted.current = true;
    if (reaction) enqueue(reaction);
  }), [enqueue, loadSkin, playPose]);
  useEffect(() => () => clearTimeout(aiDownTimer.current), []);

  // Long idle -> nap; any input wakes him with a wave.
  const lastInput = useRef(0);
  const idleRef = useRef(false);
  useEffect(() => {
    lastInput.current = Date.now();
    const onInput = () => {
      lastInput.current = Date.now();
      if (idleRef.current) {
        idleRef.current = false;
        setIdle(false);
        if (!kept.current) say(pickLine(STEVE_LINES.wakeUp)); // never in place of a message being read
      }
    };
    const check = setInterval(() => {
      if (!idleRef.current && Date.now() - lastInput.current > IDLE_REST_MS) {
        idleRef.current = true;
        setIdle(true);
      }
    }, 15000);
    const events = ['pointerdown', 'keydown', 'wheel', 'touchstart'];
    events.forEach((e) => window.addEventListener(e, onInput, { passive: true }));
    return () => {
      clearInterval(check);
      events.forEach((e) => window.removeEventListener(e, onInput));
    };
  }, [say]);

  const mood = current?.mood ?? (thinkingCount > 0 ? 'think' : aiDown || idle ? 'rest' : 'idle');
  // An AI call in flight keeps him thinking between gestures.
  const poseName = pose.name !== 'idle' ? pose.name : thinkingCount > 0 ? 'think' : 'idle';

  // ---- chats, keyed by topic ('general' when no lesson is open) ----
  const [chats, setChats] = useState({});
  const chatsRef = useRef(chats);
  const inFlight = useRef(new Set());
  const patchChat = useCallback((key, fn) => {
    setChats((all) => {
      const next = { ...all, [key]: fn(all[key] ?? { messages: [], thinking: false, error: null }) };
      chatsRef.current = next;
      return next;
    });
  }, []);

  const ask = useCallback(async (topicId, text) => {
    const key = chatKey(topicId);
    const question = (text ?? '').trim();
    if (!question || inFlight.current.has(key)) return;
    inFlight.current.add(key);
    const history = (chatsRef.current[key]?.messages ?? []).map(({ role, text: t }) => ({ role, text: t }));
    patchChat(key, (c) => ({ ...c, messages: [...c.messages, { role: 'user', text: question }], thinking: true, error: null }));
    steveEvents.thinkStart();
    try {
      const res = await steveService.chat(topicId, question, history);
      patchChat(key, (c) => ({ ...c, messages: [...c.messages, { role: 'assistant', text: res.data.reply }], thinking: false }));
      steveEvents.replied();
    } catch (err) {
      // Drop the unanswered question so a retry doesn't send it twice.
      patchChat(key, (c) => ({
        ...c,
        messages: c.messages.slice(0, -1),
        thinking: false,
        error: { message: err.response?.data?.message ?? 'Steve is resting - try again in a moment', retryText: question },
      }));
      if (isAiUnavailable(err)) steveEvents.aiUnavailable();
    } finally {
      inFlight.current.delete(key);
      steveEvents.thinkEnd();
    }
  }, [patchChat]);

  // ---- open lesson, chat lock, floating panel ----
  const [topic, setTopic] = useState(null);
  // A scene lesson draws its own Steve inside the page; while one is open the floating companion hides.
  const [embedded, setEmbedded] = useState(false);
  const [chatLocked, setChatLocked] = useState(false);
  const [panelOpen, setPanelOpen] = useState(false);
  const openPanel = useCallback(() => {
    if (chatLocked) {
      say(pickLine(chatLocked === 'evaluation' ? STEVE_LINES.chatLockedEvaluation : STEVE_LINES.chatLocked), 'encourage');
      return;
    }
    setPanelOpen(true);
  }, [chatLocked, say]);

  // A bubble's button: opens the chat, and asks for the student if the action carries a question.
  const runAction = useCallback((action) => {
    openPanel();
    if (action?.ask) ask(topic?.id ?? null, action.ask);
  }, [openPanel, ask, topic]);

  // ---- lesson openers, by topic id: a bubble on arrival, and the first line in that lesson's chat ----
  const [openers, setOpeners] = useState({});
  // bubble: false records the opener for the chat but says nothing (the lesson flow speaks per step).
  const openLesson = useCallback(async ({ id, name, bubble = true }) => {
    // The brief only personalizes the line, so a failed fetch still gets a topic-specific opener.
    const brief = await steveService.brief(id).then((res) => res.data).catch(() => null);
    const text = topicOpener(name, brief);
    setOpeners((all) => ({ ...all, [id]: text }));
    if (!bubble) return;
    enqueue({
      mood: brief?.topic_level === 'weak' ? 'encourage' : 'wave',
      text,
      action: { label: QUIZ_ME, type: 'openChat', ask: QUIZ_ME },
      duration: OPENER_MS,
      replaceable: true,
    });
  }, [enqueue]);

  const value = useMemo(() => ({
    mood, pose: poseName, poseKey: pose.n, bubble: current?.text ? current : null, dismissBubble, clearBubble, keepBubble, say, runAction,
    skin, chats, ask, topic, setTopic, chatLocked, setChatLocked, openers, openLesson,
    panelOpen: panelOpen && !chatLocked, openPanel, closePanel: () => setPanelOpen(false), embedded, setEmbedded,
    reveal: reveals[0] ?? null, revealCount: reveals.length, nextReveal,
  }), [mood, poseName, pose.n, current, dismissBubble, clearBubble, keepBubble, say, runAction, skin, chats, ask, topic, chatLocked, openers, openLesson, panelOpen, openPanel, reveals, nextReveal, embedded]);

  return <SteveContext.Provider value={value}>{children}</SteveContext.Provider>;
}
