import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router';
import { MessageCircle, X } from 'lucide-react';
import SteveCharacter from './SteveCharacter';
import StevePose from './StevePose';
import SteveChatPanel from './SteveChatPanel';
import { useSteve } from './steveContext';
import { steveEvents } from './steveBus';
import { isLessonFlowLayout, lessonFlowLayout } from './lessonFlowLayout';
import { useFixedBottom } from './fixedBottom';

const MARGIN = 12; // the edge band Steve lives in
const PAD = 12; // breathing room he keeps around anything he must not cover
const STEP = 40; // spacing of candidate spots along each edge
const TUCK = 0.6; // scale when no full-size spot is free
const SPOT_KEY = 'steve:spot';
const DRAG_PAUSE_MS = 45000; // after the learner places him, he stays put this long
// Things Steve never sits on: controls, plus regions pages mark (the running test, header, sidebar).
const AVOID = [
  '[data-steve-avoid]', 'button', 'a[href]', 'input', 'select', 'textarea', 'label', 'summary',
  '[role="button"]', '[role="radio"]', '[role="checkbox"]', '[role="tab"]', '[role="dialog"]', '[role="alertdialog"]',
].join(',');
// In the narrow lesson layout the bubble also keeps off the step's cards (only controls otherwise).
const LESSON_BUBBLE_AVOID = `${AVOID}, [data-steve-column] section, [data-testid="flow-widget"]`;
// Content he may sit over if he must, but prefers to leave readable.
const SOFT = 'main h1, main h2, main h3, main p, main li, main td, main img, main .recharts-surface';
// The current page's root inside the layout's scroll panel: outside it are the page gutters.
const PAGE = '[data-steve-page] > *';

// Phase 13: smaller on phones, where there are no page gutters to stand in.
const NARROW = 640;
// Phase 15: below this width (phones and tablets, where the sidebar is a drawer and there is no
// gutter) Steve doesn't float at all. He lives in a slim bar along the bottom (SteveBar), which the
// layout pads for, so he never sits on top of a card or button.
const BAR_BELOW = 1024;
const isBarWidth = () => window.innerWidth < BAR_BELOW;
const baseSize = (vw) => (vw >= 1024 ? 120 : vw >= NARROW ? 100 : 76);
const heightOf = (size) => Math.round(size * (148 / 140));
const rand = (min, max) => min + Math.random() * (max - min);

const viewport = () => ({ w: window.innerWidth, h: window.innerHeight });

function clampPos({ x, y }, w, h) {
  const { w: vw, h: vh } = viewport();
  return {
    x: Math.min(Math.max(x, MARGIN), Math.max(MARGIN, vw - w - MARGIN)),
    y: Math.min(Math.max(y, MARGIN), Math.max(MARGIN, vh - h - MARGIN)),
  };
}

function readPos(w, h) {
  try {
    const saved = JSON.parse(localStorage.getItem(SPOT_KEY));
    if (Number.isFinite(saved?.x) && Number.isFinite(saved?.y)) return clampPos(saved, w, h);
  } catch {
    // no storage (private mode etc.): start in the corner
  }
  const { w: vw, h: vh } = viewport();
  return clampPos({ x: vw - w - 20, y: vh - h - 20 }, w, h);
}

function savePos(pos) {
  try {
    localStorage.setItem(SPOT_KEY, JSON.stringify(pos));
  } catch {
    // position just won't persist
  }
}

/** On-screen rects of everything matching selector (his own parts excluded). */
function obstacles(root, selector = AVOID) {
  const { w: vw, h: vh } = viewport();
  const rects = [];
  document.querySelectorAll(selector).forEach((el) => {
    if (root?.contains(el)) return;
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0 || r.bottom < 0 || r.right < 0 || r.top > vh || r.left > vw) return;
    rects.push(r);
  });
  return rects;
}

// Steve's footprint at pos, including the chat badge that pokes out past his top-left corner.
const footprint = ({ x, y }, w, h) => ({ left: x - 8, top: y - 4, right: x + w, bottom: y + h });

