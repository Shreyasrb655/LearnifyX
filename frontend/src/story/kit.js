// The motion kit. Boards below only say which pieces there are, where they stand and what is right. Everything that moves is here, once.
export const MOTION = { walk: { k: 46, c: 13 }, move: { k: 190, c: 23 }, soft: { k: 120, c: 20 }, pop: { k: 380, c: 19 } }; // spring: stiffness, damping
const NS = 'http://www.w3.org/2000/svg'; export const el = (t, a = {}, ...kids) => { const n = document.createElementNS(NS, t); for (const [k, v] of Object.entries(a)) if (v != null) n.setAttribute(k, v); n.append(...kids); return n; };
export const C = { card: '#33427a', line: '#8fa2ea', text: '#f5f7ff', dim: '#a9b6e6', orange: '#ffb45e', teal: '#5eead4', purple: '#c4a4ff', blue: '#63b3ff', yellow: '#ffd166', ok: '#34d399', bad: '#fb7185' };
class Spring { constructor(v, m = MOTION.move) { this.v = v; this.to = v; this.vel = 0; this.m = m; } step(dt) { const a = this.m.k * (this.to - this.v) - this.m.c * this.vel; this.vel += a * dt; this.v += this.vel * dt; if (Math.abs(this.to - this.v) < 0.002 && Math.abs(this.vel) < 0.01) { this.v = this.to; this.vel = 0; } return this.vel !== 0; } }
export class Stage {
  constructor(svg) { this.svg = svg; this.calm = matchMedia('(prefers-reduced-motion: reduce)').matches; this.timers = new Set(); this.clear(); let last = performance.now(); const loop = (t) => { const dt = Math.min(0.032, (t - last) / 1000); last = t; for (const p of this.pieces) p.step(dt, this.calm); for (const f of this.watch) f(); for (const s of [...this.sparks]) s(dt); this.film(dt); if (!this.dead) requestAnimationFrame(loop); }; requestAnimationFrame(loop); }
  destroy() { this.clear(); this.dead = true; }
  clear() { for (const t of this.timers) clearTimeout(t); this.timers.clear(); this.svg.replaceChildren(); this.pieces = []; this.watch = []; this.sparks = new Set(); this.under = el('g'); this.mid = el('g'); this.over = el('g', { 'pointer-events': 'none' }); this.svg.append(this.under, this.mid, this.over); }
  size(w, h) { this.w = w; this.h = h; this.cam = [w / 2, h / 2, 1].map((v) => new Spring(v, { k: 70, c: 16.5 })); this.svg.setAttribute('viewBox', `0 0 ${w} ${h}`); }
  /** The camera. look(x, y, 1.5) goes near, look() goes back. */
  look(x = this.w / 2, y = this.h / 2, z = 1, at = 0.5) { if (this.calm) return; const [hw, hh] = [this.w / z / 2, this.h / z / 2]; this.cam[0].to = Math.max(hw, Math.min(this.w - hw, x - (at - 0.5) * 2 * hw)); this.cam[1].to = Math.max(hh, Math.min(this.h - hh, y)); this.cam[2].to = z; }
  film(dt) { if (!this.cam) return; let m = false; for (const c of this.cam) { if (this.calm) c.v = c.to; m = c.step(dt) || m; } if (!m && !this.wasFilm) return; this.wasFilm = m; const z = Math.max(1, this.cam[2].v); const [w, h] = [this.w / z, this.h / z]; this.svg.setAttribute('viewBox', `${Math.max(0, Math.min(this.w - w, this.cam[0].v - w / 2)).toFixed(2)} ${Math.max(0, Math.min(this.h - h, this.cam[1].v - h / 2)).toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)}`); }
  rain(n = 70) { if (this.calm) return; const cs = ['#ef5d60', '#2aa198', '#ffcf33', '#8a6bd8', '#fff']; for (let i = 0; i < n; i += 1) { const c = el('rect', { width: 9, height: 14, rx: 2, fill: cs[i % 5] }); this.over.append(c); const x = ((i * 127) % n) / n * this.w; const v = this.h * (0.3 + (i % 7) * 0.05); let t = -(i % 11) * 0.12; const f = (dt) => { t += dt; const y = -20 + Math.max(0, t) * v; c.setAttribute('transform', `translate(${x + Math.sin(t * 3 + i) * 18} ${y}) rotate(${t * 220 + i * 40}) scale(${Math.cos(t * 7 + i)} 1)`); if (y > this.h + 20) { c.remove(); this.sparks.delete(f); } }; this.sparks.add(f); } }
  after(ms, f) { const t = setTimeout(() => { this.timers.delete(t); f(); }, this.calm ? Math.min(ms, 120) : ms); this.timers.add(t); }
  /** A pause for reading. It stays even when motion is off. */
  wait(ms, f) { const t = setTimeout(() => { this.timers.delete(t); f(); }, ms); this.timers.add(t); }
  /** The same as a promise. After clear() it never comes back, so an old lesson can not go on. */
  pause(ms) { return new Promise((r) => { this.wait(ms, r); }); }
  add(p) { this.pieces.push(p); this.mid.append(p.g); return p; }
  at(e) { const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(this.svg.getScreenCTM().inverse()); return { x: p.x, y: p.y }; }
  /** A line between two pieces. It follows them, and draws itself from a to b. */
  link(a, b, { color = C.line, width = 4, dash = null, draw = true } = {}) {
    const p = el('path', { fill: 'none', stroke: color, 'stroke-width': width, 'stroke-linecap': 'round', 'stroke-dasharray': dash }); this.under.append(p); const s = new Spring(draw ? 0 : 1, MOTION.soft); s.to = 1; const me = { p, s, show: 1, color: (c, w) => { p.setAttribute('stroke', c); if (w) p.setAttribute('stroke-width', w); }, remove: () => { s.to = 0; this.after(350, () => { p.remove(); this.watch.splice(this.watch.indexOf(f), 1); }); } };
    const f = () => { s.step(this.calm ? 1 : 0.016); if (this.calm) s.v = s.to; const [x1, y1] = [a.x.v + (me.ax ?? 0), a.y.v]; const [x2, y2] = [b.x.v + (me.bx ?? 0), b.y.v]; const t = Math.max(0, Math.min(1, s.v)); const X = x1 + (x2 - x1) * t; const Y = y1 + (y2 - y1) * t; p.setAttribute('d', me.curve ? `M${x1} ${y1} C${x1 + (X - x1) * 0.5} ${y1} ${x1 + (X - x1) * 0.5} ${Y} ${X} ${Y}` : `M${x1} ${y1}L${X} ${Y}`); p.style.opacity = t < 0.01 ? 0 : Math.min(a.o.v, b.o.v) * me.show; }; this.watch.push(f); return me;
  }
  burst(x, y, color = C.yellow, n = 12) { if (this.calm) return; for (let i = 0; i < n; i += 1) { const a = (i / n) * 6.283; const c = el('circle', { r: 3.5 + (i % 3), fill: i % 2 ? color : '#fff' }); this.over.append(c); let t = 0; const f = (dt) => { t += dt; const d = 62 * (1 - Math.exp(-5 * t)); c.setAttribute('cx', x + Math.cos(a) * d); c.setAttribute('cy', y + Math.sin(a) * d + 40 * t * t); c.style.opacity = Math.max(0, 1 - t / 0.7); if (t > 0.7) { c.remove(); this.sparks.delete(f); } }; this.sparks.add(f); } }
}
let uid = 0;
export class Piece {
  constructor(stage, { x, y, w = 120, h = 56, shape = 'card', label = '', sub = '', color = C.line, name = null, hide = false, big = false }) {
    Object.assign(this, { stage, w, h, home: { x, y }, id: (uid += 1) }); this.x = new Spring(x); this.y = new Spring(y); this.s = new Spring(hide ? 0.4 : 1, MOTION.pop); this.o = new Spring(hide ? 0 : 1, MOTION.soft); this.r = new Spring(0, MOTION.pop); this.hh = new Spring(h, MOTION.soft);
    this.g = el('g', { class: 'piece' }); this.ring = el('rect', { rx: 18, fill: 'none', stroke: C.yellow, 'stroke-width': 3, class: 'ring' }); const round = shape === 'node' || shape === 'dot'; this.round = round; this.rx = round ? 99 : 14;
    this.sh = el('rect', { fill: '#070c22', opacity: 0.35 }); this.body = el('rect', { fill: shape === 'slot' ? 'rgba(255,255,255,.045)' : C.card, stroke: color, 'stroke-width': 2.5, 'stroke-dasharray': shape === 'slot' ? '7 7' : null }); this.slot = shape === 'slot';
    this.t = el('text', { 'text-anchor': 'middle', fill: C.text, 'font-weight': 700, 'font-size': big ? 24 : 17 }); this.t2 = el('text', { 'text-anchor': 'middle', fill: color, 'font-size': 13.5, 'font-weight': 700 }); this.mark = el('path', { fill: 'none', stroke: '#fff', 'stroke-width': 3, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }); this.g.append(this.sh, this.ring, this.body, this.t, this.t2, this.mark); this.say(label, sub); if (name) this.g.setAttribute('aria-label', name); this.draw(); stage.add(this); if (hide) this.appear();
  }
  say(label, sub = '') { this.t.textContent = label; this.t2.textContent = sub; this.two = Boolean(sub); }
  step(dt, calm) { const all = [this.x, this.y, this.s, this.o, this.r, this.hh]; if (calm) { for (const a of all) { a.v = a.to; a.vel = 0; } this.draw(); return; } let moved = false; for (const a of all) moved = a.step(dt) || a.v !== a.to || moved; if (moved || this.dirty) { this.dirty = false; this.draw(); } }
  draw() { const h = this.hh.v; const w = this.w; this.g.setAttribute('transform', `translate(${this.x.v.toFixed(2)} ${this.y.v.toFixed(2)}) rotate(${this.r.v.toFixed(2)}) scale(${Math.max(0.01, this.s.v).toFixed(3)})`); this.g.style.opacity = Math.max(0, Math.min(1, this.o.v)); const box = (n, d, dy = 0) => { n.setAttribute('x', -w / 2 - d); n.setAttribute('y', this.base != null ? this.base - h - d + dy : -h / 2 - d + dy); n.setAttribute('width', w + 2 * d); n.setAttribute('height', Math.max(1, h + 2 * d)); n.setAttribute('rx', this.rx === 99 ? (w + 2 * d) / 2 : this.rx + d); }; box(this.body, 0); box(this.ring, 7); if (this.slot) this.sh.setAttribute('width', 0); else box(this.sh, 0, this.held ? 13 : 5); const cy = this.base != null ? this.base - 20 : 0; this.t.setAttribute('y', cy + (this.two ? -2 : 6)); this.t2.setAttribute('y', cy + 17); }
  // ---- the motions. Each one is used by every board.
  appear(delay = 0) { this.s.v = 0.4; this.o.v = 0; this.s.to = 0.4; this.o.to = 0; this.stage.after(delay, () => { this.s.to = 1; this.o.to = 1; }); return this; }
  moveTo(x, y, soft) { this.x.m = this.y.m = soft ? MOTION.soft : MOTION.move; this.x.to = x; this.y.to = y; return this; }
  pickUp() { this.held = true; this.s.to = 1.08; this.r.to = -2.5; if (this.stage.mid.lastChild !== this.g) this.stage.mid.append(this.g); }
  putDown() { this.held = false; this.s.to = 1; this.r.to = 0; }
  snapTo(x, y) { this.putDown(); this.moveTo(x, y); this.s.vel = 3; }
  reject() { this.putDown(); this.moveTo(this.home.x, this.home.y); this.flash(C.bad); if (!this.stage.calm) { this.x.vel = 900; [90, 180, 270].forEach((ms, i) => this.stage.after(ms, () => { this.x.vel = (i % 2 ? 1 : -1) * (700 - i * 170); })); } }
  hop(x, y, lift = 60) { const fromY = this.y.v; this.x.m = this.y.m = MOTION.move; this.x.to = x; this.y.to = Math.min(fromY, y) - lift; this.stage.after(190, () => { this.y.to = y; }); }
  pulse() { this.s.vel = 4.5; }
  fade(to = 0.22) { this.o.to = to; this.s.to = to < 0.1 ? 0.5 : 0.94; }
  back() { this.o.to = 1; this.s.to = 1; }
  flash(color) { const old = this.keep ?? this.body.getAttribute('stroke'); this.keep = old; this.body.setAttribute('stroke', color); this.stage.after(650, () => { this.body.setAttribute('stroke', this.keep); this.keep = null; }); }
  paint(fill, stroke) { if (fill) this.body.setAttribute('fill', fill); if (stroke) { this.keep = this.keep ? stroke : null; this.body.setAttribute('stroke', stroke); } }
  tick() { const k = this.w > 90 ? [this.w / 2 - 22, -this.h / 2 + 15] : [this.w / 2 - 9, -this.h / 2 + 7]; this.mark.setAttribute('d', `M${k[0] - 6} ${k[1]}l4 5 9 -10`); this.mark.setAttribute('stroke', C.ok); }
  glow(on) { this.ring.classList.toggle('on', Boolean(on)); }
  grow(h) { this.hh.to = h; }
  /** Tap, drag, or the keyboard. drop(x, y) after a drag, tap() for the rest. */
  touch({ tap, drop }) {
    const g = this.g; g.setAttribute('tabindex', 0); g.setAttribute('role', 'button'); g.classList.add('live'); g.onkeydown = (e) => { if (['Enter', ' '].includes(e.key)) { e.preventDefault(); tap?.(); } }; let from = null;
    g.onpointerdown = (e) => { from = { ...this.stage.at(e), px: this.x.to, py: this.y.to, far: false }; if (drop) this.pickUp(); g.setPointerCapture(e.pointerId); };
    g.onpointermove = (e) => { if (!from || !drop) return; const p = this.stage.at(e); if (Math.hypot(p.x - from.x, p.y - from.y) > 7) from.far = true; if (from.far) { this.x.m = this.y.m = { k: 900, c: 52 }; this.x.to = from.px + p.x - from.x; this.y.to = from.py + p.y - from.y; this.r.to = Math.max(-8, Math.min(8, this.x.vel / 90)); } };
    g.onpointerup = (e) => { if (!from) return; const f = from; from = null; this.putDown(); if (f.far) drop(this.stage.at(e)); else tap?.(); }; g.onpointercancel = () => { if (from) { from = null; this.putDown(); this.moveTo(this.home.x, this.home.y); } };
  }
  still() { const g = this.g; g.removeAttribute('tabindex'); g.removeAttribute('role'); g.classList.remove('live'); g.onpointerdown = g.onpointermove = g.onpointerup = g.onkeydown = null; }
  has(p, m = 14) { return Math.abs(p.x - this.x.to) < this.w / 2 + m && Math.abs(p.y - this.y.to) < this.h / 2 + m; }
}
