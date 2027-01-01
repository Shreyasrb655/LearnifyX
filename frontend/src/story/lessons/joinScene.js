import { Actor, L, LOOKS, O, R, W, badge, cloud, fade, g, glow, office, person, tree } from '../art.js'; import { MOOD } from '../steve.js'; import { innerPairs } from '../logic.js';
const PAINT = [['#e8604c', '#b23f3a'], ['#1f9a94', '#14706f'], ['#e0952a', '#aa6a1c'], ['#6a55c9', '#43348f']];
export const SQL = (kind = 'INNER', left = 'employee') => ['SELECT e.fname, d.dname', left === 'employee' ? 'FROM employee e' : 'FROM department d', `${kind} JOIN ${left === 'employee' ? 'department d' : 'employee e'}`, 'ON e.ssn = d.mgr_ssn'];
/** The street. data = { emp: [{ n, id }], dept: [{ n, id }] }. Nobody here knows what is right: that comes from logic.js. */
export function joinScene(p, data, { kind = 'INNER', left = 'employee', title = 'Result' } = {}) {
  const { st } = p; const n = p.narrow; st.clear(); st.size(...(n ? [400, 480] : [1200, 640])); const [w, h] = [st.w, st.h]; const ground = n ? 285 : 425; const u = st.under;
  u.append(R(0, 0, w, h, 0, fade(st, '#6fc3f0', '#e9f8fb')), glow(st, n ? 350 : 1120, n ? 46 : 84, n ? 90 : 210, '#fff6c9'), O(n ? 350 : 1120, n ? 46 : 84, n ? 24 : 42, '#fff3b0'), cloud(n ? 30 : 390, n ? 34 : 58, n ? 0.5 : 0.9), cloud(n ? 210 : 800, n ? 20 : 44, n ? 0.4 : 0.75));
  for (let i = 0, x = 0; x < w; i += 1) { const bw = (n ? 34 : 74) + ((i * 29) % 40); const bh = (n ? 90 : 150) + ((i * 53) % 90); u.append(R(x, ground - bh, bw, bh, 4, i % 2 ? '#9fd6ec' : '#8fcbe5')); x += bw + 4; }
  u.append(R(0, ground, w, h, 0, fade(st, '#e9cfab', '#fbeedb')), ...Array.from({ length: 15 }, (_, i) => L(`M${w / 2 + (i - 7) * w * 0.085} ${ground}L${w / 2 + (i - 7) * w * 0.15} ${h}`, '#d6b88f', 2, { opacity: 0.55 })), R(0, ground, w, 9, 0, '#d9bd9a'), R(0, h - (n ? 26 : 32), w, 60, 0, '#59557d')); for (let x = 20; x < w; x += n ? 60 : 110) u.append(R(x, h - (n ? 13 : 18), n ? 28 : 54, 4, 2, '#f6e6a8')); if (!n) u.append(tree(372, ground + 8, 1));
  const m = data.dept.length; const area = n ? [4, 396] : [405, 1190]; const gap = (area[1] - area[0]) / m; const bw = Math.min(n ? 120 : 218, gap - (n ? 8 : 26)); const tall = [0.9, 1, 1.1, 0.95]; const len = Math.max(...data.dept.map((d) => d.n.length));
  const D = data.dept.map((d, i) => Object.assign(office(st, { x: area[0] + gap * (i + 0.5), base: ground, w: bw, h: (n ? 212 : 326) * tall[i], color: PAINT[i][0], dark: PAINT[i][1], name: d.n, id: d.id, len }), { i }));
  const H = n ? 112 : 138; const ey = ground + (n ? 84 : 78); const step = (n ? 392 : 790) / data.emp.length; const E = data.emp.map((e, i) => { const k = LOOKS[e.look ?? e.n] ?? Object.values(LOOKS)[i % 10]; const a = new Actor(st, { x: (n ? 4 : 395) + step * (i + 0.5), y: ey, w: Math.min(74, step), h: H, name: `${e.n}, badge ${e.id ?? 'NULL'}`, art: g({}, person(k, H, badge(String(e.id ?? 'NULL'), 14)), W(0, H / 2 + 19, e.n, n ? 16 : 19)) }).appear(i * 80); return Object.assign(a, { i, k, n: e.n, id: e.id }); });
  const S = p.scene = { D, E, data, pairs: [], kind, left, held: null,
    sql(hot = []) { p.code(SQL(S.kind, S.left), hot); },
    show(fresh = -1) { const A = (i) => (i == null ? '<span class="null">NULL</span>' : data.emp[i].n); const B = (i) => (i == null ? '<span class="null">NULL</span>' : data.dept[i].n); const open = S.edit ? '<th></th>' : ''; p.panel(`<table><caption>${title}: ${S.pairs.length} ${S.pairs.length === 1 ? 'row' : 'rows'}</caption><tr><th>fname</th><th>dname</th>${open}</tr>${S.pairs.map(([a, b], i) => `<tr class="${fresh >= 0 && i >= fresh ? 'fresh' : ''}"><td>${A(a)}</td><td>${B(b)}</td>${S.edit ? `<td><button data-x="${i}">Remove</button></td>` : ''}</tr>`).join('') || `<tr><td colspan="3" class="quiet">No rows yet</td></tr>`}</table>`); if (S.edit) for (const b of p.$('.panel').querySelectorAll('[data-x]')) b.onclick = () => S.edit(Number(b.dataset.x)); },
    hold(e) { S.held = S.held === e ? null : e; for (const q of E) { q.glow(q === S.held); q.s.to = q === S.held ? 1.1 : 1; } return S.held; },
    /** One employee walks to one door and the two numbers are compared. */
    async walk(e, d, { quick = false } = {}) {
      S.hold(null); const q = quick ? 0.6 : 1; const eq = e.id != null && d.id != null && e.id === d.id; S.sql(); st.mid.append(e.g); e.walkTo(d.x, ground - H / 2 + (n ? 40 : 58)); st.look(d.x, ground - 70, n ? 1.3 : 1.55, n ? 0.5 : 0.63); await st.pause(750 * q); S.sql([3]);
      const t = (x) => x ?? 'NULL'; d.say(e.id == null || d.id == null ? `${t(e.id)} = ${t(d.id)}?` : `${e.id} ${eq ? '=' : '≠'} ${d.id}`, eq ? 'ok' : e.id == null || d.id == null ? 'none' : 'bad'); if (eq) e.face('glad'); else e.flash(); await st.pause(1150 * q);
      if (eq) { S.pairs.push([e.i, d.i]); S.sql([0]); S.show(S.pairs.length - 1); d.seat(e.k); await st.pause(700 * q); } st.look(); e.goHome(); await st.pause(750 * q); e.face(); S.sql(); return eq; },
    has: (a, b) => S.pairs.some((x) => x[0] === a && x[1] === b),
    async nulls(list, side = 0) { const from = S.pairs.length; for (const i of list) { S.pairs.push(side ? [null, i] : [i, null]); } S.sql([2]); S.show(from); for (const i of list) { const q = side ? null : E[i]; if (q) { q.face('glad'); q.hop(q.home.x, q.home.y, 40); st.burst(q.home.x, q.home.y - 50, '#ffcf33', 9); } } await st.pause(900); for (const q of E) q.face(); },
    missing: () => innerPairs(data).filter(([a, b]) => !S.has(a, b)),
    /** emp(e) for a tap on a person, door(d) for a tap on a door, drop(e, d) after a drag. */
    touch({ emp, door, drop }) { for (const e of E) e.touch({ tap: () => !p.busy && emp?.(e), drop: drop ? (pt) => { const d = D.find((x) => x.hit(pt)); if (d && !p.busy) drop(e, d); else e.goHome(); } : undefined }); for (const d of D) { const f = () => !p.busy && door?.(d); d.zone.onclick = f; d.zone.onkeydown = (k) => { if (['Enter', ' '].includes(k.key)) { k.preventDefault(); f(); } }; } },
  };
  for (const e of E) st.mid.append(e.g); S.sql(); S.show(); return S;
}
/** Steve does the rest, one pair at a time. */
export const showPairs = (p, S, list) => list.map(([a, b]) => async () => { const [e, d] = [S.E[a], S.D[b]]; p.say(`${e.n} has ${e.id}. The manager of ${d.name} is ${d.id}. Equal, so this pair becomes a row.`, MOOD.point); await S.walk(e, d); });
