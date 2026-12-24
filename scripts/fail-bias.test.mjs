import test from 'node:test';
import assert from 'node:assert/strict';
import { orgIndex, lastFail, biasGroup, fixed, buildFailBias, applyFailBias, expectTurnout } from './fail-bias.mjs';
import { PARTS } from './strategy.mjs';
import { takenAfterFail } from './aftermath.mjs';

const NEGO = '협상에의한계약-협상에의한계약';
const row = (id, title, openedAt, o = {}) => ({ id, title, org: '가기관', openedAt: `${openedAt} 11:00:00`, status: '유찰', participants: 0, note: '단독응찰', amount: 2e8, award: NEGO, ...o });

test('바로 앞에 유찰된 회차와 그때 들어온 업체 수를 찾는다', () => {
  const ix = orgIndex([row('A', '2026년 물정보시스템 유지관리', '2026-11-01'), row('B', '2026년 물정보시스템 유지관리', '2026-11-20', { note: '무응찰' }), row('C', '산림 누리집 개편', '2026-12-01'), row('D', '2026년 물정보시스템 유지관리', '2026-05-01')]);
  const bid = { id: 'Z', title: '2026년 물정보시스템 유지관리(재공고)', org: '가기관', deadline: '2026-12-10 10:00:00' };
  assert.deepEqual(lastFail(bid, ix), { id: 'B', d: '2026-11-20', n: 0 });
  assert.equal(lastFail({ ...bid, org: '나기관' }, ix), null);
  assert.equal(lastFail({ ...bid, deadline: '2026-05-01 10:00:00' }, ix), null);
  assert.deepEqual([null, { n: 0 }, { n: 1 }, { n: 4 }, { n: null }].map((w) => biasGroup({}, w)), ['first', 'zero', 'one', 'two', 're']);
  assert.equal(biasGroup({ detail: { reNotice: true } }, null), 're');
});
test('보정은 확률의 순서를 지키고 0과 1을 넘지 않는다', () => {
  assert.ok(fixed(0.5, 0.4) > 0.59 && fixed(0.5, 0.4) < 0.61);
  assert.ok(fixed(0.3, -0.4) < fixed(0.6, -0.4));
  assert.ok(fixed(1, 3) < 1 && fixed(0, -3) > 0);
  assert.equal(Math.round(fixed(0.7) * 100), 70);
});
test('나아지지 않으면 확률은 그대로 두고 앞선 유찰만 붙인다', () => {
  const now = Date.parse('2026-12-01T00:00:00+09:00'), bias = buildFailBias([row('A', '물정보시스템 유지관리', '2026-11-01')], now);
  assert.equal(bias.ok, false);
  const st = { byBid: { Z: { fail: { p: 60 } }, Y: {} } };
  assert.deepEqual(applyFailBias(st, [{ id: 'Z', title: '물정보시스템 유지관리', org: '가기관', deadline: '2026-12-10 10:00:00' }, { id: 'Y', title: '물정보시스템 유지관리', org: '가기관', deadline: '2026-12-10 10:00:00' }], bias), { moved: 0, was: 1 });
  assert.deepEqual(st.byBid.Z.fail, { p: 60, was: { id: 'A', d: '2026-11-01', n: 1 } });
  applyFailBias(st, [{ id: 'Z', title: '물정보시스템 유지관리', org: '가기관', deadline: '2026-12-10 10:00:00' }], { ...bias, ok: true, shift: { one: 0.5 } });
  assert.equal(st.byBid.Z.fail.p, 71);
});
test('예상 참여 수는 유찰될 경우까지 섞는다', () => {
  const parts = [2, 2, 2, 3, 3, 3, 4, 4, 5, 9];
  assert.deepEqual(expectTurnout(0.86, parts), { mid: 1, lo: 1, hi: 2 }); // 유찰 가능성이 높으면 한 곳
  assert.deepEqual(expectTurnout(0.05, parts), { mid: 3, lo: 2, hi: 5 });
  assert.deepEqual(expectTurnout(0.3, parts), { mid: 2, lo: 1, hi: 5 });
  assert.deepEqual(expectTurnout(0.2, []), { mid: 1, lo: 1, hi: 1 });
  const st = { byBid: { Z: { fail: { p: 86 }, pricing: { parts: { mid: 3, lo: 2, hi: 5, [PARTS]: parts } } } } }, b = { id: 'Z', title: '가', org: '가기관', deadline: '2026-12-10 10:00:00', award: NEGO };
  applyFailBias(st, [b], { ok: false, index: new Map() });
  assert.deepEqual(st.byBid.Z.pricing.come, { mid: 1, lo: 1, hi: 2 });
  assert.equal(JSON.stringify(st.byBid.Z.pricing.parts), '{"mid":3,"lo":2,"hi":5}'); // 원본은 파일에 쓰이지 않는다
});
test('업체가 유찰된 공고를 이어받은 사업을 한 건씩 센다', () => {
  const won = (id, award = '수의시담') => row(id, '가', '2026-11-20', { status: '개찰완료', award, winner: { bizno: '갑', name: '갑' } });
  const results = [won('W1'), won('W2', NEGO), won('W3')];
  const items = { a: { r: 'W1' }, b: { r: 'W1' }, c: { r: 'W2' }, d: { b: '갑', n: '갑', d: '2026-12-01', s: 1, k: 'X/00/1' }, e: { b: '갑', n: '갑', d: '2026-12-01', s: 1, k: 'X/00/1' }, f: { b: '을', n: '을', d: '2026-12-01', s: 1 } };
  assert.deepEqual(takenAfterFail(results, items), { 갑: [2, 1, 4] });
});
