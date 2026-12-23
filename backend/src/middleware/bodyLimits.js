import { ApiError } from '../utils/ApiError.js';

/**
 * How many values a request body may hold, and how deep. The size limit alone is not enough: a megabyte can be
 * hundreds of thousands of empty objects, and the checks of a route look at every element of a list. One such request
 * held the whole server for minutes. The largest honest body, a hand-in, has a few hundred values.
 */
export const MAX_VALUES = 100000;
export const MAX_DEPTH = 40;

export function bodyInBounds(req, res, next) {
  let values = 0;
  let level = [req.body];
  for (let depth = 0; level.length; depth += 1) {
    if (depth > MAX_DEPTH) throw ApiError.badRequest('This request could not be read');
    const below = [];
    for (const v of level) {
      if (v === null || typeof v !== 'object') continue;
      const inside = Object.values(v);
      values += inside.length;
      if (values > MAX_VALUES) throw ApiError.badRequest('This request holds too much data');
      for (const x of inside) if (x !== null && typeof x === 'object') below.push(x);
    }
    level = below;
  }
  next();
}

/** Before the checks of each element: a list longer than any page sends is refused as a whole. */
export const listAtMost = (field, max, message) => (req, res, next) => {
  if (Array.isArray(req.body?.[field]) && req.body[field].length > max) throw ApiError.badRequest(message);
  next();
};
