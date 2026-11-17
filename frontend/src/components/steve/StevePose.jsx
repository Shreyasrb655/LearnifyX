import { useEffect, useRef } from 'react';
import { useAnimate, useReducedMotion } from 'framer-motion';

// Soft springs: gestures settle smoothly instead of bouncing.
const SETTLE = { type: 'spring', stiffness: 170, damping: 20, mass: 0.9 };
const LEAN = { type: 'spring', stiffness: 120, damping: 16 };
const REST = { x: 0, y: 0, rotate: 0, scaleX: 1, scaleY: 1 };

// Each pose: the gesture to play ([values, transition] pairs, run together).
function gesture(pose, towards) {
  switch (pose) {
    // A curious head-tilt with a small wobble, then held while he thinks.
    case 'think': return [[{ ...REST, rotate: [0, -8, -4, -6] }, { duration: 0.7, ease: 'easeOut' }]];
    // One pop and a little settle: pleased, not bouncy.
    case 'happy': return [[{ x: 0, y: [0, -12, 0, -4, 0], rotate: [0, -3, 2, 0], scaleX: [1, 0.97, 1.04, 1], scaleY: [1, 1.05, 0.96, 1] }, { duration: 0.75, ease: 'easeOut' }]];
    // Phase 9 CORRECT: a real jump with squash and stretch (his mood raises both arms + confetti).
    case 'celebrate': return [[{ x: 0, y: [0, 3, -20, 0, -7, 0], rotate: [0, 0, -4, 3, 0, 0], scaleX: [1, 1.06, 0.95, 1.05, 0.98, 1], scaleY: [1, 0.92, 1.08, 0.94, 1.02, 1] }, { duration: 0.9, ease: 'easeOut' }]];
    // Phase 9 WRONG, beat 1 (~400ms): "oops", a small lean back away from the scene. No jump.
    case 'oops': return [[{ x: -towards * 4, y: 0, rotate: -towards * 7, scaleX: 1, scaleY: [1, 1.03, 1] }, { duration: 0.32, ease: 'easeOut' }]];
    // Phase 9 WRONG, beat 2: a warm head tilt held, with a gentle side-to-side sway (never a bounce).
    case 'encourage': return [
      [{ x: 0, y: 0, scaleX: 1, scaleY: 1 }, SETTLE],
      [{ rotate: [5, 2, 6, 3, 5] }, { duration: 2.2, repeat: Infinity, ease: 'easeInOut' }],
    ];
    // Phase 9 2nd wrong in a row: lean toward the scene (the hint target) with the same gentle sway.
    case 'lean': return [
      [{ x: towards * 12, y: -2, scaleX: 1, scaleY: 1 }, LEAN],
      [{ rotate: [towards * 10, towards * 7, towards * 10] }, { duration: 1.8, repeat: Infinity, ease: 'easeInOut' }],
    ];
    // Lean toward the content and stay there until the pose ends.
    case 'point': return [[{ ...REST, x: towards * 10, y: -2, rotate: towards * 9 }, LEAN]];
    // Talking (scene lessons): a small lively bob that repeats for as long as he's speaking.
    case 'talk': return [
      [{ x: 0, rotate: 0, scaleX: 1 }, SETTLE],
      [{ y: [0, -3, 0, -1.5, 0], scaleY: [1, 1.025, 0.99, 1.01, 1] }, { duration: 0.9, repeat: Infinity, ease: 'easeInOut' }],
    ];
    // Settle back, then breathe slowly.
    default: return [
      [{ x: 0, y: 0, rotate: 0, scaleX: 1 }, SETTLE],
      [{ scaleY: [1, 1.018, 1] }, { duration: 3.4, repeat: Infinity, ease: 'easeInOut' }],
    ];
  }
}

/**
 * Body language for Steve, layered over his mood animation (steve.css moves his parts; this moves
 * the whole character). pose: idle | think | happy | celebrate | oops | encourage | lean | point | talk. poseKey replays a gesture
 * when the same pose fires twice. towards: -1 / 1, which way "point" leans (toward the content).
 * Idle adds a slow breath and an occasional blink at random intervals. Reduced motion: no gestures.
 */
export default function StevePose({ pose = 'idle', poseKey = 0, towards = -1, children }) {
  const reduce = useReducedMotion();
  const [scope, animate] = useAnimate();
  useRandomBlink(scope, !reduce && (pose === 'idle' || pose === 'point'));

  useEffect(() => {
    const el = scope.current;
    if (!el) return undefined;
    if (reduce) {
      animate(el, REST, { duration: 0 });
      return undefined;
    }
    const running = gesture(pose, towards).map(([values, transition]) => animate(el, values, transition));
    return () => running.forEach((a) => a.stop());
  }, [pose, poseKey, towards, reduce, animate, scope]);

  return (
    <div ref={scope} data-steve-pose={reduce ? 'idle' : pose} style={{ transformOrigin: '50% 100%' }}>
      {children}
    </div>
  );
}

/** Every 2.5-7s (sometimes twice in a row) mark the SVG so steve.css closes his eyes for a moment. */
function useRandomBlink(ref, on) {
  const timer = useRef(null);
  useEffect(() => {
    if (!on) return undefined;
    const svg = () => ref.current?.querySelector('svg.steve');
    const schedule = () => {
      timer.current = setTimeout(() => blink(Math.random() < 0.25), 2500 + Math.random() * 4500);
    };
    const blink = (twice) => {
      svg()?.setAttribute('data-blink', '');
      timer.current = setTimeout(() => {
        svg()?.removeAttribute('data-blink');
        if (twice) timer.current = setTimeout(() => blink(false), 160);
        else schedule();
      }, 130);
    };
    schedule();
    return () => {
      clearTimeout(timer.current);
      svg()?.removeAttribute('data-blink');
    };
  }, [ref, on]);
}
