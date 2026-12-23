import test from 'node:test';
import assert from 'node:assert/strict';
import { outlook } from '../site/outlook.js';
import { outlookOk, outlookPairs } from './outlook.mjs';
import * as chance from './chance.mjs';

const near = (a, b, d) => assert.ok(Math.abs(a - b) <= d, `${a} ≉ ${b}`);

test('기대 금액은 확률 × 규모의 합이고 달별 합과 같다', () => {
  const o = outlook([{ p: 0.5, v: 200, month: '2027-01' }, { p: 0.1, v: 1000, month: '2027-02' }, { p: 0.3, v: 0, month: '2027-02' }]);
  assert.equal(o.n, 2);
  near(o.v, 200, 1e-9);
  near(Object.values(o.months).reduce((s, m) => s + m.v, 0), o.v, 1e-9);
});
test('확실한 것만 있으면 범위가 좁고, 같은 입력엔 늘 같은 답을 낸다', () => {
  const sure = outlook([{ p: 1, v: 100, month: 'a' }, { p: 1, v: 50, month: 'a' }]);
  assert.deepEqual([sure.lo, sure.hi, sure.wLo, sure.wHi], [150, 150, 2, 2]);
  const xs = Array.from({ length: 12 }, (_, i) => ({ p: 0.3, v: 100 + i, lo: 80, hi: 140, month: 'a' }));
  assert.deepEqual(outlook(xs), outlook(xs));
  const o = outlook(xs);
  assert.ok(o.lo < o.v && o.v < o.hi);
});
test('아무것도 안 고르면 0', () => {
  const o = outlook([]);
  assert.deepEqual([o.n, o.v, o.lo ?? 0, o.hi ?? 0], [0, 0, 0, 0]);
});
test('실제와 크게 어긋나면 싣지 않는다', () => {
  assert.equal(outlookOk(null), false);
  assert.equal(outlookOk({ said: 100, real: 102, inside: 84 }), true);
  assert.equal(outlookOk({ said: 140, real: 100, inside: 84 }), false);
  assert.equal(outlookOk({ said: 100, real: 100, inside: 60 }), false);
});
test('시험은 그날 뒤의 결과를 조건으로 쓰지 않는다', () => {
  const co = (n) => ({ bizno: String(n), name: `회사${n}` });
  const mk = (id, date, win, i) => ({ id, org: `기관${i}`, title: `${date.slice(0, 4)}년 민원${i}시스템 유지관리`, openedAt: `${date} 11:00:00`, amount: 3e8, award: '협상에의한계약', participants: 2, winner: co(win), bidders: [co(1), co(2)] });
  const past = [], next = [];
  for (let i = 0; i < 12; i++) {
    for (const y of [2023, 2024, 2025]) past.push(mk(`${y}-${i}`, `${y}-12-${10 + i}`, 1 + (i % 2), i));
    next.push(mk(`n${i}`, `2026-12-${10 + i}`, 1, i));
  }
  const T = Date.parse('2026-10-01T00:00:00+09:00');
  const a = outlookPairs([...past, ...next], T, chance, '2024-06-01').pairs;
  const b = outlookPairs([...past, ...next.map((r) => ({ ...r, winner: co(2) }))], T, chance, '2024-06-01').pairs;
  assert.ok(a.length > 0);
  assert.deepEqual(a.map((x) => [x.b, x.p, x.v]), b.map((x) => [x.b, x.p, x.v]));
  assert.notDeepEqual(a.map((x) => x.y), b.map((x) => x.y));
});
