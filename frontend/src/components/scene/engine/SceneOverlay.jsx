import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { Hand, Sparkles } from 'lucide-react';
import { CONFETTI, tint } from '../scenes/sceneColors';

// Drawn over the whole lesson area (scene + Steve): pulsing rings on highlighted elements
// ([data-scene-id]), Steve's ghost hand demo, and the mission-complete burst with the "+XP" pop.

function rectOf(root, id) {
  if (!root || !id) return null;
  const el = root.querySelector(`[data-scene-id="${CSS.escape(id)}"]`);
  if (!el) return null;
  const r = el.getBoundingClientRect();
  const o = root.getBoundingClientRect();
  if (r.width === 0 && r.height === 0) return null;
  return { x: r.left - o.left, y: r.top - o.top, w: r.width, h: r.height, cx: r.left - o.left + r.width / 2, cy: r.top - o.top + r.height / 2 };
}

/** Follows elements as they move (animations, scrolling, resizes) while anything is shown. */
function useRects(rootRef, ids, active) {
  const [rects, setRects] = useState({});
  const key = ids.join('|');
  useEffect(() => {
    if (!active || !ids.length) {
      setRects({});
      return undefined;
    }
    let raf;
    let last = '';
    const tick = () => {
      const next = Object.fromEntries(ids.map((id) => [id, rectOf(rootRef.current, id)]));
      const sig = JSON.stringify(next);
      if (sig !== last) {
        last = sig;
        setRects(next);
      }
      raf = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, active, rootRef]);
  return rects;
}

function GhostHand({ rootRef, originId, demo, onDone }) {
  const reduce = useReducedMotion();
  const [path, setPath] = useState(null);
  useEffect(() => {
    const root = rootRef.current;
    const origin = rectOf(root, originId);
    const from = rectOf(root, demo.tap ?? demo.drag?.[0]);
    const to = demo.drag ? rectOf(root, demo.drag[1]) : null;
    if (!from) {
      onDone();
      return;
    }
    setPath({ origin: origin ?? { cx: from.cx + 120, cy: from.cy + 80 }, from, to });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [demo]);
  if (!path) return null;
  const { origin, from, to } = path;
  const pts = to
    ? { x: [origin.cx, from.cx, from.cx, to.cx, to.cx, to.cx], y: [origin.cy, from.cy, from.cy, to.cy, to.cy, to.cy], scale: [1, 1, 0.82, 0.82, 1, 1], opacity: [0, 1, 1, 1, 1, 0] }
    : { x: [origin.cx, from.cx, from.cx, from.cx, from.cx], y: [origin.cy, from.cy, from.cy, from.cy, from.cy], scale: [1, 1, 0.8, 1, 1], opacity: [0, 1, 1, 1, 0] };
  const times = to ? [0, 0.3, 0.4, 0.78, 0.86, 1] : [0, 0.45, 0.6, 0.75, 1];
  return (
    <motion.div data-testid="ghost-hand" className="absolute z-[45] pointer-events-none -ml-3 -mt-1" initial={{ x: origin.cx, y: origin.cy, opacity: 0 }}
      animate={pts} transition={{ duration: reduce ? 0.01 : to ? 2.6 : 1.8, times, ease: 'easeInOut' }} onAnimationComplete={onDone}>
      <div className="relative">
        <Hand className="h-9 w-9 text-scene-frontier-ink" style={{ filter: `drop-shadow(0 2px 6px ${tint('scrim', 50)})` }} fill={tint('frontier', 35)} strokeWidth={1.8} />
        {to && <span className="absolute -left-2 -top-2 h-4 w-4 rounded-full bg-scene-accent/80 animate-ping" />}
      </div>
    </motion.div>
  );
}

function Burst({ burst }) {
  return (
    <div className="absolute z-[46] pointer-events-none left-[38%] top-[90px]" data-testid="mission-burst">
      {Array.from({ length: 14 }, (_, i) => {
        const a = (i / 14) * Math.PI * 2;
        return (
          <motion.span key={i} className="absolute h-2 w-2 rounded-sm" style={{ background: CONFETTI[i % CONFETTI.length] }}
            initial={{ x: 0, y: 0, opacity: 1, rotate: 0 }} animate={{ x: Math.cos(a) * 90, y: Math.sin(a) * 60 + 30, opacity: 0, rotate: 200 }}
            transition={{ duration: 1.1, ease: 'easeOut' }} />
        );
      })}
      <motion.div initial={{ y: 0, opacity: 0, scale: 0.6 }} animate={{ y: -46, opacity: [0, 1, 1, 0], scale: 1 }} transition={{ duration: 1.6, times: [0, 0.15, 0.75, 1] }}
        className="absolute -translate-x-1/2 whitespace-nowrap text-2xl font-black text-scene-frontier-ink drop-shadow">
        +{burst.xp} XP
      </motion.div>
      {burst.label && (
        <motion.div initial={{ y: 10, opacity: 0 }} animate={{ y: 18, opacity: [0, 1, 1, 0] }} transition={{ duration: 2.2, times: [0, 0.15, 0.8, 1] }}
          className="absolute -translate-x-1/2 mt-6 whitespace-nowrap inline-flex items-center gap-1.5 rounded-full bg-scene-accent px-3 py-1 text-sm font-bold text-scene-on-accent shadow-lg">
          <Sparkles className="h-4 w-4" /> {burst.label}
        </motion.div>
      )}
    </div>
  );
}

export default function SceneOverlay({ rootRef, highlight, demo, onDemoDone, burst, originId = 'steve-stage-avatar' }) {
  const rects = useRects(rootRef, highlight, highlight.length > 0);
  const demoDone = useRef(onDemoDone);
  useEffect(() => { demoDone.current = onDemoDone; });
  return (
    <div className="pointer-events-none absolute inset-0 z-40" aria-hidden>
      {highlight.map((id) => {
        const r = rects[id];
        if (!r) return null;
        return (
          <motion.div key={id} data-testid="scene-highlight" data-for={id} className="absolute rounded-xl border-[3px] border-scene-frontier"
            initial={{ opacity: 0, scale: 1.15 }} animate={{ opacity: [0.95, 0.45, 0.95], scale: 1 }}
            transition={{ opacity: { duration: 1.3, repeat: Infinity }, scale: { duration: 0.25 } }}
            style={{ left: r.x - 6, top: r.y - 6, width: r.w + 12, height: r.h + 12, boxShadow: `0 0 0 4px ${tint('frontier', 18)}, 0 0 24px ${tint('frontier', 35)}` }} />
        );
      })}
      <AnimatePresence>
        {demo && <GhostHand key={demo.n} rootRef={rootRef} originId={originId} demo={demo} onDone={() => demoDone.current?.()} />}
      </AnimatePresence>
      <AnimatePresence>
        {burst && <Burst key={burst.n} burst={burst} />}
      </AnimatePresence>
    </div>
  );
}
