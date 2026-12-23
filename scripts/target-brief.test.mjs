import test from 'node:test';
import assert from 'node:assert/strict';
import { buildTargetBrief, headToHead } from './target-brief.mjs';

const row = (id, title, w, ids, date) => ({ id, org: '가기관', title, amount: 1e8, award: '협상에 의한 계약', status: '개찰완료', openedAt: `${date} 10:00:00`, participants: ids.length,
  bidders: ids.map((b) => ({ bizno: b, name: `${b}사` })), winner: { bizno: w, name: `${w}사`, amount: 9e7 } });
const results = [row('r1', '2025년 대표 홈페이지 유지관리', 'A', ['A', 'B'], '2025-01-10'), row('r2', '2026년 대표 홈페이지 유지관리', 'A', ['A', 'B', 'C'], '2026-01-10')];

test('맞대결은 둘 중 하나가 이긴 입찰만 센다', () => {
  const vs = headToHead(results, new Set(['A', 'B', 'C']));
  assert.deepEqual(vs.A, { B: [2, 0], C: [1, 0] });
  assert.deepEqual(vs.B, { A: [0, 2] }); // B 와 C 는 둘 다 졌으니 전적이 없다
});
test('공고 전 예측에도 지난번 결과와 참여 업체가 들어간다', () => {
  const f = { items: [{ id: 'r2', org: '가기관', baseTitle: '2026년 대표 홈페이지 유지관리', lastAmount: 1e8, expectedDate: '2027-01-10' }, { id: 'r9', posted: { id: 'x' } }] };
  const b = buildTargetBrief({}, f, results, [], { B: {} });
  assert.equal(b.soon.r2.similar[0].id, 'r2');
  assert.ok(b.soon.r2.rivals.some((r) => r.bizno === 'A' && r.won === 2));
  assert.deepEqual(Object.keys(b.soon), ['r2']);
  assert.deepEqual(Object.keys(b.vs), ['B']);
});
