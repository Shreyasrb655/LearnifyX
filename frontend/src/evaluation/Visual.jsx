import { useState } from 'react';
import { pickOne } from './levels.js';

// The pictures of the evaluation test. Each one gets the question, the answer so far and onChange. None of them knows or shows
// what is right.
const press = (f) => (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); f(); } };
/** Props of something in an SVG or a table that can be tapped. */
const tap = (on, label, f) => ({ role: 'button', tabIndex: 0, 'aria-pressed': on, 'aria-label': label, onClick: f, onKeyDown: press(f), 'data-pick': '' });

function Table({ q, t, answer, onChange }) {
  const rows = t.pick === 'rows'; const cols = t.pick === 'cols'; const on = (id) => answer?.includes(id) ?? false;
  return (
    <div className="ev-table">
      <table>
        <caption>{t.name}</caption>
        <thead><tr>{t.cols.map((c) => { const id = `${t.name}.${c}`; return <th key={c} scope="col" className={cols && on(id) ? 'on' : ''}>{cols ? <button type="button" aria-pressed={on(id)} data-pick="" data-id={id} onClick={() => onChange(pickOne(q, answer, id))}>{c}</button> : c}</th>; })}</tr></thead>
        <tbody>
          {t.rows.map((r) => {
            const cells = r.cells.map((c, i) => <td key={t.cols[i]} className={`${c === 'NULL' ? 'null' : ''} ${cols && on(`${t.name}.${t.cols[i]}`) ? 'on' : ''}`}>{c}</td>);
            return rows && !r.mark
              ? <tr key={r.id} className={`pick ${on(r.id) ? 'on' : ''}`} data-id={r.id} {...tap(on(r.id), `${t.name}: ${r.cells.join(', ')}`, () => onChange(pickOne(q, answer, r.id)))}>{cells}</tr>
              : <tr key={r.id} className={r.mark ? 'mark' : ''}>{cells}</tr>;
          })}
        </tbody>
      </table>
    </div>
  );
}

function Tables({ q, answer, onChange }) {
  const v = q.visual;
  return (
    <>
      {v.code && <pre className="ev-code">{v.code.join('\n')}</pre>}
      <div className="ev-tables">{v.tables.map((t) => <Table key={t.name} q={q} t={t} answer={answer} onChange={onChange} />)}</div>
      {v.chips && <div className="ev-chips">{v.chips.map((c) => { const at = answer?.indexOf(c) ?? -1; return <button key={c} type="button" data-pick="" data-id={c} aria-pressed={at >= 0} aria-label={at >= 0 ? `${c}, number ${at + 1}` : c} className={at >= 0 ? 'on' : ''} onClick={() => onChange(pickOne(q, answer, c))}><b>{at >= 0 ? at + 1 : ''}</b>{c}</button>; })}</div>}
      {v.slider && (
        <label className="ev-slider">
          <output>{answer == null ? 'Move the slider' : `${answer}${v.slider.unit}`}</output>
          <input type="range" min={v.slider.min} max={v.slider.max} step={v.slider.step} value={answer ?? v.slider.min} aria-label="Your answer" aria-valuetext={answer == null ? 'not set' : `${answer}${v.slider.unit}`} onChange={(e) => onChange(Number(e.target.value))} />
          <span><i>{v.slider.min}{v.slider.unit}</i><i>{v.slider.max}{v.slider.unit}</i></span>
        </label>
      )}
    </>
  );
}

/** Tap a card, then the place. With a mouse it can be dragged too. A card that is tapped again can go to another place. */
function Cards({ q, answer = {}, onChange }) {
  const v = q.visual; const [held, setHeld] = useState(null);
  const put = (zone, id = held) => { if (!id || !v.cards.some((c) => c.id === id)) return; const next = { ...answer }; if (zone) next[id] = zone; else delete next[id]; onChange(next); setHeld(null); };
  const card = (c) => <button key={c.id} type="button" data-card={c.id} draggable aria-pressed={held === c.id} className={`ev-card ${held === c.id ? 'held' : ''}`} onDragStart={(e) => { e.dataTransfer.setData('text/plain', c.id); setHeld(c.id); }} onClick={(e) => { e.stopPropagation(); setHeld(held === c.id ? null : c.id); }}>{c.text}</button>;
  const drop = (zone) => ({ onDragOver: (e) => e.preventDefault(), onDrop: (e) => { e.preventDefault(); put(zone, e.dataTransfer.getData('text/plain')); } });
  const left = v.cards.filter((c) => !answer[c.id]);
  return (
    <>
      {v.tables.length > 0 && <div className="ev-tables">{v.tables.map((t) => <Table key={t.name} t={t} />)}</div>}
      <div className="ev-tray" {...drop(null)}>{left.length ? left.map(card) : <p>Every card has a place. Tap a card if you want to move it.</p>}</div>
      <div className="ev-zones" style={{ '--n': v.zones.length }}>
        {v.zones.map((z) => (
          <div key={z.id} className={`ev-zone ${held ? 'open' : ''}`} {...drop(z.id)} onClick={() => put(z.id)}>
            <button type="button" data-zone={z.id} disabled={!held} onClick={(e) => { e.stopPropagation(); put(z.id); }}>{z.name}</button>
            {v.cards.filter((c) => answer[c.id] === z.id).map(card)}
          </div>
        ))}
      </div>
    </>
  );
}

