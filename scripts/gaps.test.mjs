import test from 'node:test';
import assert from 'node:assert/strict';
import { findGaps } from './gaps.mjs';
const D = 864e5, now = Date.parse('2026-12-23T12:00:00+09:00');
const at = (ms) => ({ openedAt: new Date(ms + 9 * 36e5).toISOString().slice(0, 16).replace('T', ' ') });
const full = Array.from({ length: 1000 }, (_, d) => Array.from({ length: 5 }, () => at(now - d * D))).flat();
test('고르게 모였으면 빈틈이 없다', () => assert.deepEqual(findGaps(full, now), []));
test('중간 두 달이 비면 그 기간을 찾는다', () => {
  const holed = full.filter((r, i) => { const d = Math.floor(i / 5); return d < 35 || d > 91 || i % 5 === 0; });
  const g = findGaps(holed, now);
  assert.equal(g.length, 2);
  assert.ok(g.every((x) => x.n < x.usual * 0.5));
});
test('견줄 지난해 자료가 없으면 말하지 않는다', () => assert.deepEqual(findGaps(full.slice(0, 1000), now), []));
