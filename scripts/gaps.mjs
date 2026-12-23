// 개찰 결과의 빈틈 찾기: 최근 넉 달을 4주씩 끊어, 작년·재작년 같은 때보다 눈에 띄게 적으면 수집이 빠진 것으로 본다.
//  2026년 8월 하순~11월이 작년의 5분의 1밖에 없었는데 한 달 동안 몰랐던 일이 있어 넣었다.
const DAY = 864e5, SPAN = 28 * DAY;
const msOf = (r) => Date.parse(String(r.openedAt || r.deadline || '').replace(' ', 'T') + '+09:00');
export function findGaps(results, nowMs = Date.now()) {
  const times = results.map(msOf).filter(Number.isFinite).sort((a, b) => a - b);
  const count = (a, b) => times.filter((t) => t >= a && t < b).length;
  const out = [];
  for (let i = 0; i < 4; i++) {
    const b = nowMs - 7 * DAY - i * SPAN, a = b - SPAN; // 마지막 한 주는 아직 모으는 중일 수 있다
    // 명절이 달마다 옮겨 다녀, 지난 두 해 중 적은 쪽과 견준다. 자료가 그만큼 거슬러 가지 않으면 있는 해만 쓴다.
    const past = [364, 728].filter((d) => a - d * DAY >= times[0]).map((d) => count(a - d * DAY, b - d * DAY));
    const usual = Math.min(...past), n = count(a, b);
    if (past.length && usual >= 40 && n < usual * 0.5) out.push({ from: a, to: b, n, usual });
  }
  return out;
}
