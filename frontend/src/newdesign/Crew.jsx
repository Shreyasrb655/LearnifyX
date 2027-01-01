import { useEffect, useRef, useState } from 'react';
import { RuntimeLoader } from '@rive-app/canvas-single';
import file from './rive/crew.riv?url';
import Steve from './stills/Steve-idle.svg';
import Byte from './stills/Byte-idle.svg';
import Nova from './stills/Nova-idle.svg';
import Sage from './stills/Sage-idle.svg';
import Ember from './stills/Ember-idle.svg';
import Pip from './stills/Pip-idle.svg';
import SteveHides from './stills/Steve-private.svg';
import ByteHides from './stills/Byte-private.svg';
import NovaHides from './stills/Nova-private.svg';
import SageHides from './stills/Sage-private.svg';
import EmberHides from './stills/Ember-private.svg';
import PipHides from './stills/Pip-private.svg';

// The study crew (after GPT's Gaze.jsx). They look at the pointer and at the field in use, hide their eyes while a password is
// typed or shown, and jump when they are tapped. A tap is only for fun: it changes nothing in the account. Without motion, or when
// Rive can not start, there are two still pictures of each: looking, and hiding the eyes.
const STILL = { Steve, Byte, Nova, Sage, Ember, Pip };
const HIDES = { Steve: SteveHides, Byte: ByteHides, Nova: NovaHides, Sage: SageHides, Ember: EmberHides, Pip: PipHides };
const NAMES = Object.keys(STILL); const LESS = '(prefers-reduced-motion: reduce)';
const HELLO = { Steve: 'Hi! I am Steve. I learn with you.', Byte: 'Beep. I like queries.', Nova: 'Shine on!', Sage: 'Ask why. Always.', Ember: 'Warmed up and ready.', Pip: 'I find the shortest path.' };
const clamp = (x) => Math.min(1, Math.max(0, x)); const ease = (x) => x * x * (3 - 2 * x); const follow = (from, to, dt, rate) => from + (to - from) * -Math.expm1(-dt * rate);

