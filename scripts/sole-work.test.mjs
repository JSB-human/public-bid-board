import test from 'node:test';
import assert from 'node:assert/strict';
import { buildSoleWork } from './sole-work.mjs';

const now = Date.parse('2026-12-23');
const c = (no, d, n, o = {}) => ({ no, d, n, o: ['경기도 성남시'], b: '1111111111', w: '가', m: '수의계약', a: 20000000, ...o });
const build = (list, results = []) => buildSoleWork(list, results, new Set(['1111111111']), now)['1111111111'];

test('해마다 이어진 같은 일은 하나로 묶고 다시 계약할 때를 적는다', () => {
  const x = build([c('1', '2024-12-28', '2025년 도서관 홈페이지 유지관리 용역'), c('2', '2025-12-29', '2026년 도서관 홈페이지 유지관리 용역'), c('3', '2026-06-01', '주차관제 플랫폼 구축')]);
  assert.equal(x.n, 3);
  assert.equal(x.w, 2);
  assert.equal(x.keep.length, 1);
  assert.equal(x.keep[0].y, 2);
  assert.equal(x.keep[0].due, '2026-12');
  assert.equal(x.recent[0].due, undefined);
  assert.deepEqual([x.y1, x.y0], [2, 1]);
});
test('경쟁으로 딴 계약과 이미 입찰 실적에 든 계약은 세지 않는다', () => {
  assert.equal(build([c('1', '2026-01-01', '포털 유지보수', { m: '제한경쟁' })]), undefined);
  assert.equal(build([c('1', '2026-01-01', '포털 유지보수', { t: 'B1' })], [{ id: 'B1', winner: { bizno: '1111111111' } }]), undefined);
  assert.equal(build([c('1', '2026-01-01', '포털 유지보수', { t: 'B1' })], [{ id: 'B1', winner: { bizno: '2222222222' } }]).n, 1);
});
