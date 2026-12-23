import test from 'node:test';
import assert from 'node:assert/strict';
import { matesOf, mateCheck, membersOf } from './mates.mjs';
import { mateTier } from '../site/mates.js';

const co = (b) => ({ bizno: b, name: b });
const res = (id, date, win, team, bids = [], org = '가기관', title = '민원시스템 유지관리') => ({ id, org, title: `${date.slice(0, 4)}년 ${title}`, openedAt: `${date} 11:00:00`, winner: co(win), bidders: [win, ...bids].map(co), ...(team ? { contract: { members: team.map(co) } } : {}) });

test('비슷한 지난 사업에서 구성원·수주사·참여사를 나눈다', () => {
  const hist = [res('a', '2024-12-01', 'A', ['A', 'B'], ['C']), res('b', '2025-12-01', 'D', null, ['B', 'E']), res('c', '2025-12-01', 'Z', null, [], '가기관', '청사 승강기 교체')];
  assert.deepEqual(matesOf({ id: 'x', title: '2026년 민원시스템 유지관리' }, hist), { m: ['B'], w: ['A', 'D'], j: ['C', 'E'] });
  assert.deepEqual(matesOf({ id: 'x', title: '2026년 민원시스템 유지관리' }, hist, Date.parse('2025-06-01')), { m: ['B'], w: ['A'], j: ['C'] });
  assert.deepEqual(membersOf({}), []);
});
test('근거가 여럿이면 가장 강한 것을 쓴다', () => {
  assert.equal(mateTier({ partner: true, joined: true, org: true }), 'both');
  assert.equal(mateTier({ member: true, lead: true }), 'member');
  assert.equal(mateTier({ partner: true, org: true }), 'partnerOrg');
  assert.equal(mateTier({ org: true }), 'org');
  assert.equal(mateTier({}), '');
});
test('시험은 그 계약보다 앞선 것만 근거로 쓴다', () => {
  const rows = [res('0', '2023-12-01', 'A', ['A', 'B']), res('1', '2024-12-01', 'A', ['A', 'B']), res('2', '2025-12-01', 'A', ['A', 'C'])];
  const c = mateCheck([...rows]);
  assert.equal(c.n, 2); // 첫 회차는 배우는 데만 쓴다
  assert.deepEqual(c.tiers, {}); // 표본이 적으면 비율을 말하지 않는다
  assert.equal(mateCheck([]), null);
});