export default function Crew({ hide = false }) {
  const root = useRef(null); const cover = useRef(hide); const hop = useRef({}); const [ready, setReady] = useState(false); const [said, setSaid] = useState(''); const [calm, setCalm] = useState(() => matchMedia(LESS).matches);
  useEffect(() => { const m = matchMedia(LESS); const on = () => setCalm(m.matches); m.addEventListener('change', on); return () => m.removeEventListener('change', on); }, []);
  cover.current = hide;
  useEffect(() => {
    setReady(false); if (calm) return undefined;
    let dead = false; let doc; let rt; let raf; let prev = 0; let time = 0; let point = null; let dirty = true; let seen = true; const rigs = [];
    const pointer = (e) => { if (e.pointerType !== 'touch' || e.type === 'pointerdown') point = [e.clientX, e.clientY]; };
    const focus = (e) => { if (e.target.matches?.('input,select')) { const b = e.target.getBoundingClientRect(); point = [b.left + b.width / 2, b.top + b.height / 2]; } };
    const measure = () => { dirty = true; };
    const draw = (now) => {
      if (dead) return; raf = rt.requestAnimationFrame(draw); if (!seen) { prev = 0; return; }
      const dt = prev ? Math.min(0.05, (now - prev) / 1000) : 0; prev = now; time += dt;
      for (const [i, s] of rigs.entries()) {
        const { art, r, canvas, clips } = s; if (dirty) s.box = canvas.getBoundingClientRect(); const b = s.box;
        const dx = point ? point[0] - b.left - b.width / 2 : 0; const dy = point ? point[1] - b.top - b.height * 0.55 : 0; const d = Math.hypot(dx, dy, 80); const c = cover.current;
        s.x = follow(s.x, c ? 0 : dx / d, dt, 18 + (i % 3)); s.y = follow(s.y, c ? 0 : dy / d, dt, 18 + (i % 3)); s.lean = follow(s.lean, s.x, dt, 7 + i * 0.35); s.lift = follow(s.lift, s.y, dt, 8);
        s.t = clamp(s.t + ((c ? 1 : -1) * dt) / (c ? 0.34 + i * 0.05 : 0.45 + i * 0.03)); // one after the other, like a wave
        const t = ease(s.t); const blink = clamp(1 - Math.abs(((time + i * 1.38) % (3.7 + i * 0.17)) - 0.94) / 0.085);
        const j = hop.current[NAMES[i]] ? (now - hop.current[NAMES[i]]) / 620 : 2; const up = j > 0 && j < 1 ? Math.sin(Math.PI * j) : 0;
        const pose = (name, v) => { const a = (clips[name] ??= new rt.LinearAnimationInstance(art.animationByName(name), art)); a.time = clamp(v); a.advance(0); a.apply(1); };
        pose('LookX', 0.5 + 0.5 * s.x); pose('LookY', 0.5 + 0.5 * s.y); pose('Lean', 0.5 + 0.48 * s.lean * (1 - t) + 0.2 * up * Math.sin(j * 12)); pose('Bob', 0.48 + 0.19 * Math.sin(time * 2.3 + i * 1.63) + 0.24 * s.lift + 0.09 * t); pose('Blink', Math.max(blink, clamp(t * 5))); pose('Shield', t);
        canvas.style.transform = up ? `translateY(${(-16 * up).toFixed(1)}%) scale(${(1 + 0.05 * up).toFixed(3)})` : '';
        art.advance(0); r.clear(); r.save(); r.align(rt.Fit.contain, rt.Alignment.center, { minX: 0, minY: 0, maxX: canvas.width, maxY: canvas.height }, art.bounds); art.draw(r); r.restore(); r.flush();
      }
      dirty = false;
    };
    const events = [['pointermove', pointer], ['pointerdown', pointer], ['focusin', focus], ['resize', measure], ['scroll', measure]];
    const io = new IntersectionObserver(([e]) => { seen = e.isIntersecting; });
    (async () => {
      rt = await RuntimeLoader.awaitInstance(); const bytes = new Uint8Array(await (await fetch(file)).arrayBuffer()); if (dead) return;
      doc = await rt.load(bytes, undefined, false); if (dead) { doc.unref(); return; }
      root.current.querySelectorAll('canvas').forEach((canvas, i) => rigs.push({ canvas, art: doc.artboardByName(NAMES[i]), r: rt.makeRenderer(canvas), clips: {}, x: 0, y: 0, lean: 0, lift: 0, t: 0 }));
      events.forEach(([k, f]) => addEventListener(k, f, true)); io.observe(root.current); raf = rt.requestAnimationFrame(draw); setReady(true);
    })().catch((e) => { if (!dead) { console.warn('The crew stands still', e); setReady(false); } });
    return () => {
      dead = true; if (raf) rt.cancelAnimationFrame(raf); io.disconnect(); events.forEach(([k, f]) => removeEventListener(k, f, true));
      for (const { clips, art, r } of rigs) { Object.values(clips).forEach((x) => x.delete()); art.delete(); r.delete(); } doc?.unref();
    };
  }, [calm]);
  return (
    <div className="crew" data-hiding={hide} data-moving={ready} ref={root} role="group" aria-label="The study crew">
      {NAMES.map((k) => (
        <button key={k} type="button" aria-label={`Say hello to ${k}`} onMouseDown={(e) => e.preventDefault()} onClick={() => { hop.current[k] = performance.now(); setSaid(k); }}>
          <span className="character"><canvas width="350" height="370" style={{ visibility: ready ? 'visible' : 'hidden' }} />{!ready && <img src={(hide ? HIDES : STILL)[k]} alt="" />}</span>
          <b>{k}</b>
        </button>
      ))}
      <p className="crew-says" aria-live="polite">{said ? HELLO[said] : 'Tap one to say hello.'}</p>
    </div>
  );
}
