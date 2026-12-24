// 수행사 교체 가능성: 해마다 나오는 사업에서 '다음 회차에 하던 업체가 빠진 비율'을 조건별로 배운다(로지스틱 회귀).
// 조건은 다음 공고가 나오기 전에 알 수 있는 것만 쓴다. 화면에 내는 숫자는 모델이 부른 확률이 아니라,
// 과거를 차례로 따라가며 '그때까지의 자료만으로' 맞혀 본 시험에서 실제로 바뀐 비율이다.

import { leadOf, contestType, amountBand, contractYears, isRenotice } from './strategy.mjs';
import { fitLogistic, predict, evaluate } from './chance.mjs';

const DAY = 86400e3;
const LEAD_DAYS = 60; // 개찰 두 달 전까지 나온 결과만 쓴다(공고가 뜨기 전에 하는 예측이라서)
const MIN_GAP = 200, SLACK = 185; // 계약이 끝난 다음 회차로 볼 간격(일). 한 해 계약이면 200~550일
const L2 = 8; // 표본이 천 건 남짓이라 세게 눌러 과신을 줄인다
const wonRow = (c) => [...c.rows].reverse().find((x) => leadOf(x.r)?.bizno)?.r;
const day = (ms) => new Date(ms + 9 * 3600e3).toISOString().slice(0, 10);

// 다음 회차 계약에 기존 업체가 공동으로라도 남아 있으면 '바뀐 것'으로 치지 않는다.
export function isReplaced(prev, next) {
  const inc = leadOf(prev).bizno;
  return leadOf(next).bizno !== inc && !(next.contract?.members || []).some((m) => m.bizno === inc);
}

// 기관별로 '업체가 딴 날'을 모아 둔다.
export function winsByOrg(groups) {
  const m = new Map();
  for (const g of groups) for (const { r, ms } of g.rows) {
    const b = leadOf(r)?.bizno;
    if (!b) continue;
    const k = `${g.org}|${b}`;
    (m.get(k) || m.set(k, []).get(k)).push(ms);
  }
  return m;
}

// 이어서 볼 수 있는 두 회차인가
function step(g, i) {
  const a = wonRow(g.cycles[i - 1]), b = wonRow(g.cycles[i]);
  const gap = (g.cycles[i].firstMs - g.cycles[i - 1].firstMs) / DAY;
  return a && b && gap >= MIN_GAP && Math.abs(gap - 365 * contractYears(g.cycles[i - 1].rows)) <= SLACK ? { a, b } : null;
}
// 업체마다 '맡던 사업의 다음 회차'에서 지켰나 놓쳤나: { 업체: [{ at, lost }] }
export function renewalsOf(groups) {
  const m = new Map();
  for (const g of groups) for (let i = 1; i < g.cycles.length; i++) {
    const s = step(g, i);
    if (!s) continue;
    const inc = leadOf(s.a).bizno;
    (m.get(inc) || m.set(inc, []).get(inc)).push({ at: g.cycles[i].lastMs, lost: isReplaced(s.a, s.b) ? 1 : 0 });
  }
  return m;
}

// g 의 i 번째 회차가 나오기 전에 보이는 모습. before: 이 시각 전의 결과만 본다.
export function takeoverFacts(g, i, wins, before, renewals) {
  const prev = g.cycles[i - 1] && wonRow(g.cycles[i - 1]);
  if (!prev) return null;
  const inc = leadOf(prev).bizno;
  let streak = 0, moved = false;
  for (let k = i - 1; k >= 0; k--) {
    const w = wonRow(g.cycles[k]);
    if (!w) continue;
    if (leadOf(w).bizno !== inc) { moved = true; break; }
    streak++;
  }
  const type = contestType(prev);
  const n = prev.participants > 0 ? prev.participants : null;
  const past = (renewals?.get(inc) || []).filter((x) => x.at < before);
  return {
    inc, streak, moved, n, big: amountBand(prev.amount) === '15p',
    // 여러 곳이 값만 써내는 견적·최저가 경쟁. 해마다 바뀌는 게 보통이라 '기회'와는 뜻이 다르다.
    lottery: type === 'small' || type === 'price' || n > 10,
    orgWins: (wins.get(`${g.org}|${inc}`) || []).filter((t) => t < before).length,
    renew: [past.length, past.reduce((s, x) => s + x.lost, 0)], // 맡던 사업의 다음 회차가 나온 횟수, 그중 놓친 횟수
    joint: (prev.contract?.members || []).length > 1,
    rivals: (prev.bidders || []).filter((b) => b.bizno && b.bizno !== inc).slice(0, 3).map((b) => ({ bizno: b.bizno, name: b.name })),
  };
}
export const FEATURES = ['bias', 'rivals', 'moved', 'lottery', 'big', 'orgWins', 'loses', 'joint'];
// 업체가 다른 사업에서 놓친 비율. 이력이 적으면 평균(25%) 쪽으로 당긴다. 넣으니 판별력이 0.654 → 0.678, 앞뒤 기간 모두 올랐다(2026-12-23).
const logit = (q) => Math.log(q / (1 - q));
const losesOf = ([n, lost]) => logit((lost + 1) / (n + 4)) - logit(0.25);
export const takeoverVector = (f) => [1, Math.log(Math.min(f.n || 1, 40)), +f.moved, +f.lottery, +f.big, Math.log(1 + f.orgWins), losesOf(f.renew), +f.joint];

