import { useEffect, useRef } from 'react';
import { Rive } from '@rive-app/canvas-single';

const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** One Rive animation. It stops while it is not on the screen, and stands still for people who asked for less motion. */
export default function RivePic({ src, animation = 'Drift', label = '', still = 2.4, className = '' }) {
  const ref = useRef(null);
  useEffect(() => {
    const c = ref.current; if (!src) return undefined;
    let r; let gone = false; let seen = true; const fit = () => { if (!gone && c.dataset.ready && c.clientWidth) r.resizeDrawingSurfaceToCanvas(); };
    const go = () => { if (!gone && c.dataset.ready && !calm()) { if (seen) r.play(animation); else r.pause(animation); } };
    const ro = new ResizeObserver(fit); const io = new IntersectionObserver(([e]) => { seen = e.isIntersecting; go(); }, { rootMargin: '80px' });
    try {
      r = new Rive({ src, canvas: c, animations: animation, autoplay: true, onLoad() { if (gone) return; c.dataset.ready = 'yes'; fit(); if (calm()) { r.scrub(animation, still); r.pause(animation); } else go(); } });
      ro.observe(c); io.observe(c);
    } catch { /* the page works without the picture */ }
    return () => { gone = true; ro.disconnect(); io.disconnect(); r?.cleanup(); };
  }, [src, animation, still]);
  return <canvas key={`${src}${animation}`} ref={ref} className={className} {...(label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true })} />;
}
