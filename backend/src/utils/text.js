/** The text of a body field; anything that is not text counts as empty (an object must not become "[object Object]"). */
export const textOf = (v) => (typeof v === 'string' || typeof v === 'number' ? String(v) : '');
