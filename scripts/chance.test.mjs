import test from 'node:test';
import assert from 'node:assert/strict';
import { contestType, marketFeatures, vector, chanceRows, fitLogistic, predict, evaluate, reRates, FEATURES } from './chance.mjs';

import { pickPrevious } from './strategy.mjs';
test('계약 방식: 소액 견적(2인 이상)은 경쟁, 수의시담은 한 곳과 협의', () => {
  assert.equal(contestType({ method: '수의계약', award: '소액수의견적-소액수의견적(2인 이상 견적 제출)' }), 'small');
  assert.equal(contestType({ method: '수의계약', award: '수의시담-일반경쟁->수의' }), 'sole');
  assert.equal(contestType({ method: '제한경쟁', detail: { award: '협상에의한계약-협상에 의한 낙찰자 결정(SW사업)' } }), 'nego');
  assert.equal(contestType({ method: '제한경쟁', award: '공고서참조' }), 'ref');
});

const res = (id, day, org, title, win, bidders) => ({ id, openedAt: `${day} 11:00:00`, org, title, award: '협상에의한계약', winner: { bizno: win, name: win }, participants: bidders.length, bidders: bidders.map((b) => ({ bizno: b })) });

test('과거 공고의 조건에 자기 자신·같은 날·나중 결과가 섞이지 않는다', () => {
  const rs = [
    res('a', '2025-01-10', '가시', '2025년 행정시스템 유지관리', 'A', ['A', 'B']),
    res('b', '2026-01-10', '가시', '2026년 행정시스템 유지관리', 'A', ['A', 'B']),
    res('c', '2026-01-10', '가시', '2026년 행정시스템 유지관리', 'B', ['A', 'B']),
  ];
  const rows = chanceRows(rs, '2025-01-01');
  const meInc = FEATURES.indexOf('meInc'), rate = FEATURES.indexOf('meRate');
  assert.equal(rows[0].x[meInc], 0); // 첫 공고: 앞선 이력 없음
  assert.equal(rows[0].x[rate], Math.log(1 / 3)); // 이력이 없으면 25%
  assert.equal(rows[2].x[meInc], 1); // 2026 A: 작년 수행사
  assert.equal(rows[5].x[meInc], 0); // 2026 c 의 B: 같은 날 결과를 모른다
  assert.equal(rows[5].x[rate], Math.log(1 / 4)); // 한 번 참여해 못 땄음(같은 날 수주는 빼고)
});

test('회귀가 확률을 되찾고 성적을 잰다', () => {
  const rows = [];
  for (let i = 0; i < 2000; i++) { const f = i % 2; rows.push({ x: [1, f], y: +((i >> 1) % 10 < (f ? 8 : 2)) }); }
  const w = fitLogistic(rows);
  assert.ok(Math.abs(predict(w, [1, 1]) - 0.8) < 0.01);
  assert.ok(Math.abs(predict(w, [1, 0]) - 0.2) < 0.01);
  assert.ok(Math.abs(evaluate(w, rows).auc - 0.8) < 0.01);
});

test('회사 없이 만든 조건은 특성 수가 맞다', () => {
  assert.equal(vector(marketFeatures({ title: 'x', award: '적격심사제' }, []), null).length, FEATURES.length);
});

test('평소보다 큰 사업인지는 이력이 쌓일수록 뚜렷이 본다', () => {
  const i = FEATURES.indexOf('meSize'), v = (amount, me) => vector(marketFeatures({ title: 'x', award: '협상에의한계약', amount }, []), me)[i];
  const lm = Math.log(1e8);
  assert.equal(v(1e8, { lm, ln: 8 }), 0);
  assert.ok(v(4e8, { lm, ln: 8 }) > v(4e8, { lm, ln: 1 }) && v(4e8, { lm, ln: 1 }) > 0);
  assert.ok(v(2e7, { lm, ln: 8 }) < 0);
  assert.deepEqual([v(null, { lm, ln: 8 }), v(4e8, null), v(4e8, {})], [0, 0, 0]);
});

test('재공고 수주율은 직전 수행사 본인과 값만 써내는 입찰을 빼고, 자료가 적으면 내지 않는다', () => {
  const row = (on, y) => ({ day: '2026-05-01', y, x: FEATURES.map((f) => +on.includes(f)) });
  const many = (on, wins) => Array.from({ length: 100 }, (_, i) => row(on, +(i < wins)));
  const rows = [...many([], 25), ...many(['otherInc'], 15), ...many(['re'], 40), ...many(['re', 'otherInc'], 18), ...many(['re', 'meInc'], 90), ...many(['price'], 1)];
  assert.deepEqual(reRates(rows, '2026-01-01'), { first: { inc: [100, 15], none: [100, 25] }, again: { inc: [100, 18], none: [100, 40] } });
  assert.equal(reRates(rows, '2026-06-01'), null);
});

test('직전 사업: 비슷하면 최근 것, 넉 달 안의 것은 다른 후보가 있으면 미룬다', () => {
  const at = Date.parse('2026-12-20');
  assert.equal(pickPrevious([{ sim: 0.96, date: '2024-12-10' }, { sim: 0.91, date: '2025-12-10' }], at).date, '2025-12-10');
  assert.equal(pickPrevious([{ sim: 0.95, date: '2025-12-10' }, { sim: 0.6, date: '2026-03-10' }], at).date, '2025-12-10');
  assert.equal(pickPrevious([{ sim: 0.9, date: '2026-12-01' }, { sim: 0.88, date: '2025-12-10' }], at).date, '2025-12-10');
  assert.equal(pickPrevious([{ sim: 0.9, date: '2026-12-01' }], at).date, '2026-12-01');
  assert.equal(pickPrevious([], at), null);
});
