import { useEffect } from 'react';

// personalise-fixes: nothing fixed may cover page content. Every bar fixed to the bottom of the screen
// (Steve's phone bar, the scene lesson's Steve dock) reports its real height here. The tallest one is
// published as --fixed-bottom on <html>: StudentLayout pads the page by it and the page's
// scroll-padding-bottom uses it, so the end of a page and anything scrolled into view stay above the bar.

const heights = new Map();
let nextId = 0;

function publish() {
  const max = Math.max(0, ...heights.values());
  document.documentElement.style.setProperty('--fixed-bottom', `${Math.ceil(max)}px`);
}

/** The visible height of the fixed bottom bars right now (0 when there are none). */
export function fixedBottomHeight() {
  return Math.max(0, ...heights.values());
}

/** Reserve room at the bottom of the page for this fixed element while it is mounted. */
export function useFixedBottom(ref, active = true) {
  useEffect(() => {
    const el = ref.current;
    if (!active || !el) return undefined;
    const id = nextId += 1;
    const measure = () => {
      const r = el.getBoundingClientRect();
      // only what actually sits on the screen counts (a bar hidden at this width reserves nothing)
      heights.set(id, r.height > 0 && r.top < window.innerHeight ? window.innerHeight - r.top : 0);
      publish();
    };
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
    ro?.observe(el);
    window.addEventListener('resize', measure);
    measure();
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', measure);
      heights.delete(id);
      publish();
    };
  }, [ref, active]);
}

/**
 * Bring an element fully into view above the fixed bottom bars, only when a bar covers part of it.
 * Used for the worked example's current step, so Steve's dock never hides the line he is saying.
 */
export function keepAboveFixedBottom(el) {
  if (!el || fixedBottomHeight() === 0) return;
  const r = el.getBoundingClientRect();
  const limit = window.innerHeight - fixedBottomHeight();
  if (r.bottom <= limit || r.top >= window.innerHeight) return;
  const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  window.scrollBy({ top: r.bottom - limit + 12, behavior: reduce ? 'auto' : 'smooth' });
}