function overlap(box, rects) {
  let area = 0;
  for (const r of rects) {
    const dx = Math.min(box.right, r.right + PAD) - Math.max(box.left, r.left - PAD);
    const dy = Math.min(box.bottom, r.bottom + PAD) - Math.max(box.top, r.top - PAD);
    if (dx > 0 && dy > 0) area += dx * dy;
  }
  return area;
}

/**
 * The usable frame: the viewport minus the app chrome marked data-steve-edge="left" (the sidebar)
 * or "top" (the header), so his edge band hugs the content area rather than the window.
 */
function frame() {
  const { w: vw, h: vh } = viewport();
  let left = 0;
  let top = 0;
  document.querySelectorAll('[data-steve-edge]').forEach((el) => {
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height || r.right <= 0 || r.bottom <= 0) return; // off-canvas (closed mobile sidebar)
    if (el.dataset.steveEdge === 'left') left = Math.max(left, r.right);
    if (el.dataset.steveEdge === 'top') top = Math.max(top, r.bottom);
  });
  return { left, top, right: vw, bottom: vh };
}

/**
 * Spots he may stand on. Phase 15: from 1024 px up StudentLayout keeps a right gutter (lg:pr-40)
 * wide enough for him, so he only walks up and down the lower part of that gutter and never
 * stands on a card. (Below 1024 px he is the SteveBar instead.)
 */
function edgeSpots(w, h) {
  const f = frame();
  const maxX = f.right - w - MARGIN;
  const maxY = Math.max(f.top + MARGIN, f.bottom - h - MARGIN);
  const spots = [];
  for (let y = Math.max(f.top + MARGIN, f.top + (f.bottom - f.top) * 0.4); y <= maxY; y += STEP) spots.push({ x: maxX, y });
  spots.push({ x: maxX, y: maxY });
  return spots;
}

const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

// True when every point of the straight glide from -> to keeps him clear (the start may be covered).
function pathClear(from, to, w, h, rects) {
  const n = Math.ceil(dist(from, to) / 24);
  for (let i = 1; i <= n; i++) {
    const t = i / n;
    if (overlap(footprint({ x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t }, w, h), rects) > 0) return false;
  }
  return true;
}

const shuffle = (list) => list.map((v) => [Math.random(), v]).sort((a, b) => a[0] - b[0]).map(([, v]) => v);

/**
 * Where Steve should be: { pos, scale, glide }. mode 'wander' picks a new free spot he can glide
 * to without crossing anything (closer hops when calm); 'dodge' keeps the current spot if it's
 * clear, else the nearest clear one, gliding only if the way there is clear too. Falls back to a
 * tucked (smaller) Steve, and finally to the least-covering tucked spot.
 */
function pickSpot({ mode, current, size, calm, rects, soft = [], page = [] }) {
  for (const scale of [1, TUCK]) {
    const w = Math.round(size * scale);
    const h = heightOf(w);
    const here = clampPos(current, w, h);
    const hereFree = overlap(footprint(here, w, h), rects) === 0;
    if (mode === 'dodge' && hereFree) return { pos: here, scale, glide: false };
    const free = edgeSpots(w, h).filter((p) => overlap(footprint(p, w, h), rects) === 0);
    if (!free.length) continue;
    if (mode === 'dodge') {
      const byDistance = free.sort((a, b) => dist(a, here) - dist(b, here));
      const reachable = byDistance.slice(0, 12).find((p) => pathClear(here, p, w, h, rects));
      return reachable ? { pos: reachable, scale, glide: true } : { pos: byDistance[0], scale, glide: false };
    }
    if (!hereFree) continue; // wandering only starts from a clear spot; dodging handles the rest
    const [minD, maxD] = calm ? [60, 360] : [220, Infinity];
    const inRange = free.filter((p) => { const d = dist(p, here); return d >= minD && d <= maxD; });
    // Prefer the outer page gutters (off the page's content box), then the least text under him;
    // pick among the best few at random.
    const ranked = (inRange.length ? inRange : free.filter((p) => dist(p, here) > 20))
      .map((p) => ({ p, onPage: overlap(footprint(p, w, h), page) > 0, cover: overlap(footprint(p, w, h), soft) }))
      .sort((a, b) => a.onPage - b.onPage || a.cover - b.cover);
    const reachable = (list) => list.find(({ p }) => pathClear(here, p, w, h, rects))?.p;
    const gutter = ranked.filter((r) => !r.onPage);
    const onPage = ranked.filter((r) => r.onPage);
    const hereInGutter = overlap(footprint(here, w, h), page) === 0;
    // Already in a gutter with nowhere else gutter-side to go: idle here rather than step onto content.
    const target = reachable(shuffle(gutter))
      ?? (hereInGutter && page.length ? undefined : reachable([...shuffle(onPage.slice(0, 6)), ...onPage.slice(6, 24)]));
    return { pos: target ?? here, scale, glide: Boolean(target) };
  }
  const w = Math.round(size * TUCK);
  const h = heightOf(w);
  const best = edgeSpots(w, h).reduce((a, b) => (overlap(footprint(b, w, h), rects) < overlap(footprint(a, w, h), rects) ? b : a));
  return { pos: best, scale: TUCK, glide: false };
}

