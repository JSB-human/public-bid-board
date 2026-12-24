// 지분이 0으로 들어온 계약은 실제 업체별 계약액을 확인할 수 없다.
export function companyWinSource(entry) {
  if (Number.isFinite(entry.contractAmount) && entry.contractAmount > 0) return 'contract';
  if (entry.rank === 1 && Number.isFinite(entry.bidAmount) && entry.bidAmount > 0) return 'firstBid';
  return 'unknown';
}

// 수주액: 계약서로 확인된 몫 + 계약 정보가 없는 수주의 낙찰금액. 계약 정보는 2024년까지 드물어(10~34%) 확인된 것만 더하면 연도끼리 비교할 수 없다.
export const awardTotal = (s) => (s?.wonAmount || 0) + (s?.firstBidAmount || 0);

export function companyHistoryStats(history) {
  const stats = {
    bids: history.length,
    wins: 0,
    // 기존 관계도와 업체 색인이 사용하는 wonAmount는 확인된 계약 지분액만 합산한다.
    wonAmount: 0,
    contractCount: 0,
    firstBidAmount: 0,
    firstBidCount: 0,
    unpricedCount: 0,
  };
  for (const entry of history) {
    if (!entry.won) continue;
    stats.wins++;
    const source = companyWinSource(entry);
    if (source === 'contract') {
      stats.contractCount++;
      stats.wonAmount += entry.contractAmount;
    } else if (source === 'firstBid') {
      stats.firstBidCount++;
      stats.firstBidAmount += entry.bidAmount;
    } else {
      stats.unpricedCount++;
    }
  }
  return stats;
}