// 한 해 치 추정가격이 지난 회차의 몇 배인가. 화면에만 쓴다: 규모가 달라지면 더 바뀌는지 재 보니 앞 기간 16→30%, 최근 17→20%로 고르지 않아 확률에는 넣지 않았다(2026-12-24).
export function growOf(cycle, bid) {
  const last = wonRow(cycle)?.amount || cycle.rows.at(-1).r.amount;
  return last > 0 && bid.amount > 0 ? (bid.amount / contractYears([{ r: bid }])) / (last / contractYears(cycle.rows)) : null;
}

export function takeoverRows(groups, wins = winsByOrg(groups), renewals = renewalsOf(groups)) {
  const out = [];
  for (const g of groups) for (let i = 1; i < g.cycles.length; i++) {
    const s = step(g, i);
    if (!s) continue;
    const f = takeoverFacts(g, i, wins, g.cycles[i].firstMs - LEAD_DAYS * DAY, renewals);
    out.push({ day: day(g.cycles[i].lastMs), y: isReplaced(s.a, s.b) ? 1 : 0, f, x: takeoverVector(f), first: contestType(s.b) !== 'sole' && !isRenotice(s.b) && g.cycles[i].rows.length === 1 });
  }
  return out.sort((p, q) => p.day.localeCompare(q.day));
}

// 단계 경계(모델이 부른 확률). 단계마다 실제로 바뀐 비율은 시험에서 센다.
// 견적 경쟁은 섞으면 '높음'의 숫자가 부풀려져서(80% 대 38%) 따로 둔다.
export const TIERS = ['low', 'mid', 'high', 'quote'];
export const tierOf = (p, f) => (f.lottery ? 'quote' : p < 0.2 ? 'low' : p < 0.33 ? 'mid' : 'high');
const FOLDS = 5, MIN_TRAIN = 400;

// 앞의 자료로 배우고 바로 뒤 구간을 맞혀 보기를 되풀이한다. 같은 날 결과는 한 구간에 둔다.
export function walkForward(rows) {
  const out = [];
  const size = Math.ceil((rows.length - MIN_TRAIN) / FOLDS);
  let s = MIN_TRAIN;
  while (s < rows.length) {
    while (s < rows.length && rows[s].day === rows[s - 1].day) s++;
    let e = Math.min(rows.length, s + size);
    while (e < rows.length && rows[e].day === rows[e - 1].day) e++;
    const w = fitLogistic(rows.slice(0, s), L2);
    for (const r of rows.slice(s, e)) out.push({ ...r, p: predict(w, r.x) });
    s = e;
  }
  return out;
}

export function buildTakeoverModel(groups) {
  const wins = winsByOrg(groups), renewals = renewalsOf(groups);
  const rows = takeoverRows(groups, wins, renewals);
  if (rows.length < MIN_TRAIN * 2) return null;
  const seen = walkForward(rows);
  const contest = seen.filter((r) => !r.f.lottery);
  const said = contest.map((r) => ({ y: r.y, x: [Math.log(r.p / (1 - r.p))] }));
  const count = (list) => Object.fromEntries(TIERS.map((k) => {
    const q = list.filter((r) => tierOf(r.p, r.f) === k);
    return [k, { n: q.length, real: q.length ? Math.round((q.reduce((a, r) => a + r.y, 0) / q.length) * 100) : null }];
  }));
  const tiers = count(seen);
  const first = count(seen.filter((r) => r.first)); // 이미 올라온 첫 공고(재공고·수의시담 아님)만 따로 잰 비율
  // 시험에서 단계 순서대로 뚜렷이 갈리지 않으면 화면에 내지 않는다.
  const ok = tiers.low.n >= 50 && tiers.high.n >= 50 && tiers.low.real + 5 <= tiers.mid.real && tiers.mid.real + 5 <= tiers.high.real;
  return {
    ok, wins, renewals, w: fitLogistic(rows, L2), n: rows.length,
    base: Math.round((rows.reduce((a, r) => a + r.y, 0) / rows.length) * 100),
    check: { from: seen[0].day, n: seen.length, auc: Math.round(evaluate([1], said).auc * 1000) / 1000, tiers, first },
  };
}

// 다음 회차 예측 한 건. posted: 이미 첫 공고가 올라왔으면 첫 공고끼리 잰 비율을 쓴다.
export function takeoverFor(model, g, nowMs = Date.now(), posted = false) {
  if (!model?.ok) return null;
  const f = takeoverFacts(g, g.cycles.length, model.wins, nowMs, model.renewals);
  if (!f) return null;
  const tier = tierOf(predict(model.w, takeoverVector(f)), f);
  const seen = posted && model.check.first?.[tier].n >= 50 ? model.check.first[tier] : model.check.tiers[tier];
  return { tier, real: seen.real, n: f.n, streak: f.streak, moved: f.moved, orgWins: f.orgWins, ...(f.renew[0] ? { renew: f.renew } : {}), rivals: f.rivals };
}
