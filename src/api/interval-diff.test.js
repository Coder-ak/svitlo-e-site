import assert from 'node:assert/strict';
import test from 'node:test';
import { intervalDurationDelta } from './interval-diff.ts';

test('reports a duration increase when the end boundary matches', () => {
  assert.equal(intervalDurationDelta([600, 930], [[720, 930]]), 120);
});

test('reports a duration decrease when the end boundary matches', () => {
  assert.equal(intervalDurationDelta([780, 930], [[720, 930]]), -60);
});

test('reports a duration change when the start boundary matches', () => {
  assert.equal(intervalDurationDelta([720, 960], [[720, 930]]), 30);
});

test('returns null when neither boundary matches', () => {
  assert.equal(intervalDurationDelta([600, 900], [[720, 1020]]), null);
});

test('returns null when there is no previous schedule', () => {
  assert.equal(intervalDurationDelta([600, 930], null), null);
  assert.equal(intervalDurationDelta([600, 930], undefined), null);
});

test('matches any previous interval sharing a boundary', () => {
  assert.equal(intervalDurationDelta([600, 930], [[480, 600], [720, 930]]), 120);
});
