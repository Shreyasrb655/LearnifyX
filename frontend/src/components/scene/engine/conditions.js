// Mission conditions over scene state (same grammar the content loader validates):
//   { path: 'a.b', op, value? } | { all: [...] } | { any: [...] } | { not: cond }
// ops: eq neq gt gte lt lte in includes set_eq len_eq len_gte truthy falsy

export function getPath(obj, path) {
  return String(path).split('.').reduce((v, k) => (v == null ? undefined : v[k]), obj);
}

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const asSet = (v) => new Set((Array.isArray(v) ? v : []).map(String));

export function evaluate(cond, state) {
  if (!cond || typeof cond !== 'object') return false;
  if (Array.isArray(cond.all)) return cond.all.every((c) => evaluate(c, state));
  if (Array.isArray(cond.any)) return cond.any.some((c) => evaluate(c, state));
  if (cond.not) return !evaluate(cond.not, state);
  const v = getPath(state, cond.path);
  const want = cond.value;
  switch (cond.op) {
    case 'eq': return same(v, want);
    case 'neq': return !same(v, want);
    case 'gt': return typeof v === 'number' && v > want;
    case 'gte': return typeof v === 'number' && v >= want;
    case 'lt': return typeof v === 'number' && v < want;
    case 'lte': return typeof v === 'number' && v <= want;
    case 'in': return Array.isArray(want) && want.some((w) => same(w, v));
    case 'includes': return Array.isArray(v) && v.some((x) => same(x, want));
    case 'set_eq': {
      const a = asSet(v);
      const b = asSet(want);
      return a.size === b.size && [...a].every((x) => b.has(x));
    }
    case 'len_eq': return (v?.length ?? 0) === want;
    case 'len_gte': return (v?.length ?? 0) >= want;
    case 'truthy': return Boolean(v);
    case 'falsy': return !v;
    default: return false;
  }
}
