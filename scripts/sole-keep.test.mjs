import test from 'node:test';
import assert from 'node:assert/strict';
import { keepVector, keepRows, keepOk, buildSoleKeep, keepFor } from './sole-keep.mjs';
import { leadOf } from './strategy.mjs';

const T = '민원시스템 유지관리';
const res = (id, day, win, o = {}) => ({ id, org: '가시', title: T, amount: 3e8, openedAt: `${day} 11:00:00`, status: '개찰완료', award: '수의시담-일반경쟁->수의', winner: { bizno: win, name: win }, ...o });

test('그날 이전 기록만으로 직전 수행사를 찾고 이어 맡은 횟수를 센다', () => {
  const rs = [res('a', '2024-01-05', 'A'), res('b', '2025-01-05', 'A'), res('c', '2026-01-05', 'B'), res('d', '2026-01-05', 'A')];
  const rows = keepRows(rs, '2024-06-01');
  assert.deepEqual(rows.map((r) => [r.day, r.y, r.x[2], r.x[4]]), [['2025-01-05', 1, 0, 0], ['2026-01-05', 0, 1, 0], ['2026-01-05', 1, 1, 0]]);
  assert.equal(keepVector(res('z', '2026-02-01', 'A'), []), null);
});
test('세 단계가 차례로 갈릴 때만 싣고, 화면에는 실제로 그대로 간 비율을 낸다', () => {
  const b = (...r) => ({ bins: r.map((real, i) => ({ n: 60 + i, real })) });
  assert.equal(keepOk(b(60, 80, 90)), true);
  assert.equal(keepOk(b(80, 79, 90)), false);
  assert.equal(keepOk({ bins: [{ n: 9, real: 10 }, { n: 60, real: 50 }, { n: 60, real: 90 }] }), false);
  assert.equal(buildSoleKeep([]), null);
  const model = { ok: true, w: [9, 0, 0, 0, 0, 0], check: b(60, 80, 91) }, hist = [res('a', '2025-01-05', 'A'), res('b', '2026-01-05', 'A')];
  assert.deepEqual(keepFor({ id: 'n', org: '가시', title: T, deadline: '2026-12-28 10:00:00', award: '수의시담', amount: 3e8 }, hist, model), { b: 'A', p: 91, n: 62, sim: 1, won: 2 });
  assert.equal(keepFor({ id: 'n', org: '가시', title: T, award: '협상에의한계약' }, hist, model), null);
});
test('공동계약의 대표는 맨 앞이 아니라 주계약 업체다', () => {
  assert.deepEqual(leadOf({ contract: { members: [{ role: '도급업체', bizno: 'X', name: '참여' }, { role: '주계약업체', bizno: 'Y', name: '대표' }] } }), { bizno: 'Y', name: '대표', others: 1 });
});
