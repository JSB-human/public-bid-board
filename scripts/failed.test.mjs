import test from 'node:test';
import assert from 'node:assert/strict';
import { buildAftermath } from './aftermath.mjs';
import { buildFailed, ODDS } from './failed.mjs';
import { fateOf, fateText, chainIndex, chainOf } from '../site/fate.js';
import { oddsAt, unpack, pick, sayOf } from '../site/failed.js';

const NEGO = '협상에의한계약-협상에의한계약', now = Date.parse('2026-12-24T12:00:00+09:00');
const row = (id, title, day, o = {}) => ({ id, title, org: '가기관', openedAt: `${day} 11:00:00`, status: '유찰', participants: 0, note: '단독응찰', amount: 2e8, award: NEGO, regions: [], ...o });
const bid = (id, title, posted, deadline, o = {}) => ({ id, title, org: '가기관', posted: `${posted} 15:00:00`, deadline: `${deadline} 10:00:00`, amount: 2e8, award: NEGO, method: '제한경쟁', detail: { award: NEGO }, regions: [], ...o });
const results = [
  row('A0', '2025년 물정보시스템 유지관리', '2025-12-10', { status: '개찰완료', participants: 1, winner: { bizno: '갑', name: '갑', amount: 5 } }),
  row('A1', '2026년 물정보시스템 유지관리', '2026-12-22'),
  row('B1', '산림정보시스템 고도화', '2026-12-21'),
  row('C1', '들판 누리집 개편', '2026-12-01'), row('C2', '들판 누리집 개편(재공고)', '2026-12-15', { note: '무응찰' }),
  row('D1', '강변 교통정보시스템 구축', '2026-12-01'),
  row('E1', '바다 관측자료 분석', '2026-12-16'),
  row('F1', '하늘 드론 영상관리 도입', '2026-12-20'), row('F2', '하늘 드론 영상관리 도입', '2026-12-23', { status: '개찰완료', participants: 2, winner: { bizno: '을', name: '을', amount: 5 } }),
];
const bids = [bid('B2', '산림정보시스템 고도화(재공고)', '2026-12-21', '2027-01-04'), bid('X', '전혀 다른 공사', '2026-12-22', '2027-01-04')];
const after = buildAftermath(results, () => null, bids), pack = buildFailed(results, bids, after, { nowMs: now, failOf: (id) => (id === 'B2' ? 70 : null), cos: new Set(['갑']) });
const of = (id) => pack.rows.find((x) => x.id === id);

test('개찰 결과에 아직 없는 재공고를 진행 중 공고에서 찾는다', () => {
  assert.deepEqual(after.items.B1, { o: 'B2', t: '2027-01-04 10:00:00' });
  const by = new Map(results.map((r) => [r.id, r])), f = fateOf(by.get('B1'), after, by, now);
  assert.equal(fateText(f), '재공고 진행 중');
  assert.deepEqual(chainOf(by.get('B1'), after, chainIndex(after), by, now).map((x) => [x.id, x.status, x.bid]), [['B1', '유찰', undefined], ['B2', '재공고 진행 중', true]]);
  assert.equal(fateText(fateOf(by.get('B1'), after, by, Date.parse('2027-01-05T00:00:00+09:00'))), '재공고 결과 대기');
});
test('유찰된 사업을 세 갈래로 나누고, 주인이 정해졌거나 오래된 것은 뺀다', () => {
  assert.deepEqual(Object.fromEntries(pack.rows.map((x) => [x.id, x.g])), { A1: 'soon', B1: 'open', C2: 'sole', E1: 'soon' });
  assert.equal(of('D1'), undefined); // 처음 유찰되고 3주 넘게 소식이 없다
  assert.deepEqual([of('A1').n, of('C2').n, of('C2').re], [1, 0, 1]);
  assert.deepEqual(of('A1').inc, { b: '갑', n: '갑', p: 1 });
  assert.deepEqual([of('B1').bid, of('B1').p, of('B1').due], ['B2', 70, '2027-01-04 10:00:00']);
});
test('날이 지날수록 다시 나올 확률이 낮아진다', () => {
  assert.deepEqual([0, 1, 6, 7, 30, -1].map((d) => oddsAt(ODDS, d)), [98, 93, 50, 20, 20, 98]);
  assert.ok(ODDS.every(([, p], i) => !i || p < ODDS[i - 1][1]));
});
test('화면에서 고르기와 설명', () => {
  const rows = unpack(pack, now), ids = (f) => pick(rows, f).map((x) => x.id);
  assert.deepEqual(ids({ g: 'soon' }), ['A1', 'E1']);
  assert.deepEqual(ids({ q: '갑' }), ['A1']);
  assert.deepEqual(ids({ g: 'sole', none: true }), ['C2']);
  assert.deepEqual(ids({ biz: '갑' }), ['A1']); // 우리가 하던 사업
  assert.deepEqual([ids({ org: '가기관' }).length, ids({ org: '나기관' }).length], [4, 0]);
  assert.deepEqual(unpack(pack, Date.parse('2027-01-05T00:00:00+09:00')).filter((x) => x.g === 'open'), []); // 마감이 지난 재공고
  const d = { ...pack, gap: 13, keep: { n: 900, pct: 84 }, zero: { n: 42, sole: 24, re: 48 } }, say = (id) => sayOf(rows.find((x) => x.id === id), d).join(' ');
  assert.match(say('A1'), /거의 다 다시 나와요.*13일 뒤에 마감.*84%를 직전 수행사/);
  assert.match(say('E1'), /8일째인데 아직/);
  assert.match(say('B1'), /1월 4일 10:00에 마감.*70%/);
  assert.match(say('C2'), /응찰한 곳이 없던 42건 중 24%는 수의계약.*48%는 다시 입찰/);
});
