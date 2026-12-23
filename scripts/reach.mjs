// 전망 대비 실제: 여섯 달 전과 열두 달 전에 '노릴 사업' 화면이 있었다면 회사마다 얼마로 전망했을지 만들고, 그 뒤 반년에 실제로 딴 금액과 견준다.
// 추천한 사업의 확률 자체는 맞지만(0~1승 회사가 실제로 들어간 191건: 예상 11.5건, 실제 15건) 회사들은 추천의 일부에만 들어가고
// 이길 확률이 더 낮은 다른 입찰에도 들어간다. 그래서 딴 적이 거의 없는 회사는 전망이 실제보다 크다: 0승 41%, 1승 61%, 그 위는 87~95%(2026-12-23 시험).
import { buildForecast, contestType } from './strategy.mjs';
import { snapshot, dayOf } from './match.mjs';
import { flatTitle, matchVector, targetRank } from '../site/match.js';
import { reachTier } from '../site/outlook.js';

const DAY = 86400e3, SPAN = 180, OPEN_DAYS = 14, TOP = 20, EST_TO_WON = 1.075;
const dayStr = (t) => new Date(t).toISOString().slice(0, 10);
const wonAmount = (r) => r.contract?.amount || r.winner?.amount || (r.amount || 0) * EST_TO_WON;

export function reachRows(list, T, { chance, regions, w, come, first }) {
  const s = snapshot(list, dayStr(T), regions, chance, SPAN), cw = chance.fitLogistic(chance.chanceRows(s.before, first));
  const yearAgo = dayStr(T - 365 * DAY), openTo = dayStr(T + OPEN_DAYS * DAY), hist = new Map(), last = new Map(), year = new Map(), won = new Map();
  for (const r of s.before) {
    (hist.get(r.org) || hist.set(r.org, []).get(r.org)).push(r);
    last.set(r.id, r);
    if (dayOf(r) >= yearAgo && contestType(r) !== 'sole') for (const b of new Set(r.bidders.map((x) => x.bizno))) year.set(b, (year.get(b) || 0) + 1);
  }
  for (const { r } of s.xs) if (r.winner?.bizno) won.set(r.winner.bizno, (won.get(r.winner.bizno) || 0) + wonAmount(r));
  // 그날 이미 떠 있던 공고(보름 안에 개찰한 것으로 어림)와 그날의 발주 예측
  const xs = s.xs.filter((x) => x.amount && dayOf(x.r) < openTo).map((x) => ({ ...x, v: x.amount * EST_TO_WON, come: 1 }));
  for (const f of buildForecast([], s.before, T).items) {
    if (f.late || f.daysUntil > SPAN || !(f.size?.v > 0)) continue;
    const prev = last.get(f.id), award = prev && contestType(prev) !== 'sole' ? prev.award : '', amount = f.size.v / EST_TO_WON;
    const m = chance.marketFeatures({ title: f.baseTitle, org: f.org, amount, award }, hist.get(f.org) || []);
    if (m.type !== 'sole') xs.push({ m, flat: flatTitle(f.title), org: f.org, kind: f.kind, amount, incumbent: m.incumbent, joined: m.joined, v: f.size.v, come: come(f) });
  }
  return s.cos.map((k) => {
    const b = k.c.bizno, all = xs.map((x) => {
      const q = chance.predict(cw, chance.vector(x.m, { ...k.me, wonOrg: k.orgs.has(x.org), wonKind: k.kinds.has(x.kind) }));
      return { mine: x.incumbent === b, v: q * x.come * x.v, s: targetRank(w, matchVector(k.c, x), q) * x.come };
    });
    const mine = all.filter((x) => x.mine), pace = Math.round((year.get(b) || 0) / 2);
    const news = all.filter((x) => !x.mine).sort((x, y) => y.s - x.s).slice(0, Math.max(1, Math.min(TOP, pace - mine.length)));
    return { b, tier: reachTier(k.me.wins), said: [...mine, ...news].reduce((t, x) => t + x.v, 0), real: won.get(b) || 0 };
  });
}

// 두 시점이 크게 다르면(한쪽이 다른 쪽의 두 배 넘게) 믿을 수 없어 싣지 않는다
export function reachTable(windows) {
  const out = {};
  const sum = (rows, k) => rows.reduce((t, x) => t + x[k], 0);
  for (const tier of new Set(windows.flat().map((x) => x.tier))) {
    const parts = windows.map((w) => w.filter((x) => x.tier === tier)), all = parts.flat();
    const rates = parts.map((p) => sum(p, 'real') / sum(p, 'said'));
    if (parts.some((p) => p.length < 50) || !rates.every((r) => r > 0 && Number.isFinite(r)) || Math.max(...rates) > Math.min(...rates) * 2) continue;
    out[tier] = { n: all.length, pct: Math.round((sum(all, 'real') / sum(all, 'said')) * 100), each: rates.map((r) => Math.round(r * 100)) };
  }
  return out;
}

// 두 시점 모두 전망의 80%에 못 미친 묶음만 화면에서 알린다(나머지는 87~95%로 크게 다르지 않았다)
export const reachLow = (table) => Object.fromEntries(Object.entries(table).filter(([, x]) => Math.max(...x.each) < 80).map(([k, x]) => [k, { n: x.n, pct: x.pct }]));

export function reachCheck(results, opts, nowMs = Date.now()) {
  const list = results.filter((r) => dayOf(r) && r.bidders?.length).sort((a, b) => dayOf(a).localeCompare(dayOf(b)));
  const first = dayStr(Date.parse(dayOf(list[0])) + 365 * DAY);
  return reachTable([SPAN * 2, SPAN].map((back) => reachRows(list, nowMs - back * DAY, { ...opts, first })));
}
