// The guard that fails a suite when tests vanish without a failure (tests/lib/expected-tests.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import { missingTests, namesIn } from '../lib/expected-tests.mjs';

const source = { a: "test('one', () => {});\ntest('it\\'s two', () => {});\n", b: "test('three', () => {});\n" };
const expected = { total: 3, files: { a: 2, b: 1 } };
const check = (ran, src = source) => missingTests(expected, ran, (f) => src[f]);

test('guard: silent when every expected test ran, also when there are more', () => {
  assert.deepEqual(namesIn(source.a), ['one', "it's two"]);
  assert.deepEqual(check(['one', "it's two", 'three']), []);
  assert.deepEqual(check(['one', "it's two", 'three', 'four']), []);
});

test('guard: names a file that ran nothing or too little, even when the total is high enough', () => {
  assert.deepEqual(check(['one', "it's two", 'x']), ['b: no tests ran, expected 1']);
  assert.deepEqual(check(['one', 'three', 'x']), ['a: only 1 tests ran, expected 2']);
});

test('guard: a removed or skipped test and a low total are both reported', () => {
  assert.deepEqual(check(['one', 'three', 'x'], { ...source, a: "test('one', () => {});\ntest.skip('it\\'s two', () => {});\n" }), ['a: only 1 tests ran, expected 2']);
  assert.deepEqual(check(['one', "it's two"]), ['b: no tests ran, expected 1', 'Only 2 tests ran, expected at least 3']);
});
