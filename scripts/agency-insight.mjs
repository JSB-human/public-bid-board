// 기관 분석: 새 업체에 열려 있는 기관인지, 누가 주로 따는지, 앞으로 무엇이 나올지를 기관별로 만든다.
//
// '새 업체' = 그 기관에서 딴 기록이 없던 업체. 기록이 쌓이기 전에는 모두 새 업체로 보이므로
// 모은 지 1년이 지난 뒤, 그 기관 결과가 3건 이상 쌓인 다음의 낙찰만 센다.
// 여러 곳이 값만 써내는 견적·최저가는 누가 따도 이상하지 않아서 뺀다.

import { contestType, leadOf } from './strategy.mjs';

const DAY = 86400e3;
const day = (r) => String(r.openedAt || r.deadline || '').slice(0, 10);
const MIN = 5, WEIGHT = 4, SEEN = 3;
export const isQuote = (r) => ['small', 'price'].includes(contestType(r)) || r.participants > 10;
// 건수가 적으면 전체 평균 쪽으로 당긴다
const shrink = (nw, n, base) => (nw + base * WEIGHT) / (n + WEIGHT);
// 평균이 39%쯤이라 그 언저리는 '보통'이다. 이렇게 나누니 다음 낙찰이 새 업체인 비율이 25% / 33% / 43%로 갈렸다(2026-12-23)
export const tierOf = (s) => (s >= 0.5 ? 'open' : s >= 0.3 ? 'mid' : 'closed');

// 낙찰을 날짜순으로 따라가며 새 업체가 땄는지 본다. 같은 날 결과는 서로의 '이전 기록'이 아니다.
export function newcomerEvents(results) {
  const list = results.filter((r) => day(r) && leadOf(r)?.bizno && !isQuote(r)).sort((a, b) => day(a).localeCompare(day(b)));
  if (!list.length) return [];
  const from = new Date(Date.parse(day(list[0])) + 365 * DAY).toISOString().slice(0, 10);
  const won = new Map(), out = [];
  for (let i = 0; i < list.length;) {
    let j = i;
    while (j < list.length && day(list[j]) === day(list[i])) j++;
    for (const r of list.slice(i, j)) {
      const w = won.get(r.org);
      if (w && w.n >= SEEN && day(r) >= from) out.push({ org: r.org, day: day(r), nw: w.who.has(leadOf(r).bizno) ? 0 : 1, r });
    }
    for (const r of list.slice(i, j)) {
      const w = won.get(r.org) || won.set(r.org, { n: 0, who: new Set() }).get(r.org);
      w.n++;
      w.who.add(leadOf(r).bizno);
      for (const m of r.contract?.members || []) if (m.bizno) w.who.add(m.bizno);
    }
    i = j;
  }
  return out;
}

// 그때까지의 기록만으로 단계를 매기고, 바로 다음 낙찰이 실제로 새 업체였는지 센다.
export function checkOpenness(events) {
  const seen = new Map(), tiers = { open: [0, 0], mid: [0, 0], closed: [0, 0] };
  let n = 0, nw = 0;
  for (let i = 0; i < events.length;) {
    let j = i;
    while (j < events.length && events[j].day === events[i].day) j++;
    const base = n ? nw / n : 0;
    if (n >= 200) for (const e of events.slice(i, j)) {
      const g = seen.get(e.org);
      if (!g || g[0] < MIN) continue;
      const t = tiers[tierOf(shrink(g[1], g[0], base))];
      t[0]++; t[1] += e.nw;
    }
    for (const e of events.slice(i, j)) {
      const g = seen.get(e.org) || seen.set(e.org, [0, 0]).get(e.org);
      g[0]++; g[1] += e.nw; n++; nw += e.nw;
    }
    i = j;
  }
  const real = Object.fromEntries(Object.entries(tiers).map(([k, [a, b]]) => [k, { n: a, real: a ? Math.round((b / a) * 100) : null }]));
  return { base: n ? nw / n : 0, tiers: real, ok: real.open.n >= 50 && real.closed.n >= 50 && real.closed.real + 5 <= real.open.real && real.closed.real <= real.mid.real && real.mid.real <= real.open.real };
}