function usePrefersReducedMotion() {
  const [reduced, setReduced] = useState(() => window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches ?? false);
  useEffect(() => {
    const mq = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    if (!mq) return undefined;
    const onChange = () => setReduced(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);
  return reduced;
}

/**
 * The floating Steve companion, mounted once in StudentLayout so he's on every student page.
 * He wanders on his own: every so often he glides to a new spot in the edge band and idles there,
 * never over controls or the running test (pages mark regions with data-steve-avoid), and he
 * steps aside when content scrolls under him. Calmer while a test runs; no wandering under
 * reduced motion. Only his own parts take pointer events. Click to say hi, drag or arrow keys to
 * place him (he stays put a while), and the chat badge expands him into the full chat panel.
 */
export default function SteveCompanion() {
  const steve = useSteve();
  const { pathname } = useLocation();
  const reducedMotion = usePrefersReducedMotion();
  const rootRef = useRef(null);

  const [size, setSize] = useState(() => baseSize(window.innerWidth));
  const [barMode, setBarMode] = useState(isBarWidth);
  const [scale, setScale] = useState(1);
  const [pos, setPos] = useState(() => readPos(size, heightOf(size)));
  const [glideMs, setGlideMs] = useState(0);
  const [heading, setHeading] = useState(0); // -1 gliding left, 1 right: he leans into the move
  const posRef = useRef(pos);
  const drag = useRef(null);
  const hovered = useRef(false);
  const pausedUntil = useRef(0);
  const glideTimer = useRef(null);

  const w = Math.round(size * scale);
  const h = heightOf(w);

  const chatLocked = Boolean(steve?.chatLocked); // a test is running
  // What the timers need to know, kept current without restarting them.
  const busy = useRef({});
  const panelIsOpen = Boolean(steve?.panelOpen);
  const hasBubble = Boolean(steve?.bubble);
  const resting = steve?.mood === 'rest';
  useEffect(() => {
    busy.current = { panelOpen: panelIsOpen, bubble: hasBubble, resting, calm: chatLocked };
  }, [panelIsOpen, hasBubble, resting, chatLocked]);

  useEffect(() => {
    steveEvents.onRouteChange(pathname);
  }, [pathname]);

  const moveTo = useCallback((next, nextScale, { animate }) => {
    const from = posRef.current;
    const d = dist(from, next);
    posRef.current = next;
    clearTimeout(glideTimer.current);
    if (!animate || d < 2) {
      setGlideMs(0);
      setHeading(0);
    } else {
      // Slow, eased glide; slower still while a test runs.
      const ms = busy.current.calm ? Math.min(4200, Math.max(1800, (d / 160) * 1000)) : Math.min(2600, Math.max(1000, (d / 320) * 1000));
      setGlideMs(ms);
      setHeading(Math.abs(next.x - from.x) > 30 ? Math.sign(next.x - from.x) : 0);
      glideTimer.current = setTimeout(() => setHeading(0), ms);
    }
    setScale(nextScale);
    setPos(next);
    savePos(next);
  }, []);
  useEffect(() => () => clearTimeout(glideTimer.current), []);

  // Step aside if something he must not cover is under him now.
  const dodge = useCallback(() => {
    if (drag.current || busy.current.panelOpen || isLessonFlowLayout() || isBarWidth()) return;
    const spot = pickSpot({ mode: 'dodge', current: posRef.current, size, calm: busy.current.calm, rects: obstacles(rootRef.current) });
    if (spot.scale !== scale || dist(spot.pos, posRef.current) >= 2) moveTo(spot.pos, spot.scale, { animate: spot.glide && !reducedMotion });
  }, [size, scale, moveTo, reducedMotion]);

  // Wander: pause, glide somewhere new, repeat. Longer pauses during a test.
  useEffect(() => {
    if (reducedMotion) return undefined;
    let timer;
    const schedule = () => {
      const [min, max] = busy.current.calm ? [18000, 30000] : [7000, 13000];
      timer = setTimeout(tick, rand(min, max));
    };
    const tick = () => {
      const b = busy.current;
      const skip = drag.current || hovered.current || document.hidden || b.panelOpen || b.bubble || b.resting
        || Date.now() < pausedUntil.current || isLessonFlowLayout() || isBarWidth();
      if (!skip) {
        const spot = pickSpot({
          mode: 'wander', current: posRef.current, size, calm: b.calm,
          rects: obstacles(rootRef.current), soft: obstacles(rootRef.current, SOFT), page: obstacles(rootRef.current, PAGE),
        });
        if (spot.glide) moveTo(spot.pos, spot.scale, { animate: true });
      }
      schedule();
    };
    timer = setTimeout(tick, rand(3000, 5000));
    return () => clearTimeout(timer);
  }, [reducedMotion, size, moveTo]);

  // Dodge on scroll (debounced), page change, resize and a slow poll for content that appears.
  useEffect(() => {
    let scrollTimer;
    const onScroll = () => {
      clearTimeout(scrollTimer);
      scrollTimer = setTimeout(dodge, 200);
    };
    const onResize = () => {
      setSize(baseSize(window.innerWidth));
      setBarMode(isBarWidth());
      onScroll();
    };
    window.addEventListener('scroll', onScroll, true); // capture: the layout's inner panel is what scrolls
    window.addEventListener('resize', onResize);
    const poll = setInterval(dodge, 2500);
    return () => {
      clearTimeout(scrollTimer);
      clearInterval(poll);
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', onResize);
    };
  }, [dodge]);
  useEffect(() => {
    const t = setTimeout(dodge, 400); // let the new page render first
    return () => clearTimeout(t);
  }, [pathname, chatLocked, dodge]);

  // Lesson flow: Steve's spot is set by the flow's layout (see lessonFlowLayout.js), not by wandering.
  // Narrow layout: the bubble sits above the bar, or under the header, whichever covers no control or
  // question; if both would, it waits behind a chip on Steve until tapped. Re-checked on every
  // scroll, resize and poll, since content moves under a fixed bubble.
  const [lessonGeo, setLessonGeo] = useState(null);
  const [bubbleFit, setBubbleFit] = useState({ id: null, place: 'bottom', expanded: false });
  const bubbleRef = useRef(null);
  const bubbleIdRef = useRef(null);
  const bubbleId = steve?.bubble?.id ?? null;
  const fitBubble = useCallback((geo) => {
    const id = bubbleIdRef.current;
    if (geo?.kind !== 'dock' || !id || !bubbleRef.current) return;
    const height = bubbleRef.current.offsetHeight;
    const { w: vw } = viewport();
    // The step's cards count too: the bubble may sit over the lesson header, never over a card.
    const rects = obstacles(rootRef.current, LESSON_BUBBLE_AVOID);
    const fits = (top) => top >= 0 && overlap({ left: 16, right: vw - 16, top, bottom: top + height }, rects) === 0;
    const place = fits(geo.barTop - 8 - height) ? 'bottom' : fits(geo.top) ? 'top' : 'collapsed';
    setBubbleFit((prev) => {
      if (prev.id === id && (prev.expanded || prev.place === place)) return prev;
      return { id, place, expanded: prev.id === id && prev.expanded };
    });
  }, []);
  useEffect(() => {
    let raf;
    const measure = () => {
      const next = lessonFlowLayout(size, Math.max(0, frame().top));
      setLessonGeo((prev) => (JSON.stringify(prev) === JSON.stringify(next) ? prev : next));
      fitBubble(next);
    };
    const schedule = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(measure);
    };
    const observer = new MutationObserver(schedule);
    observer.observe(document.body, { attributes: true, attributeFilter: ['data-steve-layout'] });
    window.addEventListener('resize', schedule);
    window.addEventListener('scroll', schedule, true);
    const poll = setInterval(() => { if (isLessonFlowLayout()) schedule(); }, 400);
    schedule();
    return () => {
      cancelAnimationFrame(raf);
      observer.disconnect();
      clearInterval(poll);
      window.removeEventListener('resize', schedule);
      window.removeEventListener('scroll', schedule, true);
    };
  }, [size, fitBubble]);
  // A new bubble is placed before it paints.
  useLayoutEffect(() => {
    bubbleIdRef.current = bubbleId;
    fitBubble(lessonGeo);
  }, [lessonGeo, bubbleId, fitBubble]);

  // Phase 13: on phones the floating bubble may not cover a control or heading. It is measured
  // before it paints; if it would, it waits behind a chip on Steve until tapped. Re-checked when
  // he moves or the page scrolls, since content slides under a fixed bubble.
  const floatBubbleRef = useRef(null);
  const [phoneFit, setPhoneFit] = useState({ id: null, collapsed: false, expanded: false });
  const checkPhoneBubble = useCallback(() => {
    const el = floatBubbleRef.current;
    const id = bubbleIdRef.current;
    if (!el || !id || window.innerWidth >= NARROW) return;
    const b = el.getBoundingClientRect();
    const rects = obstacles(rootRef.current, `${AVOID}, main h1, main h2, main h3`);
    const covers = overlap({ left: b.left, right: b.right, top: b.top, bottom: b.bottom }, rects) > 0;
    setPhoneFit((prev) => {
      if (prev.id === id && (prev.expanded || prev.collapsed === covers)) return prev;
      return { id, collapsed: covers, expanded: prev.id === id && prev.expanded };
    });
  }, []);
  useLayoutEffect(() => { checkPhoneBubble(); }, [bubbleId, pos, checkPhoneBubble]);
  useEffect(() => {
    const on = () => checkPhoneBubble();
    window.addEventListener('scroll', on, true);
    window.addEventListener('resize', on);
    const poll = setInterval(on, 400);
    return () => { window.removeEventListener('scroll', on, true); window.removeEventListener('resize', on); clearInterval(poll); };
  }, [checkPhoneBubble]);

  // A message opened from the chip (lesson steps on a phone) stays until it is closed or a new one arrives.
  const keepBubble = steve?.keepBubble;
  const openedId = lessonGeo?.kind === 'dock' && !panelIsOpen && !steve?.embedded && bubbleFit.expanded && bubbleFit.id === bubbleId ? bubbleId : null;
  useEffect(() => (openedId ? keepBubble?.(openedId) : undefined), [openedId, keepBubble]);

  // A scene lesson has its own Steve in the page (SteveProvider.embedded).
  if (!steve || steve.embedded) return null;
  const { mood, pose, poseKey, bubble, dismissBubble, runAction, panelOpen, openPanel, closePanel, topic } = steve;

  const placedByHand = () => {
    pausedUntil.current = Date.now() + DRAG_PAUSE_MS;
    savePos(posRef.current);
    setTimeout(dodge, 0);
  };
  const onPointerDown = (e) => {
    if (e.button !== 0) return;
    drag.current = { x: e.clientX, y: e.clientY, start: posRef.current, moved: false };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onPointerMove = (e) => {
    const d = drag.current;
    if (!d) return;
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    if (!d.moved && Math.hypot(dx, dy) < 5) return;
    d.moved = true;
    const next = clampPos({ x: d.start.x + dx, y: d.start.y + dy }, w, h);
    posRef.current = next;
    setGlideMs(0);
    setPos(next);
  };
  const onPointerUp = () => {
    const d = drag.current;
    drag.current = null;
    if (!d) return;
    if (d.moved) placedByHand();
    else openPanel();
  };
  const onKeyDown = (e) => {
    // Arrow keys move him for keyboard users; Enter/Space (a click) opens chat.
    const step = e.shiftKey ? 40 : 12;
    const moves = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    const m = moves[e.key];
    if (!m) return;
    e.preventDefault();
    const next = clampPos({ x: posRef.current.x + m[0], y: posRef.current.y + m[1] }, w, h);
    posRef.current = next;
    setGlideMs(0);
    setPos(next);
    pausedUntil.current = Date.now() + DRAG_PAUSE_MS;
    savePos(next);
  };

  if (panelOpen) {
    return (
      <div className={`fixed ${lessonGeo ? 'z-[60]' : 'z-40'} right-2 bottom-2 sm:right-4 sm:bottom-4 w-[calc(100vw-1rem)] sm:w-[24rem] h-[min(36rem,calc(100dvh-5rem))]`}>
        <SteveChatPanel variant="floating" topicId={topic?.id ?? null} topicName={topic?.name ?? null} onClose={closePanel} />
      </div>
    );
  }

  const bubbleBody = bubble && (
    <>
      <div className="flex items-start gap-2">
        <p className="leading-snug">{bubble.text}</p>
        <button type="button" onClick={dismissBubble} aria-label="Dismiss"
          className="-mr-1 -mt-0.5 p-0.5 rounded text-text-muted hover:text-text-main shrink-0">
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
      {bubble.action?.type === 'openChat' && (
        <button type="button" onClick={() => { dismissBubble(); runAction(bubble.action); }}
          className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-sage-accent px-3 py-1 text-xs font-semibold text-btn-primary-text hover:bg-sage-accent/90">
          <MessageCircle className="h-3.5 w-3.5" /> {bubble.action.label}
        </button>
      )}
    </>
  );

  if (lessonGeo) {
    const L = lessonGeo;
    const place = L.kind === 'margin' ? 'margin' : bubbleFit.id === bubble?.id && bubbleFit.expanded ? 'bottom' : bubbleFit.id === bubble?.id ? bubbleFit.place : 'bottom';
    const hidden = place === 'collapsed';
    const bubbleStyle = place === 'margin' ? L.bubble
      : place === 'top' ? { left: 16, right: 16, top: L.top } : L.bubble;
    return (
      <div ref={rootRef} className="contents" data-steve-own>
        {bubble && (
          <div ref={bubbleRef} role="status" aria-live="polite" key={bubble.id} data-steve-bubble={place}
            className={`steve-bubble fixed z-40 rounded-2xl border border-card-border bg-card-bg px-3.5 py-2.5 text-sm text-text-main shadow-xl shadow-black/30 ${L.kind === 'margin' ? 'w-max rounded-br-sm' : ''}`}
            style={{ ...bubbleStyle, visibility: hidden ? 'hidden' : undefined, pointerEvents: hidden ? 'none' : 'auto' }}>
            {bubbleBody}
          </div>
        )}
        <div data-steve-fox={L.kind} className="fixed z-[55] left-0 top-0 pointer-events-none"
          style={{ width: L.w, transform: `translate3d(${L.x}px, ${L.y}px, 0)` }}>
          <button type="button" aria-label="Steve, your learning buddy. Click to chat." onClick={openPanel}
            className="pointer-events-auto block rounded-2xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sage-accent drop-shadow-[0_8px_16px_rgba(0,0,0,0.35)]">
            {/* The column is always to his left (margin) or above-left (dock). */}
            <StevePose pose={pose} poseKey={poseKey} towards={-1}>
              <SteveCharacter mood={mood} size={L.w} title="Steve" />
            </StevePose>
          </button>
          {L.kind === 'margin' && (
            <button type="button" onClick={openPanel} aria-label="Chat with Steve" title="Chat with Steve"
              className="pointer-events-auto absolute -top-1 -left-2 h-9 w-9 rounded-full bg-gradient-to-br from-sage-accent to-accent-2 text-white flex items-center justify-center shadow-lg shadow-black/30 ring-2 ring-app-bg hover:brightness-110">
              <MessageCircle className="h-4 w-4" />
            </button>
          )}
          {bubble && hidden && (
            <button type="button" data-steve-chip onClick={() => setBubbleFit({ id: bubble.id, place: 'bottom', expanded: true })}
              aria-label="Show Steve's message" title="Steve has something to say"
              className="pointer-events-auto absolute -top-2 -right-2 h-5 w-5 rounded-full bg-sage-accent text-white flex items-center justify-center ring-2 ring-app-bg">
              <MessageCircle className="h-3 w-3" />
            </button>
          )}
        </div>
      </div>
    );
  }

  if (barMode) {
    return <SteveBar mood={mood} pose={pose} poseKey={poseKey} bubble={bubble} body={bubbleBody} openPanel={openPanel} keepBubble={keepBubble} />;
  }

  // Bubble opens toward the middle of the screen: below him near the top, leftward on the right side.
  const bubbleBelow = pos.y < 150;
  const bubbleLeftAligned = pos.x + w / 2 < window.innerWidth / 2;
  const phone = window.innerWidth < NARROW;
  const phoneHidden = phone && bubble && phoneFit.id === bubble.id && phoneFit.collapsed && !phoneFit.expanded;
  const phoneUnmeasured = phone && bubble && phoneFit.id !== bubble.id;

  return (
    <div ref={rootRef} data-steve-root className="fixed z-40 left-0 top-0 pointer-events-none"
      style={{
        width: w,
        transform: `translate3d(${pos.x}px, ${pos.y}px, 0)`,
        transition: glideMs ? `transform ${glideMs}ms cubic-bezier(0.45, 0, 0.2, 1)` : 'none',
      }}>
      {bubble && (
        <div ref={floatBubbleRef} role="status" aria-live="polite" key={bubble.id} data-steve-bubble={phoneHidden ? 'collapsed' : 'open'}
          style={phoneHidden || phoneUnmeasured ? { visibility: 'hidden', pointerEvents: 'none' } : undefined}
          className={`steve-bubble pointer-events-auto absolute w-max max-w-[min(15rem,calc(100vw-2rem))] rounded-2xl border border-card-border bg-card-bg px-3.5 py-2.5 text-sm text-text-main shadow-xl shadow-black/30 ${
            bubbleLeftAligned ? 'left-0' : 'right-0'} ${
            bubbleBelow ? `top-full mt-2 ${bubbleLeftAligned ? 'rounded-tl-sm' : 'rounded-tr-sm'}` : `bottom-full mb-2 ${bubbleLeftAligned ? 'rounded-bl-sm' : 'rounded-br-sm'}`}`}>
          {bubbleBody}
        </div>
      )}

      <div className="steve-lean" style={{ transform: `rotate(${heading * 5}deg)` }}>
        <button type="button" aria-label="Steve, your learning buddy. Click to chat, drag or use arrow keys to move."
          onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp}
          onPointerCancel={() => { drag.current = null; }}
          onPointerEnter={() => { hovered.current = true; }} onPointerLeave={() => { hovered.current = false; }}
          onKeyDown={onKeyDown}
          onClick={(e) => { if (e.detail === 0) openPanel(); /* keyboard activation; pointer clicks are handled on pointerup */ }}
          className="pointer-events-auto block cursor-grab active:cursor-grabbing touch-none rounded-2xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sage-accent drop-shadow-[0_8px_16px_rgba(0,0,0,0.35)]">
          <StevePose pose={pose} poseKey={poseKey} towards={bubbleLeftAligned ? 1 : -1}>
            <SteveCharacter mood={mood} size={w} title="Steve" />
          </StevePose>
        </button>
      </div>

      <button type="button" onClick={openPanel} aria-label="Chat with Steve" title="Chat with Steve"
        className="pointer-events-auto absolute -top-1 -left-2 h-9 w-9 rounded-full bg-gradient-to-br from-sage-accent to-accent-2 text-white flex items-center justify-center shadow-lg shadow-black/30 ring-2 ring-app-bg hover:brightness-110">
        <MessageCircle className="h-4 w-4" />
      </button>
      {phoneHidden && (
        <button type="button" data-steve-chip onClick={() => setPhoneFit({ id: bubble.id, collapsed: false, expanded: true })}
          aria-label="Show Steve's message" title="Steve has something to say"
          className="pointer-events-auto absolute -top-2 -right-1 h-6 w-6 rounded-full bg-sage-accent text-white flex items-center justify-center ring-2 ring-app-bg animate-pulse">
          <MessageCircle className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  );
}

const ANNOUNCE_MS = 1500; // long enough for a screen reader to pick his line up

/**
 * Phase 15: Steve on phones and small tablets. One slim bar along the bottom (56 px plus the
 * phone's safe area): Steve, his latest line (two lines; tap it to read all of it), and the chat
 * button. StudentLayout pads every page by the bar's measured height (--fixed-bottom, fixedBottom.js), so at the end of a page nothing sits
 * under it, and he never floats over a card or a button.
 */
function SteveBar({ mood, pose, poseKey, bubble, body, openPanel, keepBubble }) {
  const [openId, setOpenId] = useState(null);
  const expanded = Boolean(bubble) && openId === bubble.id;
  // Opened: it stays until the student closes it or a new message arrives (SteveProvider.keepBubble).
  const openedId = expanded ? bubble.id : null;
  useEffect(() => (openedId ? keepBubble?.(openedId) : undefined), [openedId, keepBubble]);
  const barRef = useRef(null);
  useFixedBottom(barRef);
  // His line is announced once, when it arrives. The live region is separate from the button, so opening and
  // closing the bubble says nothing again, and it is emptied afterwards so it is not read as a second copy.
  const liveRef = useRef(null);
  const line = bubble?.text ?? '';
  useEffect(() => {
    const live = liveRef.current;
    if (!live || !line) return undefined;
    live.textContent = line;
    const t = setTimeout(() => { live.textContent = ''; }, ANNOUNCE_MS);
    return () => { clearTimeout(t); live.textContent = ''; };
  }, [bubble?.id, line]);
  return (
    <div ref={barRef} data-steve-root data-steve-bar data-fixed-bottom className="fixed inset-x-0 bottom-0 z-40">
      {expanded && (
        <div className="steve-bubble mx-2 mb-2 rounded-2xl border border-card-border bg-card-bg px-3.5 py-2.5 text-sm text-text-main shadow-xl shadow-black/40">
          {body}
        </div>
      )}
      <div data-steve-bar-ui
        className="flex items-center gap-2 border-t border-card-border bg-sidebar-bg/95 backdrop-blur px-2 pb-[env(safe-area-inset-bottom)]">
        <button type="button" onClick={openPanel} aria-label="Steve, your learning buddy. Tap to chat."
          className="shrink-0 h-14 w-12 grid place-items-center rounded-xl focus-visible:outline-2 focus-visible:outline-sage-accent">
          <StevePose pose={pose} poseKey={poseKey} towards={1}>
            <SteveCharacter mood={mood} size={42} title="Steve" />
          </StevePose>
        </button>
        <p ref={liveRef} role="status" aria-live="polite" className="sr-only" />
        <div data-steve-line className="min-w-0 flex-1">
          {bubble ? (
            <button type="button" key={bubble.id} onClick={() => setOpenId(expanded ? null : bubble.id)} aria-expanded={expanded}
              title={expanded ? undefined : 'Read all of it'}
              className="block w-full text-left text-sm leading-5 text-text-main line-clamp-2">
              {expanded ? 'Hide message' : bubble.text}
            </button>
          ) : (
            <button type="button" onClick={openPanel} className="block w-full truncate text-left text-sm text-text-muted">
              Ask Steve anything
            </button>
          )}
        </div>
        <button type="button" onClick={openPanel} aria-label="Chat with Steve" title="Chat with Steve"
          className="shrink-0 h-11 w-11 rounded-full bg-gradient-to-br from-sage-accent to-accent-2 text-white grid place-items-center shadow-lg shadow-black/30 hover:brightness-110">
          <MessageCircle className="h-5 w-5" />
        </button>
      </div>
    </div>
  );
}
