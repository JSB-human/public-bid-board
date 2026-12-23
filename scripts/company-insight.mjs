// 회사 분석: 쌓인 결과를 엮어야만 보이는 것(강한 기관·맞대결 전적·수주 쏠림·지키고 뺏은 사업·곧 다시 나올 사업)을 회사별로 만든다.
//
// '강하다'는 말은 시험에서 확인된 조건에만 쓴다(2026-12-23, 경쟁 입찰 기준):
// - 두 번 이상 이긴 기관: 다음 참여 때 61~64% 낙찰(그 회사 평소 승률로는 47~52%)
// - 맞대결 3번 이상 전승: 다음에도 86% 앞섬. 전승이 아니면 50~65%라 전적만 보여 준다.

import { annualGroups, contestType, leadOf } from './strategy.mjs';
import { isReplaced } from './takeover.mjs';
import { companyWinSource } from '../site/company-stats.js';

const DAY = 86400e3;
const day = (r) => String(r.openedAt || r.deadline || '').slice(0, 10);
const wonRow = (c) => [...c.rows].reverse().find((x) => leadOf(x.r)?.bizno)?.r;

// 실력을 겨룬 입찰인가. 한 곳과 협의하는 수의시담, 여러 곳이 값만 써내는 견적·최저가는 전적에서 뺀다.
export function isContest(r) {
  const n = new Set((r.bidders || []).map((b) => b.bizno).filter(Boolean)).size;
  return !!r.winner?.bizno && n >= 2 && n <= 10 && !['sole', 'small', 'price'].includes(contestType(r));
}

export function buildCompanyInsight(companies, results, forecast, today = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10)) {
  const by = new Map();
  const names = new Map(companies.map((c) => [c.bizno, c.name]));
  const of = (b) => by.get(b) || by.set(b, { orgs: new Map(), vs: new Map(), keep: 0, term: 0, lost: [], taken: [], next: [] }).get(b);
  const nameOf = (b, fallback) => names.get(b) || fallback || '';

  for (const r of results) {
    if (!isContest(r)) continue;
    const ids = [...new Set(r.bidders.map((b) => b.bizno).filter(Boolean))];
    const w = r.winner.bizno;
    for (const b of ids) {
      const c = of(b);
      const o = c.orgs.get(r.org) || c.orgs.set(r.org, [0, 0]).get(r.org);
      o[0]++; if (b === w) o[1]++;
      if (b === w || !ids.includes(w)) continue;
      // 둘 중 하나가 낙찰된 경우만 전적으로 센다
      const v = c.vs.get(w) || c.vs.set(w, [0, 0]).get(w); v[1]++;
      const u = of(w), x = u.vs.get(b) || u.vs.set(b, [0, 0]).get(b); x[0]++;
    }
  }

  // 해마다 나오는 사업을 이듬해에도 지켰나
  let keepAll = 0, termAll = 0;
  for (const g of annualGroups(results)) for (let i = 1; i < g.cycles.length; i++) {
    const a = wonRow(g.cycles[i - 1]), b = wonRow(g.cycles[i]);
    const gap = (g.cycles[i].firstMs - g.cycles[i - 1].firstMs) / DAY;
    if (!a || !b || gap < 200 || gap > 550) continue;
    const from = leadOf(a), to = leadOf(b), c = of(from.bizno);
    c.term++; termAll++;
    if (!isReplaced(a, b)) { c.keep++; keepAll++; continue; }
    const base = { id: b.id, title: b.title, org: b.org, date: day(b) };
    c.lost.push({ ...base, b: to.bizno, name: nameOf(to.bizno, to.name) });
    of(to.bizno).taken.push({ ...base, b: from.bizno, name: nameOf(from.bizno, from.name) });
  }

  // 이미 결과가 난 공고는 '다시 나올 사업'이 아니다.
  const done = new Set(results.filter((r) => r.winner?.bizno).map((r) => r.id));
  for (const f of forecast?.items || []) {
    if (!f.incumbent?.bizno || f.late || (f.posted && done.has(f.posted.id))) continue;
    of(f.incumbent.bizno).next.push({ title: f.title, org: f.org, when: f.expectedDate, amount: f.size?.v || f.lastAmount || f.avgAmount || null,
      ...(f.takeover ? { tier: f.takeover.tier } : {}), ...(f.posted ? { bid: f.posted.id } : {}) });
  }

  const items = {};
  const recent = (list) => list.sort((a, b) => b.date.localeCompare(a.date)).slice(0, 3);
  for (const co of companies) {
    const c = by.get(co.bizno), won = (co.history || []).filter((h) => h.won);
    const out = {};
    if (c) {
      const orgs = [...c.orgs].map(([org, [n, w]]) => ({ org, n, w }));
      const strong = orgs.filter((o) => o.w >= 2 && o.w / o.n >= 0.5).sort((a, b) => b.w - a.w || a.n - b.n).slice(0, 4);
      const cold = orgs.filter((o) => o.w === 0 && o.n >= 3).sort((a, b) => b.n - a.n).slice(0, 3);
      const vs = [...c.vs].map(([b, [w, l]]) => ({ b, name: nameOf(b), w, l })).filter((v) => v.name && v.w + v.l >= 3)
        .sort((a, b) => b.w + b.l - (a.w + a.l) || b.w - a.w).slice(0, 6);
      if (strong.length) out.strong = strong;
      if (cold.length) out.cold = cold;
      if (vs.length) out.vs = vs;
      if (c.term >= 3) out.keep = [c.keep, c.term];
      if (c.lost.length) out.lost = recent(c.lost);
      if (c.taken.length) { out.taken = recent(c.taken); out.takenN = c.taken.length; }
      if (c.next.length) {
        // 공고 뜬 것 → 앞으로 나올 것 → 예상일이 지난 것
        const rank = (x) => (x.bid ? 0 : x.when >= today ? 1 : 2);
        c.next.sort((a, b) => rank(a) - rank(b) || a.when.localeCompare(b.when));
        out.nextN = c.next.length;
        out.nextAmount = c.next.reduce((s, x) => s + (x.amount || 0), 0);
        out.next = c.next.slice(0, 5);
      }
    }
    if (won.length >= 5) {
      const sum = new Map(); let all = 0, known = 0;
      for (const h of won) {
        const src = companyWinSource(h);
        const v = src === 'contract' ? h.contractAmount : src === 'firstBid' ? h.bidAmount : 0;
        if (!v) continue;
        known++; all += v; sum.set(h.org, (sum.get(h.org) || 0) + v);
      }
      // 금액을 아는 수주가 대부분일 때만 쏠림을 말한다
      if (known >= 5 && known / won.length >= 0.7) {
        const [org, v] = [...sum].sort((a, b) => b[1] - a[1])[0];
        out.top = { org, pct: Math.round((v / all) * 100), orgs: sum.size, n: known };
      }
    }
    if (Object.keys(out).length) items[co.bizno] = out;
  }
  return { updatedAt: new Date().toISOString(), keepBase: termAll ? Math.round((keepAll / termAll) * 100) : null, items };
}
