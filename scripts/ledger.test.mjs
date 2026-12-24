import test from 'node:test';
import assert from 'node:assert/strict';
import { recordOf, keepLedger, scoreLedger, publicLedger, ledgerText, binsOf, endOf } from './ledger.mjs';

const now = Date.parse('2026-12-24T12:00:00+09:00');
const bid = (id, deadline, award = '협상에의한계약') => ({ id, deadline, detail: { award } });
const st = (o = {}) => ({ incumbent: { type: 'prev', bizno: 'A', name: '주식회사 가나' }, fail: { p: 40 }, pricing: { n: 20, p25: 90, p75: 98, parts: { lo: 2, mid: 3, hi: 5 } }, rivals: [{ bizno: 'A', name: '주식회사 가나', p: 80 }, { bizno: 'B', name: '다라', p: 20 }], ...o });
const res = (id, o) => ({ id, deadline: '2026-12-24 15:00:00', openedAt: '2026-12-24 16:00:00', award: '협상에의한계약', ...o });

test('화면에 보인 숫자만 남기고 수의시담은 직전 수행사만 남긴다', () => {
  assert.deepEqual(recordOf(bid('x', '2026-12-24 15:00:00'), st(), now), { t: Math.floor(now / 6e4), k: 'nego', i: ['A', '가나'], f: 40, n: [2, 3, 5], b: [90, 98], r: [['A', '가나', 80], ['B', '다라', 20]] });
  assert.deepEqual(Object.keys(recordOf(bid('x', '2026-12-24 15:00:00', '수의시담'), st(), now)), ['t', 'k', 'i']);
  assert.equal(recordOf(bid('x', ''), {}, now), null);
});
test('유찰까지 넣은 예상 참여 수는 유찰된 공고도 채점한다', () => {
  const e = recordOf(bid('x', '2026-12-24 15:00:00'), st({ pricing: { parts: { lo: 2, mid: 3, hi: 5 }, come: { lo: 1, mid: 1, hi: 3 } } }), now);
  assert.deepEqual([e.m, e.n], [[1, 1, 3], undefined]);
  const l = { w: {}, items: { a: e, b: e, c: e } };
  const s = scoreLedger(l, [res('a', { status: '유찰', participants: 0, note: '단독응찰' }), res('b', { status: '유찰', participants: 0, note: '예가초과' }), res('c', { status: '개찰완료', participants: 6 })], null);
  assert.deepEqual(s.sum.parts, { n: 2, in: 1, near: 1 }); // 몇 곳이 왔는지 모르는 유찰은 세지 않는다
});
test('마감이 지난 공고의 예측은 다시 쓰지 않는다', () => {
  const a = keepLedger(null, [bid('open', '2026-12-24 15:00:00'), bid('shut', '2026-12-24 11:00:00')], { open: st(), shut: st() }, [1], now);
  assert.deepEqual(Object.keys(a.items), ['open']);
  const b = keepLedger(a, [bid('open', '2026-12-24 15:00:00')], { open: st({ fail: { p: 99 } }) }, [2], now + 4 * 36e5);
  assert.equal(b.items.open.f, 40);
  const c = keepLedger(a, [bid('open', '2026-12-24 15:00:00')], { open: st({ fail: { p: 50 } }) }, [2], now + 36e5);
  assert.equal(c.items.open.f, 50);
  assert.deepEqual(c.w, { '2026-12-24': [1] });
  assert.deepEqual(keepLedger(a, [], {}, null, now + 201 * 864e5), { w: {}, items: {} });
});
test('결과가 나온 것만 채점하고 마감 뒤에 적힌 예측은 뺀다', () => {
  const l = { w: { '2026-12-24': [0, 1] }, items: { won: recordOf(bid('won', '2026-12-24 15:00:00'), st(), now), fail: recordOf(bid('fail', '2026-12-24 15:00:00'), st(), now), wait: recordOf(bid('wait', '2026-12-24 15:00:00'), st(), now), late: recordOf(bid('late', '2026-12-24 15:00:00'), st(), now + 5 * 36e5) } };
  const results = [
    res('won', { status: '개찰완료', participants: 2, winner: { bizno: 'A', rate: 95 }, bidders: [{ bizno: 'A' }, { bizno: 'C' }] }),
    res('fail', { status: '유찰', participants: 1 }), res('wait', { status: '개찰 전' }), res('late', { status: '유찰' }),
  ];
  const chance = { chanceRows: () => [{ id: 'won', y: 1, x: [1, 2] }, { id: 'won', y: 0, x: [1, -2] }], predict: (w, x) => 1 / (1 + Math.exp(-(w[0] * x[0] + w[1] * x[1]))) };
  const s = scoreLedger(l, results, chance);
  assert.equal(s.n, 2);
  assert.deepEqual(s.sum.fail, { n: 2, bins: [{ from: 40, to: 60, n: 2, said: 40, real: 50 }] });
  assert.deepEqual(s.sum.parts, { n: 1, in: 1, near: 1 });
  assert.deepEqual(s.sum.rate, { n: 1, in: 1 });
  assert.deepEqual(s.sum.inc, { n: 1, came: 1, won: 1 });
  assert.deepEqual(s.sum.sole, { n: 0, same: 0 });
  assert.deepEqual(s.sum.come.bins.map((b) => [b.said, b.real]), [[20, 0], [80, 100]]);
  assert.deepEqual(s.wins, { won: [88, 1, 2] });
  assert.deepEqual(s.sum.win.top, { n: 1, hit: 1 });
  const p = publicLedger(l, results, chance, now + 6 * 36e5);
  assert.deepEqual(Object.keys(p.items).sort(), ['fail', 'wait', 'won']);
  assert.deepEqual(p.items.won.w, [88, 1, 2]);
  assert.equal(p.since, '2026-12-24');
});
test('수의시담은 직전 수행사가 그대로 맡았는지만 센다', () => {
  const b = (id) => recordOf(bid(id, '2026-12-24 15:00:00', '수의시담'), st(), now);
  const s = scoreLedger({ w: {}, items: { a: b('a'), b: b('b') } }, [res('a', { status: '개찰완료', winner: { bizno: 'A' }, bidders: [{ bizno: 'A' }] }), res('b', { status: '개찰완료', winner: { bizno: 'Z' }, bidders: [{ bizno: 'Z' }] })], null);
  assert.deepEqual([s.sum.sole, s.sum.inc.n], [{ n: 2, same: 1 }, 0]);
});
test('수행사가 바뀔 확률은 공동으로 남은 것을 그대로로 본다', () => {
  const s0 = st({ annual: { takeover: { tier: 'low', real: 19 } } }), e = recordOf(bid('a', '2026-12-24 15:00:00'), s0, now);
  assert.equal(e.x, 19);
  assert.equal(recordOf(bid('a', '2026-12-24 15:00:00', '수의시담'), s0, now).x, undefined);
  const win = (id, b, members) => res(id, { status: '개찰완료', winner: { bizno: b }, ...(members ? { contract: { members } } : {}) });
  const s = scoreLedger({ w: {}, items: { a: e, b: e, c: e } }, [win('a', 'A'), win('b', 'Z'), win('c', 'Z', [{ bizno: 'Z' }, { bizno: 'A' }])], null);
  assert.deepEqual(s.sum.swap, { n: 3, bins: [{ from: 0, to: 25, n: 3, said: 19, real: 33 }] });
});
test('저장한 글을 다시 읽으면 같다', () => {
  const l = keepLedger(null, [bid('open', '2026-12-24 15:00:00')], { open: st() }, [1, 2], now);
  assert.deepEqual(JSON.parse(ledgerText(l)), l);
  assert.deepEqual(JSON.parse(ledgerText({ w: {}, items: {} })), { w: {}, items: {} });
  assert.deepEqual(binsOf([], [0, 101]), []);
  assert.equal(endOf({}), null);
});
