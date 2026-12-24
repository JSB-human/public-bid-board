import assert from 'node:assert/strict';
import test from 'node:test';
import { awardTotal, companyHistoryStats } from '../site/company-stats.js';

test('계약 지분액과 지분 미확인 건의 1순위 투찰액은 중복 합산하지 않는다', () => {
  const stats = companyHistoryStats([
    { won: true, contractAmount: 40, bidAmount: 100, rank: 1 },
    { won: true, contractAmount: 25, rank: null },
    { won: true, contractAmount: null, bidAmount: 80, rank: 1 },
    { won: true, contractAmount: 0, bidAmount: 20, rank: 1 },
    { won: true, bidAmount: 70, rank: 2 },
    { won: true, contractAmount: null, bidAmount: null },
    { won: false, bidAmount: 95, rank: 1 },
  ]);
  assert.deepEqual(stats, {
    bids: 7, wins: 6, wonAmount: 65, contractCount: 2,
    firstBidAmount: 100, firstBidCount: 2, unpricedCount: 2,
  });
});

test('금액이 없거나 유효하지 않아도 참여와 수주 건수를 보존한다', () => {
  const stats = companyHistoryStats([
    { won: true, contractAmount: 0, bidAmount: 0, rank: 1 },
    { won: true, contractAmount: -1, bidAmount: NaN, rank: 1 },
    { won: true },
  ]);
  assert.equal(stats.unpricedCount, 3);
  assert.equal(stats.wins, stats.bids);
  assert.equal(stats.wonAmount, 0);
  assert.equal(stats.firstBidAmount, 0);
  assert.equal(companyHistoryStats([]).bids, 0);
});

test('수주액은 계약 확인분에 계약 정보가 없는 수주의 낙찰금액을 더한다', () => {
  assert.equal(awardTotal(companyHistoryStats([{ won: true, contractAmount: 40, bidAmount: 100, rank: 1 }, { won: true, contractAmount: null, bidAmount: 80, rank: 1 }, { won: false, bidAmount: 9, rank: 1 }])), 120);
  assert.equal(awardTotal(undefined), 0);
});
