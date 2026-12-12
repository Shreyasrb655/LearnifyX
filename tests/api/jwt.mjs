// Token helpers for the tests (the test secret exists only in tests/lib/env.mjs).
import { TEST_JWT_SECRET, backendRequire } from '../lib/env.mjs';

const jwt = backendRequire('jsonwebtoken');
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
export default {
  SECRET: TEST_JWT_SECRET,
  read: (t) => { const { iat, exp, ...p } = JSON.parse(Buffer.from(t.split('.')[1], 'base64url')); return p; },
  sign: (payload, secret, seconds = 3600) => jwt.sign(payload, secret, { expiresIn: seconds }),
  none: (payload) => `${b64({ alg: 'none', typ: 'JWT' })}.${b64(payload)}.`,
};
