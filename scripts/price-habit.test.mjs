import test from 'node:test';
import assert from 'node:assert/strict';
import { budgetPct, priceCheck, priceHabits, priceOk } from './price-habit.mjs';

const bid = (id, date, win, amounts, extra = {}) => ({ id, org: '가기관', title: `사업 ${id}`, amount: 1e8, openedAt: `${date} 11:00:00`, award: '협상에의한계약',
  bidders: Object.entries(amounts).map(([b, p]) => ({ bizno: b, name: b, amount: p == null ? null : p * 1.1e6 })), winner: { bizno: win }, ...extra });

test('배정예산 대비로 바꾸고, 터무니없는 값은 버린다', () => {
  assert.equal(Math.round(budgetPct(1e8, 1.045e8)), 95);
  assert.equal(budgetPct(1e8, 1.105e8), 100);
  assert.deepEqual([budgetPct(1e8, 3e7), budgetPct(1e8, 2e8), budgetPct(null, 1e8), budgetPct(1e8, 0)], [null, null, null, null]);
});
test('도전 업체만 세고, 금액이 빈 입찰과 다른 방식은 뺀다', () => {
  const rows = [
    bid('가', '2026-01-01', 'B', { A: 90, B: 98 }),
    bid('나', '2026-01-02', 'A', { A: 90, B: 98 }, { before: { bizno: 'A' } }), // A는 기존 업체
    bid('다', '2026-01-03', 'A', { A: 90, B: null }),
    bid('라', '2026-01-04', 'A', { A: 90, B: 98 }, { award: '적격심사제' }),
  ];
  assert.deepEqual(priceCheck(rows), { low: { n: 1, win: 0, even: 50 }, high: { n: 2, win: 50, even: 50 } });
});
test('자료가 적거나 싸게 쓴 쪽이 더 이기면 싣지 않는다', () => {
  const c = (n, lw, hw) => ({ low: { n, win: lw, even: 28 }, high: { n, win: hw, even: 33 } });
  assert.deepEqual([priceOk(c(4000, 19, 34)), priceOk(c(100, 19, 34)), priceOk(c(4000, 30, 34))], [true, false, false]);
});
test('제안가 습관은 5번 이상 써낸 업체의 최근 12번으로 낸다', () => {
  const rows = Array.from({ length: 14 }, (_, i) => bid(`n${i}`, `2026-02-${String(i + 1).padStart(2, '0')}`, 'A', { A: i < 2 ? 60 : 95, ...(i < 4 ? { B: 80 } : {}) }));
  assert.deepEqual(priceHabits(rows.reverse()), { A: [95, 95, 95, 12] });
});
