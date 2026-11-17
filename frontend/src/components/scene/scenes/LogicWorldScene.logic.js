// Scene logic for LogicWorldScene (Knowledge Representation and Logic, all chapters): a small world of
// objects (shape, colour, size) and logic statements about it that light up true or false as the world
// changes. Statements are written in a tiny syntax and parsed here:
//   atoms  Red(a)  Square(x)      connectives  !  &  |  ->      quantifiers  forall x ...  exists x ...
// Precedence: ! binds tightest, then &, then |, then -> (right-associative). Tapping an object changes
// the attribute the current tool names; the 'pick' tool just selects it. In builder mode (chapter 3)
// the student chooses the quantifier and connective of "Q x (Square(x) C Red(x))". No React.

export const COLORS = ['red', 'blue', 'green'];
export const SHAPES = ['circle', 'square', 'triangle'];
export const SIZES = ['big', 'small'];
const PRED = {
  Red: (o) => o.color === 'red', Blue: (o) => o.color === 'blue', Green: (o) => o.color === 'green',
  Circle: (o) => o.shape === 'circle', Square: (o) => o.shape === 'square', Triangle: (o) => o.shape === 'triangle',
  Big: (o) => o.size === 'big', Small: (o) => o.size === 'small',
};

// ---------- parsing ----------
function tokenize(src) {
  const out = [];
  const re = /\s*(->|forall|exists|[A-Za-z]+|[()!&|,])/y;
  let m;
  while (re.lastIndex < src.length && (m = re.exec(src))) out.push(m[1]);
  return out;
}

export function parse(src) {
  const t = tokenize(src);
  let i = 0;
  const peek = () => t[i];
  const eat = (x) => {
    if (x !== undefined && t[i] !== x) throw new Error(`expected ${x} at ${i} in "${src}"`);
    return t[i++];
  };
  function imp() {
    const left = or();
    if (peek() === '->') { eat('->'); return { op: 'imp', a: left, b: imp() }; }
    return left;
  }
  function or() {
    let left = and();
    while (peek() === '|') { eat('|'); left = { op: 'or', a: left, b: and() }; }
    return left;
  }
  function and() {
    let left = unary();
    while (peek() === '&') { eat('&'); left = { op: 'and', a: left, b: unary() }; }
    return left;
  }
  function unary() {
    const tok = peek();
    if (tok === '!') { eat('!'); return { op: 'not', a: unary() }; }
    if (tok === 'forall' || tok === 'exists') {
      eat();
      const v = eat();
      return { op: tok, v, body: unary() };
    }
    if (tok === '(') { eat('('); const e = imp(); eat(')'); return e; }
    const name = eat();
    eat('(');
    const arg = eat();
    eat(')');
    if (!PRED[name]) throw new Error(`unknown predicate ${name}`);
    return { op: 'atom', pred: name, arg };
  }
  const tree = imp();
  if (i !== t.length) throw new Error(`trailing tokens in "${src}"`);
  return tree;
}

const SYM = { and: '∧', or: '∨', imp: '→' };
export function show(e, top = true) {
  switch (e.op) {
    case 'atom': return `${e.pred}(${e.arg})`;
    case 'not': return `¬${show(e.a, false)}`;
    case 'forall': return `∀${e.v} ${show(e.body, false)}`;
    case 'exists': return `∃${e.v} ${show(e.body, false)}`;
    default: {
      const s = `${show(e.a, false)} ${SYM[e.op]} ${show(e.b, false)}`;
      return top ? s : `(${s})`;
    }
  }
}

// ---------- evaluation ----------
export function evalIn(e, objects, env = {}) {
  switch (e.op) {
    case 'atom': {
      const o = objects.find((x) => x.id === (env[e.arg] ?? e.arg));
      return Boolean(o && PRED[e.pred](o));
    }
    case 'not': return !evalIn(e.a, objects, env);
    case 'and': return evalIn(e.a, objects, env) && evalIn(e.b, objects, env);
    case 'or': return evalIn(e.a, objects, env) || evalIn(e.b, objects, env);
    case 'imp': return !evalIn(e.a, objects, env) || evalIn(e.b, objects, env);
    case 'forall': return objects.every((o) => evalIn(e.body, objects, { ...env, [e.v]: o.id }));
    case 'exists': return objects.some((o) => evalIn(e.body, objects, { ...env, [e.v]: o.id }));
    default: return false;
  }
}

