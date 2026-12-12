import { ApiError } from './ApiError.js';

const MAX_ID = 2147483647;

/** A positive whole number in plain digits, or a 400. MySQL reads "1abc" and "1.5" as 1, so ids are checked before any query. */
export function parseId(value, name = 'id') {
  const n = /^\d{1,10}$/.test(String(value)) ? Number(value) : 0;
  if (n < 1 || n > MAX_ID) throw ApiError.badRequest(`Invalid ${name}`);
  return n;
}

/** Checks every numeric id in this router's paths. Call it right after creating the router. */
export function numericIds(router, names = ['id', 'topicId', 'attemptId', 'studentId']) {
  for (const name of names) {
    router.param(name, (req, res, next, value) => {
      parseId(value, name === 'id' ? 'id' : name.replace(/Id$/, ' id'));
      next();
    });
  }
  return router;
}
