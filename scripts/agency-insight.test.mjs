import test from 'node:test';
import assert from 'node:assert/strict';
import { buildAgencyInsight, checkOpenness, newcomerEvents, tierOf } from './agency-insight.mjs';

const co = (n) => ({ bizno: String(n), name: `회사${n}` });
const res = (id, date, win, extra = {}) => ({ id, org: '가기관', title: `사업 ${id}`, openedAt: `${date} 11:00:00`, amount: 3e8, award: '협상에의한계약', status: '개찰완료', participants: 2, winner: co(win), ...extra });

test('새 업체는 기록이 1년·3건 쌓인 뒤부터, 견적은 빼고 센다', () => {
  const rs = [res('a', '2024-01-01', 1), res('b', '2024-06-01', 2), res('c', '2024-09-01', 1), res('d', '2024-12-01', 3), res('e', '2025-02-01', 1), res('f', '2025-03-01', 4), res('g', '2025-04-01', 5, { award: '소액수의견적-2인 이상' }), res('h', '2025-05-01', 5)];
  assert.deepEqual(newcomerEvents(rs).map((e) => [e.r.id, e.nw]), [['e', 0], ['f', 1], ['h', 1]]);
});
test('같은 날 결과는 서로의 이전 기록이 아니고, 공동 구성사는 새 업체가 아니다', () => {
  const rs = [res('a', '2024-01-01', 1), res('b', '2024-02-01', 1), res('c', '2024-03-01', 1, { contract: { members: [co(1), co(7)] } }), res('d', '2025-03-01', 9), res('e', '2025-03-01', 9), res('f', '2025-04-01', 7)];
  assert.deepEqual(newcomerEvents(rs).map((e) => e.nw), [1, 1, 0]);
});
test('시험에서 갈리지 않으면 단계를 싣지 않는다', () => {
  assert.equal(checkOpenness([]).ok, false);
  assert.deepEqual([0.6, 0.45, 0.2].map(tierOf), ['open', 'mid', 'closed']);
  const { items } = buildAgencyInsight([res('a', '2024-01-01', 1), res('b', '2024-02-01', 1), res('c', '2024-03-01', 2)], [{ id: 'x', org: '가기관', title: '새 공고', deadline: '2025-01-05 10:00:00' }, { id: 'z', org: '가기관', title: '개찰일만 있는 공고', deadline: null, detail: { opening: '2025-01-07 10:00:00' } }, { id: 'y', org: '가기관', title: '지난 공고', deadline: '2024-01-05 10:00:00' }], { items: [] }, '2025-01-01');
  assert.equal(items[0].t, undefined);
  assert.equal(items[0].top[0].w, 2);
  assert.deepEqual(items[0].bids.map((b) => [b.id, b.deadline.slice(5, 10), b.open]), [['x', '01-05', undefined], ['z', '01-07', 1]]);
});
