// 협상 계약의 가격: 싸게 쓰면 더 이기나, 그리고 업체마다 보통 얼마에 써내나.
//
// 투찰률이 거의 비어 있어(4%) 투찰금액을 배정예산(추정가격 + 부가세)으로 나눈 값을 쓴다.
// 2026-12-24 시험(모두 금액을 아는 협상 입찰 3,875건):
// - 기존 업체를 뺀 도전 업체는 예산의 93% 아래로 쓰면 19%(우연 28%), 97% 이상이면 34%(우연 33%) 수주.
//   업체 실력을 함께 넣고 봐도, 연도·규모·기관·업체 수로 나눠 봐도 싸게 쓴 쪽이 더 이긴 곳은 없었다.
// - 업체의 지난 제안가 가운데 값은 다음 제안가를 2.2~2.9%p 차이로 맞힌다(모두 같은 값으로 볼 때 3.8~5.0).
import { annualGroups, contestType } from './strategy.mjs';

export const LOW = 93, HIGH = 97, MIN = 5, LAST = 12;
const at = (sorted, q) => { const k = (sorted.length - 1) * q, i = Math.floor(k); return sorted[i] + ((sorted[i + 1] ?? sorted[i]) - sorted[i]) * (k - i); };
const when = (r) => String(r.openedAt || r.deadline || '');

// 배정예산 대비 %. 터무니없는 값(단가 입찰, 잘못 적은 금액)은 버린다.
export function budgetPct(bid, amount) {
  if (!(bid > 0) || !(amount > 0)) return null;
  const v = amount / (bid * 1.1) * 100;
  return v >= 50 && v <= 101.5 ? Math.min(100, v) : null;
}

// 입찰마다 그때 알려진 직전 수행사. 기존 업체는 값과 상관없이 잘 지켜서 따로 빼야 한다.
export function incumbents(results) {
  const inc = new Map();
  for (const g of annualGroups(results)) {
    let last = null;
    for (const c of g.cycles) {
      if (last) for (const x of c.rows) inc.set(x.r.id, last);
      last = [...c.rows].reverse().map((x) => x.r.winner?.bizno).find(Boolean) || last;
    }
  }
  for (const r of results) if (!inc.has(r.id) && r.before?.bizno) inc.set(r.id, r.before.bizno);
  return inc;
}

const nego = (results) => results.filter((r) => contestType(r) === 'nego' && r.amount > 0 && r.bidders?.length);

export function priceCheck(results) {
  const rows = nego(results), inc = incumbents(results), sum = { low: [0, 0, 0], high: [0, 0, 0] };
  for (const r of rows) {
    const b = r.bidders, w = r.winner?.bizno;
    if (b.length < 2 || !b.every((x) => x.amount > 0) || !b.some((x) => x.bizno === w)) continue;
    for (const x of b) {
      const v = budgetPct(r.amount, x.amount);
      if (v == null || inc.get(r.id) === x.bizno) continue;
      const s = v < LOW ? sum.low : v >= HIGH ? sum.high : null;
      if (s) { s[0]++; s[1] += x.bizno === w; s[2] += 1 / b.length; }
    }
  }
  const pack = ([n, w, e]) => ({ n, win: n ? Math.round(w / n * 100) : null, even: n ? Math.round(e / n * 100) : null });
  return { low: pack(sum.low), high: pack(sum.high) };
}
// 싸게 쓴 쪽이 뚜렷이 덜 이길 때만 화면에 싣는다. 앞으로 뒤집히면 저절로 사라진다.
export const priceOk = ({ low, high }) => low.n >= 300 && high.n >= 300 && low.win / low.even < 0.9 && high.win / high.even > low.win / low.even + 0.1;

// 업체별 [가운데 값, 대개 이 값부터, 이 값까지, 본 횟수]: 최근 12번, 5번 이상 써낸 곳만
export function priceHabits(results) {
  const by = new Map();
  for (const r of nego(results).sort((a, b) => when(a).localeCompare(when(b)))) for (const x of r.bidders) {
    const v = x.bizno ? budgetPct(r.amount, x.amount) : null;
    if (v != null) (by.get(x.bizno) || by.set(x.bizno, []).get(x.bizno)).push(v);
  }
  const out = {};
  for (const [b, all] of by) {
    if (all.length < MIN) continue;
    const s = all.slice(-LAST).sort((a, c) => a - c);
    out[b] = [Math.round(at(s, 0.5)), Math.round(at(s, 0.1)), Math.round(at(s, 0.9)), s.length];
  }
  return out;
}