const W = 760;
function Graph({ q, answer, onChange }) {
  const { nodes, edges, goal } = q.visual; const at = (k) => { const s = nodes[k]; const d = Math.floor(Math.log2(s + 1)); return [((s - (2 ** d - 1) + 0.5) / 2 ** d) * W, 46 + d * 96]; };
  return (
    <svg className="ev-graph" viewBox={`0 0 ${W} 386`} role="group" aria-label="Search tree">
      {edges.map(([a, b]) => { const [x1, y1] = at(a); const [x2, y2] = at(b); return <line key={a + b} x1={x1} y1={y1} x2={x2} y2={y2} />; })}
      {Object.keys(nodes).map((k) => {
        const [x, y] = at(k); const i = answer?.indexOf(k) ?? -1; const no = q.mode === 'order' && i >= 0 ? i + 1 : null;
        return (
          <g key={k} className={i >= 0 ? 'on' : ''} transform={`translate(${x} ${y})`} data-id={k} {...tap(i >= 0, `${k}${k === goal ? ', the goal' : ''}${no ? `, number ${no}` : ''}`, () => onChange(pickOne(q, answer, k)))}>
            <circle r="30" /><text y="9">{k}</text>
            {k === goal && <path className="star" transform="translate(0 47)" d="M0-13 4-4 13-4 6 3 9 12 0 7-9 12-6 3-13-4-4-4Z" />}
            {no && <><circle className="no" cx="27" cy="-22" r="15" /><text className="no" x="27" y="-16">{no}</text></>}
          </g>
        );
      })}
    </svg>
  );
}

function Grid({ q, answer, onChange }) {
  const { size, cells } = q.visual; const S = 104; const H = size * S;
  return (
    <svg className="ev-grid" viewBox={`-4 -4 ${H + 8} ${H + 8}`} role="group" aria-label="Cave of 4 by 4 squares">
      {cells.map((c) => {
        const [x, y] = c.id.split(',').map(Number); const on = answer?.includes(c.id);
        return (
          <g key={c.id} className={c.seen ? 'seen' : on ? 'on' : ''} transform={`translate(${(x - 1) * S} ${(size - y) * S})`} data-id={c.id} {...(c.seen ? { 'aria-label': `Square ${c.id}, visited: ${c.text}`, role: 'img' } : tap(on, `Square ${c.id}`, () => onChange(pickOne(q, answer, c.id))))}>
            <rect x="3" y="3" width={S - 6} height={S - 6} rx="14" /><text className="at" x="13" y="24">{c.id}</text>
            {c.text.split(', ').filter(Boolean).map((t, i) => <text key={t} x={S / 2} y={58 + i * 24}>{t}</text>)}
          </g>
        );
      })}
    </svg>
  );
}

// One step is as long across as it is up: a question here is about distance, so the picture must show the real one.
const STEP = 56; const LEFT = 30; const AREA = { w: LEFT + 11 * STEP, h: 7.7 * STEP + 52 };
function Plot({ q, answer, onChange }) {
  const { points, line, query, x, y } = q.visual; const X = (v) => LEFT + v * STEP; const FLOOR = 7.7 * STEP + 18; const Y = (v) => FLOOR - v * STEP;
  return (
    <>
      <svg className="ev-plot" viewBox={`0 0 ${AREA.w} ${AREA.h}`} preserveAspectRatio="xMidYMid meet" role="group" aria-label={`${x} against ${y}`}>
        <path className="axis" d={`M${LEFT + 20} 8V${FLOOR}H${AREA.w - 6}`} />{Array.from({ length: 10 }, (_, i) => <text key={i} className="tick" x={X(i + 1)} y={FLOOR + 23}>{i + 1}</text>)}{Array.from({ length: 7 }, (_, i) => <text key={i} className="tick" x={LEFT + 4} y={Y(i + 1) + 5}>{i + 1}</text>)}
        {line && <><path className="line" d={`M${X(line)} 8V${FLOOR}`} /><text className="side" x={X(line) - 12} y="26" textAnchor="end">fail</text><text className="side" x={X(line) + 12} y="26">pass</text></>}
        {points.map((p) => { const on = answer?.includes(p.id); return <g key={p.id} className={`${p.c} ${on ? 'on' : ''}`} transform={`translate(${X(p.x)} ${Y(p.y)})`} data-id={p.id} {...tap(on, `${p.c}: ${x} ${p.x}, ${y} ${p.y}`, () => onChange(pickOne(q, answer, p.id)))}><circle className="hit" r="25" /><circle className="ring" r="21" />{p.c === 'pass' ? <circle r="13" /> : <rect x="-12" y="-12" width="24" height="24" rx="3" />}</g>; })}
        {query && <g className="query" transform={`translate(${X(query.x)} ${Y(query.y)})`}><circle r="17" /><text y="8">?</text></g>}
      </svg>
      <p className="ev-key"><i className="pass" /> passed <i className="fail" /> failed <span>Across: {x}. Up: {y}.</span></p>
    </>
  );
}

const KIND = { tables: Tables, cards: Cards, graph: Graph, grid: Grid, plot: Plot };
export default function Visual(props) { const V = KIND[props.q.visual.kind]; return <V {...props} />; }
