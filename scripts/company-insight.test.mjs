import test from 'node:test';
import assert from 'node:assert/strict';
import { buildCompanyInsight, isContest } from './company-insight.mjs';

const co = (n) => ({ bizno: String(n), name: `회사${n}` });
const res = (id, date, win, others, extra = {}) => ({ id, org: '가기관', title: `${date.slice(0, 4)}년 민원시스템 유지관리`, openedAt: `${date} 11:00:00`, amount: 3e8, award: '협상에의한계약', winner: co(win), bidders: [win, ...others].map(co), participants: others.length + 1, ...extra });
const company = (n, history = []) => ({ ...co(n), history });

test('견적·수의시담·혼자 참여는 전적에 넣지 않는다', () => {
  assert.equal(isContest(res('a', '2025-01-01', 1, [2])), true);
  assert.equal(isContest(res('a', '2025-01-01', 1, [])), false);
  assert.equal(isContest(res('a', '2025-01-01', 1, [2], { award: '수의시담' })), false);
  assert.equal(isContest(res('a', '2025-01-01', 1, [2, 3], { award: '소액수의견적-2인 이상' })), false);
});
test('맞대결은 둘 중 하나가 이긴 것만, 양쪽이 거꾸로 맞는다', () => {
  const rs = [res('a', '2023-12-01', 1, [2, 3]), res('b', '2024-12-01', 1, [2]), res('c', '2025-12-01', 2, [1]), res('d', '2025-06-01', 3, [1, 2], { title: '다른 사업 구축' })];
  const { items, keepBase } = buildCompanyInsight([1, 2, 3].map((n) => company(n)), rs, { items: [] }, '2026-01-01');
  assert.deepEqual(items['1'].vs, [{ b: '2', name: '회사2', w: 2, l: 1 }]);
  assert.deepEqual(items['2'].vs, [{ b: '1', name: '회사1', w: 1, l: 2 }]);
  assert.deepEqual(items['1'].strong, [{ org: '가기관', n: 4, w: 2 }]);
  assert.equal(items['1'].lost[0].b, '2');
  assert.equal(items['2'].taken[0].b, '1');
  assert.equal(keepBase, 50);
});
test('결과가 난 공고는 다시 나올 사업에서 빼고, 공고 뜬 것부터 보여 준다', () => {
  const f = (title, expectedDate, posted) => ({ title, org: '가기관', expectedDate, lastAmount: 1e8, incumbent: co(1), ...(posted ? { posted: { id: posted } } : {}) });
  const { items } = buildCompanyInsight([company(1)], [res('done', '2025-12-01', 1, [2])], { items: [f('지난', '2025-12-20'), f('앞', '2026-02-01'), f('끝남', '2025-12-01', 'done'), f('떴음', '2026-01-02', 'open')] }, '2026-01-01');
  assert.deepEqual(items['1'].next.map((x) => x.title), ['떴음', '앞', '지난']);
  assert.equal(items['1'].nextAmount, 3e8);
});
