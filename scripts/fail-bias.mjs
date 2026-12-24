// 유찰 가능성의 치우침 보정. 지난 여섯 달을 달마다 '그때까지의 자료만으로' 다시 말해 보고, 실제보다 높거나 낮게 말한 만큼 고친다.
// 처음 공고와 재공고가 다르고, 재공고는 앞서 유찰될 때 몇 곳이 왔는지에 따라 또 다르다.
// 2026년 3~12월 5,811건 시험: 오차 0.221 → 0.214, 재공고는 70%라 말하고 실제 80%이던 것이 80%로 맞았다(2026-12-24).
import { failModel, failChance, titleSim, contestType, isRenotice, PARTS } from './strategy.mjs';
import { isFailed } from './aftermath.mjs';
import { turnout } from '../site/fate.js';

const DAY = 86400e3, STEP = 30, WINDOW = 180, PRIOR = 100, WEIGHT = 20;
const msOf = (x) => Date.parse(String(x.openedAt || x.deadline || '').replace(' ', 'T') + '+09:00');
const logit = (p) => Math.log(p / (1 - p)), clamp = (p) => Math.min(0.98, Math.max(0.02, p));

export function orgIndex(results) {
  const by = new Map();
  for (const r of results) { const ms = msOf(r); if (Number.isFinite(ms) && isFailed(r)) (by.get(r.org) || by.set(r.org, []).get(r.org)).push({ r, ms }); }
  for (const list of by.values()) list.sort((a, b) => a.ms - b.ms);
  return by;
}
// 이 공고 바로 앞에 유찰된 회차 → { id, d 개찰일, n 들어온 업체 수(모르면 null) }
export function lastFail(x, index) {
  const ms = msOf(x);
  const p = (index.get(x.org) || []).filter((f) => f.r.id !== x.id && f.ms < ms && ms - f.ms < PRIOR * DAY && titleSim(f.r.title, x.title) >= 0.8).at(-1);
  return p ? { id: p.r.id, d: p.r.openedAt.slice(0, 10), n: turnout(p.r).n } : null;
}
export const biasGroup = (x, was) => (!was ? (isRenotice(x) ? 're' : 'first') : was.n == null ? 're' : was.n > 1 ? 'two' : was.n ? 'one' : 'zero');

const shiftOf = (rows) => {
  const by = {};
  for (const x of rows) { const e = (by[x.g] ??= [0, 0, 0]); e[0]++; e[1] += x.p; e[2] += x.y; }
  return Object.fromEntries(Object.entries(by).map(([g, [n, p, y]]) => { const mean = p / n; return [g, logit(clamp((y + mean * WEIGHT) / (n + WEIGHT))) - logit(mean)]; }));
};
export const fixed = (p, shift) => 1 / (1 + Math.exp(-(logit(clamp(p)) + (shift || 0))));

export function buildFailBias(results, nowMs = Date.now(), months = 12) {
  const index = orgIndex(results), rows = [];
  for (const r of results) {
    if ((r.status !== '유찰' && r.status !== '개찰완료') || !r.openedAt || contestType(r) === 'sole') continue;
    const ms = msOf(r);
    if (ms >= nowMs - months * STEP * DAY && ms < nowMs) rows.push({ r, ms, y: +(r.status === '유찰'), g: biasGroup(r, lastFail(r, index)) });
  }
  const done = [], sum = { n: 0, before: 0, after: 0 };
  for (let k = months; k >= 1; k--) {
    const at = nowMs - k * STEP * DAY, model = failModel(results, at), shift = shiftOf(done.filter((x) => x.ms > at - WINDOW * DAY));
    const now = rows.filter((x) => x.ms >= at && x.ms < at + STEP * DAY);
    for (const x of now) {
      const f = failChance(x.r, model);
      if (!f) continue;
      x.p = clamp(f.p / 100);
      if (k <= months - 3) { sum.n++; sum.before += (x.p - x.y) ** 2; sum.after += (fixed(x.p, shift[x.g]) - x.y) ** 2; }
    }
    done.push(...now.filter((x) => x.p != null));
  }
  const check = sum.n ? { n: sum.n, before: Math.round((sum.before / sum.n) * 1e4) / 1e4, after: Math.round((sum.after / sum.n) * 1e4) / 1e4 } : { n: 0 };
  return { check, ok: sum.n >= 500 && check.after < check.before, shift: shiftOf(done.filter((x) => x.ms > nowMs - WINDOW * DAY)), index };
}

// 예상 참여 업체 수: 유찰될 때(거의 다 한 곳)와 아닐 때를 유찰 가능성만큼 섞는다.
// 유찰을 빼고 세면 '3곳 예상'인데 유찰 가능성 86%처럼 앞뒤가 안 맞는다. 지난 9개월 5,349건 시험: 딱 맞음 19% → 50%, 범위 안 40% → 88%(2026-12-24).
export function expectTurnout(p, sorted) {
  const at = (u) => (u <= p || !sorted.length ? 1 : sorted[Math.min(sorted.length - 1, Math.floor((sorted.length * (u - p)) / (1 - p)))]);
  return { mid: at(0.5), lo: at(0.1), hi: at(0.9) };
}

// 진행 중 공고의 유찰 가능성을 고치고 예상 참여를 내고, 앞서 유찰된 회차를 붙인다
export function applyFailBias(strategy, bids, bias) {
  let moved = 0, was = 0;
  for (const b of bids) {
    const f = strategy.byBid?.[b.id]?.fail;
    if (!f) continue;
    const last = lastFail(b, bias.index);
    if (last) { f.was = last; was++; }
    if (bias.ok) {
      const p = Math.round(fixed(f.p / 100, bias.shift[biasGroup(b, last)]) * 100);
      if (Math.abs(p - f.p) >= 5) moved++;
      f.p = p;
    }
    const pr = strategy.byBid[b.id].pricing;
    if (pr?.parts?.[PARTS] && contestType(b) !== 'sole') pr.come = expectTurnout(f.p / 100, pr.parts[PARTS]);
  }
  return { moved, was };
}