export function buildAgencyInsight(results, bids, forecast, today = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10)) {
  const events = newcomerEvents(results);
  const check = checkOpenness(events);
  const by = new Map();
  const of = (o) => by.get(o) || by.set(o, { rows: [], ev: [], bids: [], next: [] }).get(o);
  for (const r of results) if (day(r)) of(r.org).rows.push(r);
  for (const e of events) of(e.org).ev.push(e);
  // 입찰 마감일이 없으면 개찰일로 본다
  const due = (b) => String(b.deadline || b.detail?.opening || '');
  for (const b of bids) if (due(b).slice(0, 10) >= today) of(b.org).bids.push(b);
  for (const f of forecast?.items || []) if (!f.late && !f.posted) of(f.org).next.push(f);

  const since = new Date(Date.parse(today) - 3 * 365 * DAY).toISOString().slice(0, 10);
  const items = [];
  for (const [org, a] of by) {
    if (a.rows.length < 3) continue;
    const settled = a.rows.filter((r) => leadOf(r)?.bizno);
    const contest = settled.filter((r) => !isQuote(r) && r.participants > 0);
    const wins = new Map();
    for (const r of settled) { const l = leadOf(r); const w = wins.get(l.bizno) || wins.set(l.bizno, { b: l.bizno, name: l.name, w: 0 }).get(l.bizno); w.w++; }
    const top = [...wins.values()].sort((x, y) => y.w - x.w).slice(0, 5);
    const n = a.ev.length, nw = a.ev.reduce((s, e) => s + e.nw, 0), s = shrink(nw, n, check.base);
    const months = new Array(12).fill(0);
    const recent = a.rows.filter((r) => day(r) >= since);
    for (const r of recent) months[Number(day(r).slice(5, 7)) - 1]++;
    const peak = months.indexOf(Math.max(...months));
    const next = a.next.sort((x, y) => (x.expectedDate < today) - (y.expectedDate < today) || x.expectedDate.localeCompare(y.expectedDate));
    items.push({
      o: org, n: a.rows.length, won: settled.length, failed: a.rows.filter((r) => r.status === '유찰').length, firms: wins.size,
      ...(check.ok && n >= MIN ? { t: tierOf(s), s: Math.round(s * 1000) / 1000, nw: [nw, n] } : {}),
      ...(contest.length >= 3 ? { avg: Math.round((contest.reduce((t, r) => t + r.participants, 0) / contest.length) * 10) / 10, solo: Math.round((contest.filter((r) => r.participants === 1).length / contest.length) * 100) } : {}),
      ...(top.length ? { top } : {}),
      ...(recent.length >= 10 && months[peak] / recent.length >= 0.35 ? { peak: [peak + 1, Math.round((months[peak] / recent.length) * 100)] } : {}),
      fresh: a.ev.filter((e) => e.nw).slice(-3).reverse().map(({ r }) => ({ id: r.id, title: r.title, date: day(r), b: leadOf(r).bizno, name: leadOf(r).name, p: r.participants || null })),
      nextN: next.length,
      next: next.slice(0, 5).map((f) => ({ title: f.title, when: f.expectedDate, amount: f.size?.v || f.lastAmount || f.avgAmount || null, ...(f.takeover ? { tier: f.takeover.tier } : {}), ...(f.incumbent ? { b: f.incumbent.bizno, name: f.incumbent.name } : {}) })),
      bids: a.bids.sort((x, y) => due(x).localeCompare(due(y))).slice(0, 8).map((b) => ({ id: b.id, title: b.title, deadline: due(b), ...(b.deadline ? {} : { open: 1 }), amount: b.amount ?? null })),
    });
  }
  items.sort((x, y) => y.n - x.n);
  return { updatedAt: new Date().toISOString(), base: Math.round(check.base * 100), check: check.tiers, items };
}
