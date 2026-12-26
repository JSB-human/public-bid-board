import test from 'node:test';
import assert from 'node:assert/strict';
import { DOOR, openness, doorRows, doorWhy, doorFact } from '../site/door.js';
import { doorCheck } from './chance.mjs';

const now = Date.parse('2026-12-27T00:00:00+09:00'), DAY = 864e5;
const model = { w: [0, 1, 1], typical: [0, 0, -2] }; // x = [기본, 열린 정도], 셋째는 업체 조건
const ch = (v, o = {}) => ({ type: 'nego', x: [1, v], ...o });
const run = (list, o = {}) => doorRows({ strategy: { chance: model, byBid: Object.fromEntries(list.map((b) => [b.id, { ch: b.ch, ...b.st }])) }, bids: list, now, due: (b) => b.end, reg: (b) => b.reg ?? null, kindOf: () => 'it',
  chance: (b, c) => ({ score: Math.round(openness(c.x, model)), blocked: !!b.no }), ...o });
const bid = (id, v, o = {}) => ({ id, title: id, org: '가기관', amount: 1e8, end: now + 9 * DAY, ch: ch(v), ...o });

test('보통 업체의 확률이 기준을 넘고 준비할 시간이 있는 협상 계약만 담는다', () => {
  assert.ok(openness([1, 2], model) > DOOR.cut && openness([1, 0], model) < DOOR.cut);
  const r = run([bid('좋음', 1), bid('더좋음', 2), bid('낮음', 0), bid('급함', 2, { end: now + 3 * DAY }), bid('등록끝', 2, { reg: now - DAY }), bid('마감모름', 2, { end: null }),
    bid('수의', 2, { ch: ch(2, { type: 'sole' }) }), bid('가격', 2, { ch: ch(2, { type: 'price' }) }), bid('자격없음', 2, { no: true })]);
  assert.deepEqual(r.open.map((x) => x.id), ['더좋음', '좋음']);
});
test('우리 회사가 맡던 사업은 처음 들어가는 사업이 아니다', () => {
  const list = [bid('우리', 2, { ch: ch(2, { inc: 'A' }) }), bid('남', 2, { ch: ch(2, { inc: 'B' }) })];
  assert.deepEqual(run(list, { me: 'A' }).open.map((x) => x.id), ['남']);
  assert.equal(run(list).open.length, 2);
});
test('앞으로 나올 사업은 공고될 확률이 낮으면 빼고 그 확률만큼 뒤로 물린다', () => {
  const f = (title, come, o = {}) => ({ title, org: '가', ch: ch(2), come, size: { v: 1 }, ...o });
  const r = run([], { forecast: { items: [f('낮음', 20), f('반', 50), f('높음', 90), f('이미 뜸', 90, { posted: {} }), f('늦음', 90, { late: true })], specs: [{ no: 'S1', title: '규격', org: '나', ch: ch(2), come: 70, amount: 5 }] } });
  assert.deepEqual(r.soon.map((x) => x.title), ['높음', '규격', '반']);
  assert.ok(r.soon[1].out && r.soon[1].href.endsWith('bfSpecRegNo=S1'));
});
test('까닭은 아는 것만 적는다', () => {
  assert.deepEqual(doorWhy({ inc: '가나', prevN: 2, re: true, was: 0, come: 1, regions: ['서울', '경기'] }), ['지난번 가나 · 2곳 참여', '재공고', '서울·경기 업체만', '앞서 응찰 없음']);
  assert.deepEqual(doorWhy({ inc: '', was: null, come: 3 }), ['맡던 업체가 기록에 없음', '3곳 참여 예상']);
  assert.deepEqual(doorWhy({ inc: '', was: null, come: 1 }), ['맡던 업체가 기록에 없음']); // 한 곳뿐이라는 말은 유찰 이야기라 여기서는 하지 않는다
});
test('성적은 뚜렷하게 갈릴 때만 낸다', () => {
  const rows = (n, v, won) => [...Array(n)].flatMap((_, i) => [{ id: `${v}-${i}`, nego: true, mx: [1, v], y: +(i < won), fresh: true }, { id: `${v}-${i}`, nego: true, mx: [1, v], y: +(i >= won), fresh: false }]);
  assert.deepEqual(doorCheck([...rows(100, 2, 60), ...rows(200, 0, 40)], model), { cut: DOOR.cut, n: 100, won: 60, restN: 200, rest: 20 });
  assert.equal(doorCheck([...rows(100, 2, 30), ...rows(200, 0, 40)], model), null);
  assert.equal(doorCheck([...rows(50, 2, 40), ...rows(200, 0, 40)], model), null);
  assert.equal(doorFact(null), '');
  assert.match(doorFact({ n: 662, won: 60, restN: 700, rest: 21 }), /1,362건/);
});
