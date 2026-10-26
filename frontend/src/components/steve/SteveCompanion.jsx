import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router';
import { MessageCircle, X } from 'lucide-react';
import SteveCharacter from './SteveCharacter';
import SteveChatPanel from './SteveChatPanel';
import { useSteve } from './steveContext';
import { steveEvents } from './steveBus';
import { STEVE_LINES, pickLine } from './steveLines';

const SIZE = 88; // character width in px
const HEIGHT = Math.round(SIZE * (148 / 140));
const MARGIN = 8;
const POS_KEY = 'steve:position';
const DEFAULT_POS = { right: 20, bottom: 20 };

function clamp({ right, bottom }) {
  const maxRight = Math.max(MARGIN, window.innerWidth - SIZE - MARGIN);
  const maxBottom = Math.max(MARGIN, window.innerHeight - HEIGHT - MARGIN);
  return {
    right: Math.min(Math.max(right, MARGIN), maxRight),
    bottom: Math.min(Math.max(bottom, MARGIN), maxBottom),
  };
}

function readPos() {
  try {
    const saved = JSON.parse(localStorage.getItem(POS_KEY));
    if (Number.isFinite(saved?.right) && Number.isFinite(saved?.bottom)) return clamp(saved);
  } catch {
    // no storage (private mode etc.): use the default corner
  }
  return clamp(DEFAULT_POS);
}

function savePos(pos) {
  try {
    localStorage.setItem(POS_KEY, JSON.stringify(pos));
  } catch {
    // position just won't persist
  }
}

/**
 * The floating Steve companion, mounted once in StudentLayout so he's on every student page.
 * Anchored bottom-right, draggable (position remembered), click to say hi, and the chat button
 * expands him into the full chat panel (grounded in the open lesson, if any).
 */
export default function SteveCompanion() {
  const steve = useSteve();
  const { pathname } = useLocation();
  const [pos, setPos] = useState(readPos);
  const posRef = useRef(pos);
  const drag = useRef(null);

  useEffect(() => {
    steveEvents.onRouteChange(pathname);
  }, [pathname]);

  useEffect(() => {
    const onResize = () => setPos((p) => (posRef.current = clamp(p)));
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const say = steve?.say;
  const poke = useCallback(() => say?.(pickLine(STEVE_LINES.poke)), [say]);

  if (!steve) return null;
  const { mood, bubble, dismissBubble, panelOpen, openPanel, closePanel, topic } = steve;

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
    const next = clamp({ right: d.start.right - dx, bottom: d.start.bottom - dy });
    posRef.current = next;
    setPos(next);
  };
  const onPointerUp = () => {
    const d = drag.current;
    drag.current = null;
    if (!d) return;
    if (d.moved) savePos(posRef.current);
    else poke();
  };
  const onKeyDown = (e) => {
    // Arrow keys move him for keyboard users; Enter/Space (a click) says hi.
    const step = e.shiftKey ? 40 : 12;
    const moves = { ArrowLeft: [step, 0], ArrowRight: [-step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] };
    const m = moves[e.key];
    if (!m) return;
    e.preventDefault();
    const next = clamp({ right: posRef.current.right + m[0], bottom: posRef.current.bottom + m[1] });
    posRef.current = next;
    setPos(next);
    savePos(next);
  };

  if (panelOpen) {
    return (
      <div className="fixed z-40 right-2 bottom-2 sm:right-4 sm:bottom-4 w-[calc(100vw-1rem)] sm:w-[24rem] h-[min(36rem,calc(100dvh-5rem))]">
        <SteveChatPanel variant="floating" topicId={topic?.id ?? null} topicName={topic?.name ?? null} onClose={closePanel} />
      </div>
    );
  }

  // Bubble above Steve, or below him when he's been dragged near the top.
  const bubbleBelow = pos.bottom > window.innerHeight - HEIGHT - 140;

  return (
    <div className="fixed z-40" style={{ right: pos.right, bottom: pos.bottom, width: SIZE }}>
      {bubble && (
        <div role="status" aria-live="polite" key={bubble.id}
          className={`steve-bubble absolute right-0 w-max max-w-[15rem] rounded-2xl border border-card-border bg-card-bg px-3.5 py-2.5 text-sm text-text-main shadow-xl shadow-black/30 ${
            bubbleBelow ? 'top-full mt-2 rounded-tr-sm' : 'bottom-full mb-2 rounded-br-sm'}`}>
          <div className="flex items-start gap-2">
            <p className="leading-snug">{bubble.text}</p>
            <button type="button" onClick={dismissBubble} aria-label="Dismiss"
              className="-mr-1 -mt-0.5 p-0.5 rounded text-text-muted hover:text-text-main shrink-0">
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          {bubble.action?.type === 'openChat' && (
            <button type="button" onClick={() => { dismissBubble(); openPanel(); }}
              className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-sage-accent px-3 py-1 text-xs font-semibold text-btn-primary-text hover:bg-sage-accent/90">
              <MessageCircle className="h-3.5 w-3.5" /> {bubble.action.label}
            </button>
          )}
        </div>
      )}

      <button type="button" aria-label="Steve, your learning buddy. Click to say hi, drag or use arrow keys to move."
        onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp}
        onPointerCancel={() => { drag.current = null; }}
        onKeyDown={onKeyDown}
        onClick={(e) => { if (e.detail === 0) poke(); /* keyboard activation; pointer clicks are handled on pointerup */ }}
        className="block cursor-grab active:cursor-grabbing touch-none rounded-2xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sage-accent drop-shadow-[0_8px_16px_rgba(0,0,0,0.35)]">
        <SteveCharacter mood={mood} size={SIZE} title="Steve" />
      </button>

      <button type="button" onClick={openPanel} aria-label="Chat with Steve" title="Chat with Steve"
        className="absolute -top-1 -left-2 h-8 w-8 rounded-full bg-gradient-to-br from-sage-accent to-accent-2 text-white flex items-center justify-center shadow-lg shadow-black/30 ring-2 ring-app-bg hover:brightness-110">
        <MessageCircle className="h-4 w-4" />
      </button>
    </div>
  );
}
