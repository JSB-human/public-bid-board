import test from 'node:test';
import assert from 'node:assert/strict';
import { annualGroups } from './strategy.mjs';
import { isReplaced, takeoverFacts, takeoverRows, tierOf, renewalsOf, walkForward, winsByOrg } from './takeover.mjs';

const co = (n) => ({ bizno: String(n), name: `회사${n}` });
const res = (id, date, win, extra = {}) => ({ id, org: '가기관', title: `${date.slice(0, 4)}년 민원시스템 유지관리`, openedAt: `${date} 11:00:00`, amount: 3e8, award: '협상에의한계약', participants: 2, winner: co(win), bidders: [co(win), co(9)], ...extra });

test('공동으로 남아 있으면 바뀐 게 아니다', () => {
  assert.equal(isReplaced({ winner: co(1) }, { winner: co(2) }), true);
  assert.equal(isReplaced({ winner: co(1) }, { contract: { members: [co(2), co(1)] } }), false);
  assert.equal(isReplaced({ winner: co(1) }, { winner: co(1) }), false);
});
test('그 회차 전에 보이는 것만 조건으로 쓴다', () => {
  const gs = annualGroups([res('a', '2023-12-10', 1), res('b', '2024-12-10', 1), res('c', '2025-12-10', 2)]);
  const rows = takeoverRows(gs);
  assert.deepEqual(rows.map((r) => r.y), [0, 1]);
  assert.equal(rows[0].f.orgWins, 1);
  assert.equal(rows[1].f.orgWins, 2);
  assert.equal(rows[1].f.moved, false);
  assert.deepEqual(rows.map((r) => r.f.renew), [[0, 0], [1, 0]]); // 이번 회차 결과는 섞이지 않는다
  assert.deepEqual(takeoverFacts(gs[0], 2, winsByOrg(gs), Infinity, renewalsOf(gs)).renew, [2, 1]);
  const f = takeoverFacts(gs[0], 3, winsByOrg(gs), Infinity);
  assert.equal(f.moved, true);
  assert.equal(f.inc, '2');
  assert.deepEqual(f.rivals.map((r) => r.bizno), ['9']);
});
test('견적 경쟁은 따로 둔다', () => {
  assert.equal(tierOf(0.8, { lottery: true }), 'quote');
  assert.deepEqual([0.1, 0.25, 0.5].map((p) => tierOf(p, {})), ['low', 'mid', 'high']);
});
test('시험 구간은 겹치지 않고 처음 자료는 배우는 데만 쓴다', () => {
  const rows = Array.from({ length: 900 }, (_, i) => ({ day: new Date(Date.UTC(2024, 0, 1 + Math.floor(i / 3))).toISOString().slice(0, 10), y: i % 4 ? 0 : 1, x: [1, i % 7], id: i }));
  const seen = walkForward(rows);
  assert.equal(new Set(seen.map((r) => r.id)).size, seen.length);
  assert.ok(seen[0].id >= 400 && seen[0].day > rows[399].day);
});