/** For a quantified statement: which objects satisfy its body (witnesses / counterexamples). */
export function perObject(e, objects) {
  if (e.op === 'not') return perObject(e.a, objects);
  if (e.op !== 'forall' && e.op !== 'exists') return null;
  return Object.fromEntries(objects.map((o) => [o.id, evalIn(e.body, objects, { [e.v]: o.id })]));
}

export const builderSource = (quant, conn) => `${quant} x (Square(x) ${conn === 'imp' ? '->' : '&'} Red(x))`;

// ---------- scene ----------
const init = (config = {}) => ({
  objects: (config.objects ?? []).map((o) => ({ ...o })),
  start: config.objects ?? [],
  statements: config.statements ?? [],   // [{ id, src }]
  builder: Boolean(config.builder),
  quant: config.quant ?? 'forall',
  conn: config.conn ?? 'and',
  tool: config.tool ?? 'color',
  picked: null,
});

const next = (list, v) => list[(list.indexOf(v) + 1) % list.length];

function reduce(state, action) {
  switch (action.type) {
    case 'tapObject': {
      const o = state.objects.find((x) => x.id === action.id);
      if (!o) return { state };
      if (state.tool === 'pick') return { state: { ...state, picked: action.id } };
      const field = { color: 'color', shape: 'shape', size: 'size' }[state.tool];
      const list = { color: COLORS, shape: SHAPES, size: SIZES }[state.tool];
      return { state: { ...state, objects: state.objects.map((x) => (x.id === o.id ? { ...x, [field]: next(list, x[field]) } : x)) } };
    }
    case 'setTool':
      if (!['color', 'shape', 'size', 'pick'].includes(action.tool)) return { state };
      return { state: { ...state, tool: action.tool } };
    case 'setQuant':
      if (!['forall', 'exists'].includes(action.quant)) return { state };
      return { state: { ...state, quant: action.quant } };
    case 'setConn':
      if (!['imp', 'and'].includes(action.conn)) return { state };
      return { state: { ...state, conn: action.conn } };
    case 'resetWorld':
      return { state: { ...state, objects: state.start.map((o) => ({ ...o })), picked: null, tool: action.tool ?? state.tool } };
    default:
      return { state };
  }
}

function derive(s) {
  const truth = {};
  const per = {};
  s.statements.forEach(({ id, src }) => {
    const e = parse(src);
    truth[id] = evalIn(e, s.objects);
    per[id] = perObject(e, s.objects);
  });
  let built = null;
  if (s.builder) {
    const e = parse(builderSource(s.quant, s.conn));
    built = { text: show(e), truth: evalIn(e, s.objects), per: perObject(e, s.objects) };
  }
  const colors = Object.fromEntries(s.objects.map((o) => [o.id, o.color]));
  const pickedObj = s.objects.find((o) => o.id === s.picked);
  return {
    truth,
    per,
    built,
    builtTrue: built ? built.truth : null,
    colors,
    shapes: Object.fromEntries(s.objects.map((o) => [o.id, o.shape])),
    nonBlueCount: s.objects.filter((o) => o.color !== 'blue').length,
    pickedColor: pickedObj ? pickedObj.color : null,
    pickedIsNotBlue: Boolean(pickedObj && pickedObj.color !== 'blue'),
  };
}

const word = (b) => (b ? 'TRUE' : 'false');

function narrate(action, prev, nextD) {
  if (action.type === 'tapObject' && nextD.tool !== 'pick') {
    const changed = Object.keys(nextD.truth).filter((id) => nextD.truth[id] !== prev.truth[id]);
    const o = nextD.objects.find((x) => x.id === action.id);
    const what = `${action.id} is now ${o.size} ${o.color} ${o.shape}.`;
    if (nextD.builder && nextD.builtTrue !== prev.builtTrue) return `${what} The statement turned ${word(nextD.builtTrue)}.`;
    if (changed.length) return `${what} ${changed.map((id) => `${id} turned ${word(nextD.truth[id])}`).join('; ')}.`;
    return what;
  }
  if (action.type === 'setConn' || action.type === 'setQuant') return nextD.built ? `${nextD.built.text}: ${word(nextD.built.truth)}.` : null;
  if (action.type === 'tapObject') return `Picked ${action.id}: it is ${nextD.pickedColor}.`;
  return null;
}

const clearSelection = (s) => ({ ...s, picked: null });

export { init, clearSelection, reduce, derive, narrate };
