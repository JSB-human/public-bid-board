import test from 'node:test';
import assert from 'node:assert/strict';
import { failCases, checkAfter, buildAfterFail } from './after-fail.mjs';

const T = '2026년 민원시스템 유지관리', nego = '협상에의한계약', sole = '수의시담-일반경쟁->수의';
const res = (id, day, status, win, award = nego) => ({ id, org: '가시', title: T, openedAt: `${day} 11:00:00`, status, award, winner: win ? { bizno: win } : null });
const now = Date.parse('2026-12-01');

test('같은 사업의 첫 유찰만 세고 끝을 따라간다', () => {
  const cs = failCases([res('p', '2025-01-05', '개찰완료', 'A'), res('a', '2026-01-05', '유찰'), res('b', '2026-01-15', '유찰'), res('c', '2026-01-25', '개찰완료', 'A', sole)], now);
  assert.deepEqual(cs.map((c) => [c.end, c.days, c.same]), [['sole', 20, true]]);
});
test('넉 달이 안 지난 유찰, 값만 써내는 입찰, 넉 달 뒤의 낙찰은 세지 않는다', () => {
  assert.equal(failCases([res('a', '2026-10-05', '유찰')], now).length, 0);
  assert.equal(failCases([res('a', '2026-01-05', '유찰', null, '적격심사제')], now).length, 0);
  assert.equal(failCases([res('a', '2026-01-05', '유찰'), res('b', '2026-07-05', '개찰완료', 'A')], now)[0].end, '');
});
test('갈리지 않거나 자료가 적으면 싣지 않는다', () => {
  assert.equal(checkAfter([]).ok, false);
  assert.equal(buildAfterFail([res('a', '2026-01-05', '유찰')], now).orgs, undefined);
});
