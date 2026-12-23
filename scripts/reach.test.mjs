import test from 'node:test';
import assert from 'node:assert/strict';
import { reachTable, reachLow } from './reach.mjs';
import { reachTier } from '../site/outlook.js';

const rows = (tier, n, said, real) => Array.from({ length: n }, () => ({ tier, said, real }));

test('딴 횟수로 묶는다', () => {
  assert.deepEqual([undefined, 0, 1, 2, 3, 4, 9, 10, 200].map(reachTier), ['w0', 'w0', 'w1', 'w3', 'w3', 'w9', 'w9', 'w10', 'w10']);
});
test('전망 대비 실제 비율은 두 시점을 합쳐 낸다', () => {
  assert.deepEqual(reachTable([rows('w0', 60, 100, 50), rows('w0', 60, 100, 30)]), { w0: { n: 120, pct: 40, each: [50, 30] } });
});
test('두 시점이 크게 다르거나 회사가 적으면 싣지 않는다', () => {
  assert.deepEqual(reachTable([rows('w0', 60, 100, 90), rows('w0', 60, 100, 30)]), {});
  assert.deepEqual(reachTable([rows('w0', 60, 100, 50), rows('w0', 40, 100, 50)]), {});
  assert.deepEqual(reachTable([rows('w0', 60, 100, 0), rows('w0', 60, 100, 0)]), {});
});
test('두 시점 모두 낮은 묶음만 화면에 알린다', () => {
  assert.deepEqual(reachLow({ w0: { n: 9, pct: 40, each: [50, 30] }, w9: { n: 9, pct: 88, each: [129, 66] } }), { w0: { n: 9, pct: 40 } });
});
