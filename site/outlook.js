// 수주 전망: 고른 사업들에 참여했을 때의 기대 수주액과 범위. 화면(strategy-ui.js)과 과거 시험(scripts/outlook.mjs)이 똑같이 쓴다.
// 사업 하나 = { p: 공고로 나와서 우리가 딸 확률(0~1), v: 예상 금액, lo, hi: 금액 범위, month: 'YYYY-MM' }

// 늘 같은 답이 나오게 씨앗을 고정한 난수
export function seeded(seed = 7) {
  return () => (seed = (seed * 16807) % 2147483647) / 2147483647;
}
const RUNS = 2000;
export function outlook(items, runs = RUNS) {
  const rnd = seeded(), list = items.filter((x) => x.v > 0 && x.p > 0);
  const sums = [], wins = [];
  for (let k = 0; k < runs; k++) {
    let s = 0, n = 0;
    for (const x of list) {
      const hit = rnd() < x.p, u = rnd(); // 금액 난수는 떨어져도 뽑아, 사업 하나를 빼도 나머지가 흔들리지 않게 한다
      if (!hit) continue;
      n++;
      s += x.lo && x.hi ? x.lo + (x.hi - x.lo) * u : x.v;
    }
    sums.push(s); wins.push(n);
  }
  const at = (a, q) => a.sort((x, y) => x - y)[Math.floor((a.length - 1) * q)];
  const months = {};
  for (const x of list) {
    const m = (months[x.month] ??= { n: 0, v: 0, w: 0 });
    m.n++; m.v += x.p * x.v; m.w += x.p;
  }
  return {
    n: list.length, months,
    v: list.reduce((s, x) => s + x.p * x.v, 0), lo: at(sums, 0.1), hi: at(sums, 0.9),
    w: list.reduce((s, x) => s + x.p, 0), wLo: at(wins, 0.1), wHi: at(wins, 0.9),
  };
}
// 지금까지 딴 횟수로 나눈 묶음. 묶음마다 전망 대비 실제 비율이 다르다(scripts/reach.mjs)
export const reachTier = (wins) => (!wins ? 'w0' : wins < 2 ? 'w1' : wins < 4 ? 'w3' : wins < 10 ? 'w9' : 'w10');
