// 수주 전망의 과거 시험: 여섯 달 전과 열두 달 전으로 돌아가 '그때까지의 자료만으로' 전망하고, 회사들이 실제로 참여한 사업에서 딴 금액과 견준다.
import { buildForecast, titleSim, contestType, kindOf } from './strategy.mjs';
import { dayOf } from './match.mjs';
import { outlook } from '../site/outlook.js';

const DAY = 86400e3, SPAN = 180;
const EST_TO_WON = 1.075; // 추정가격 → 부가세 든 금액(strategy.mjs 와 같은 값)
const msOf = (r) => Date.parse(String(r.openedAt || r.deadline || '').replace(' ', 'T') + '+09:00');
const wonAmount = (r) => r.contract?.amount || r.winner?.amount || (r.amount || 0) * EST_TO_WON;

export function outlookPairs(results, T, chance, first) {
  const before = results.filter((r) => msOf(r) < T), after = new Map(), hist = new Map(), cos = new Map();
  for (const r of results) if (msOf(r) >= T && msOf(r) < T + SPAN * DAY && r.winner?.bizno && r.bidders?.length) (after.get(r.org) || after.set(r.org, []).get(r.org)).push(r);
  for (const r of before) {
    (hist.get(r.org) || hist.set(r.org, []).get(r.org)).push(r);
    for (const b of new Set((r.bidders || []).map((x) => x.bizno).filter(Boolean))) {
      const c = cos.get(b) || cos.set(b, { bizno: b, wins: 0, bids: 0, orgs: new Set(), kinds: new Set() }).get(b);
      c.bids++;
      chance.addSize(c, r.amount);
      if (r.winner?.bizno === b) { c.wins++; c.orgs.add(r.org); c.kinds.add(kindOf(r)); }
    }
  }
  for (const h of hist.values()) h.sort((a, b) => dayOf(a).localeCompare(dayOf(b)));
  const known = new Set(); // 전망에 미리 있던 사업의 실제 공고
  const last = new Map(before.map((r) => [r.id, r])), w = chance.fitLogistic(chance.chanceRows(before, first)), out = [];
  for (const f of buildForecast([], before, T).items) {
    if (f.late || f.daysUntil < -14 || f.daysUntil > SPAN - 15 || !(f.size?.v > 0)) continue;
    const prev = last.get(f.id), award = prev && contestType(prev) !== 'sole' ? prev.award : '';
    const real = (after.get(f.org) || []).filter((r) => titleSim(r.title, f.baseTitle) >= 0.65 && contestType(r) !== 'sole').sort((a, b) => msOf(a) - msOf(b))[0];
    if (!real) continue;
    known.add(real.id);
    const m = chance.marketFeatures({ title: f.baseTitle, org: f.org, amount: f.lastAmount, award }, hist.get(f.org) || []);
    for (const b of new Set(real.bidders.map((x) => x.bizno).filter(Boolean))) {
      const c = cos.get(b);
      if (!c || c.bids < 5) continue;
      const p = chance.predict(w, chance.vector(m, { ...c, ...chance.usual(c), wonOrg: c.orgs.has(f.org), wonKind: c.kinds.has(f.kind) }));
      const y = real.winner.bizno === b;
      out.push({ b, p, v: f.size.v, lo: f.size.lo, hi: f.size.hi, month: '', y: +y, got: y ? wonAmount(real) : 0 });
    }
  }
  // 이 기간에 회사들이 딴 금액 중 전망에 미리 있던 몫
  let all = 0, seen = 0;
  for (const r of [...after.values()].flat()) if ((cos.get(r.winner.bizno)?.bids || 0) >= 5) {
    all += wonAmount(r);
    if (known.has(r.id)) seen += wonAmount(r);
  }
  return { pairs: out, all, seen };
}

// 전망한 금액이 실제와 크게 다르면 화면에 싣지 않는다
export const outlookOk = (c) => !!c && c.said / c.real > 0.8 && c.said / c.real < 1.25 && c.inside >= 70;

export function outlookCheck(results, chance, nowMs = Date.now()) {
  const list = results.filter((r) => msOf(r));
  const start = list.reduce((m, r) => Math.min(m, msOf(r)), Infinity);
  const first = new Date(start + 365 * DAY).toISOString().slice(0, 10);
  let n = 0, said = 0, real = 0, saidN = 0, realN = 0, cos = 0, inside = 0, all = 0, seen = 0;
  for (const back of [SPAN * 2, SPAN]) {
    const past = outlookPairs(list, nowMs - back * DAY, chance, first), by = new Map();
    all += past.all; seen += past.seen;
    for (const x of past.pairs) {
      n++; said += x.p * x.v; real += x.got; saidN += x.p; realN += x.y;
      (by.get(x.b) || by.set(x.b, []).get(x.b)).push(x);
    }
    for (const xs of by.values()) {
      if (xs.length < 4) continue; // 한두 건이면 범위가 '0 아니면 전부'라 재는 뜻이 없다
      const o = outlook(xs, 400), got = xs.reduce((s, x) => s + x.got, 0);
      cos++;
      if (got >= o.lo * 0.99 && got <= o.hi * 1.01) inside++;
    }
  }
  if (n < 200 || cos < 30) return null;
  return { n, said: Math.round(said), real: Math.round(real), saidN: Math.round(saidN), realN, cos, inside: Math.round((inside / cos) * 100), cover: Math.round((seen / all) * 100) };
}
