import test from 'node:test';
import assert from 'node:assert/strict';
import { buildAftermath } from './aftermath.mjs';
import { fateOf, fateGroup, fateText, turnout, chainIndex, chainOf } from '../site/fate.js';

const row = (id, title, openedAt, o = {}) => ({ id, title, org: '가기관', openedAt, status: '유찰', participants: 1, ...o });
const won = (b) => ({ status: '개찰완료', winner: { bizno: b, name: b, amount: 5 } });
const results = [
  row('A1', '2026년 물정보시스템 유지관리', '2025-12-01'), row('A2', '2026년 물정보시스템 유지관리(재공고)', '2025-12-12', won('갑')),
  row('B1', '2026년 산정보시스템 유지관리', '2025-12-01'), row('B2', '2026년 산정보시스템 유지관리', '2025-12-12'),
  row('C1', '2026년 들정보시스템 유지관리', '2025-12-20'),
  row('D1', '2026년 강정보시스템 유지관리', '2025-12-18'), row('D2', '2026년 강정보시스템 유지관리', '2025-12-30', { status: '개찰 전', deadline: '2025-12-30 10:00:00' }),
];
const after = (org, title, ms) => (/산정보/.test(title) && ms < Date.parse('2025-12-20') ? { b: '을', w: '을', d: '2025-12-29', a: 7, m: '수의계약', k: 'X/00/1' } : null);
const { items, count } = buildAftermath(results, after), pack = { items }, byId = new Map(results.map((r) => [r.id, r])), now = Date.parse('2025-12-24T00:00:00+09:00');

test('유찰된 공고를 재공고 낙찰·수의계약·다시 나온 공고에 잇는다', () => {
  assert.deepEqual(items.A1, { r: 'A2' });
  assert.deepEqual(items.B1, { n: '을', b: '을', d: '2025-12-29', a: 7, s: 1, k: 'X/00/1' });
  assert.deepEqual(items.B2, items.B1);
  assert.deepEqual([items.C1, items.D1], [undefined, { r: 'D2' }]);
  assert.deepEqual(count, { failed: 5, re: 1, sole: 2, bid: 0, open: 0, again: 1, none: 1 });
});
test('화면에 쓸 결말과 갈래', () => {
  const f = (id) => fateOf(byId.get(id), pack, byId, now);
  assert.deepEqual(['A1', 'B1', 'C1', 'D1'].map((id) => f(id).kind), ['re', 'sole', 'none', 'open']);
  assert.deepEqual([f('A1').name, f('B1').amount, f('C1').recent], ['갑', 7, true]);
  assert.equal(f('A2'), null);
  assert.equal(fateOf(byId.get('A1'), null, byId, now), null);
  assert.deepEqual(['A1', 'B1', 'C1', 'D1'].map((id) => fateGroup(f(id))), ['failed-re', 'failed-sole', 'failed-none', 'failed-none']);
});
test('유찰은 참여 수가 0으로 적혀도 사유를 보고 센다', () => {
  const t = (note, participants = 0, status = '유찰') => turnout({ status, note, participants });
  assert.deepEqual([t('단독응찰').n, t('단일 응찰로 인한 유찰').n, t('무응찰').n, t('예가초과').n, t('단독응찰', 3).n], [1, 1, 0, null, 3]);
  assert.deepEqual([t('응찰업체 없음').text, turnout({ status: '개찰완료', participants: 4 }).text, turnout({ status: '개찰 전' }).text], ['응찰 없음', '4곳 참여', '']);
});
test('다시 나온 것이 수의시담이면 수의계약으로 말한다', () => {
  const m = new Map([['P', row('P', '가', '2025-12-01')], ['Q', row('Q', '가', '2025-12-10', { ...won('갑'), award: '수의시담-일반경쟁->수의' })], ['S', row('S', '나', '2025-12-01')], ['T', row('T', '나', '2025-12-30', { status: '개찰 전', deadline: '2025-12-30 10:00:00', method: '수의계약' })]]), pk = { items: { P: { r: 'Q' }, S: { r: 'T' } } };
  assert.equal(fateText(fateOf(m.get('P'), pk, m, now)), '수의계약');
  assert.equal(fateText(fateOf(m.get('S'), pk, m, now)), '수의시담 진행 중');
  assert.deepEqual(chainOf(m.get('S'), pk, chainIndex(pk), m, now).map((x) => x.status), ['유찰', '수의시담 진행 중']);
});
test('유찰에서 열어도 낙찰에서 열어도 같은 회차가 보인다', () => {
  const ix = chainIndex(pack), c = (id) => chainOf(byId.get(id), pack, ix, byId).map((x) => [x.date.slice(5), x.status, x.name]);
  assert.deepEqual(c('A1'), [['12-01', '유찰', ''], ['12-12', '낙찰', '갑']]);
  assert.deepEqual(c('A2'), c('A1'));
  assert.deepEqual(c('B1'), [['12-01', '유찰', ''], ['12-12', '유찰', ''], ['12-29', '수의계약', '을']]);
  assert.deepEqual(c('C1'), []);
});
