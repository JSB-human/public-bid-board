// 함께할 업체: 비슷한 지난 사업에서 후보를 모으고, 근거별로 '실제로 함께한 비율'을 과거 공동계약으로 잰다.
//
// 전에는 지역 35점·이 기관 26점처럼 어림한 점수로 줄 세웠다. 재 보니(2026-12-23) 이 기관에 참여한 적만 있는 곳은 2%만 실제 상대였다.
import { titleSim, leadMember } from './strategy.mjs';
import { mateTier } from '../site/mates.js';

const DAY = 86400e3, SIM = 0.6, GAP = 60, LAG = 30, IDLE = 730;
const msOf = (r) => Date.parse(String(r.openedAt || r.deadline || '').replace(' ', 'T') + '+09:00');
export const membersOf = (r) => [...new Set((r.contract?.members || []).map((m) => m.bizno).filter(Boolean))];
const bidders = (r) => [...new Set((r.bidders || []).map((b) => b.bizno).filter(Boolean))];

// 같은 기관의 비슷한 지난 사업에서: m 공동수급 구성원 · w 수주사 · j 그 밖의 참여사
export function matesOf(x, hist, before = Infinity) {
  const m = new Set(), w = new Set(), j = new Set();
  for (const r of hist) {
    if (r.id === x.id || !(msOf(r) < before) || titleSim(r.title, x.title) < SIM) continue;
    const ms = membersOf(r), lead = r.winner?.bizno || leadMember(r.contract?.members)?.bizno || ms[0];
    if (lead) w.add(lead);
    for (const b of ms) if (b !== lead) m.add(b);
    for (const b of bidders(r)) if (b !== lead) j.add(b);
  }
  const out = {};
  if (m.size) out.m = [...m].slice(-8);
  if (w.size) out.w = [...w].slice(-5);
  const rest = [...j].filter((b) => !m.has(b) && !w.has(b)).slice(-12);
  if (rest.length) out.j = rest;
  return out;
}

export function mateCheck(results) {
  const list = results.map((r) => ({ r, t: msOf(r) })).filter((x) => x.t).sort((a, b) => a.t - b.t);
  const orgs = new Map(), partners = new Map(), last = new Map(), attend = new Map(), tiers = {};
  if (!list.length) return null;
  const add = (map, k) => map.get(k) || map.set(k, new Set()).get(k);
  const start = list[0].t + 300 * DAY;
  let q = 0, n = 0;
  for (const { r, t } of list) {
    const team = membersOf(r);
    if (team.length < 2 || t < start) continue;
    // 계약은 개찰 뒤에 알려지므로 한 달 전 것까지만 안다고 친다
    for (; q < list.length && list[q].t < t - LAG * DAY; q++) {
      const p = list[q].r, ms = membersOf(p);
      (orgs.get(p.org) || orgs.set(p.org, []).get(p.org)).push(p);
      for (const b of new Set([...bidders(p), ...ms])) { last.set(b, list[q].t); add(attend, p.org).add(b); }
      if (ms.length > 1) for (const a of ms) for (const b of ms) if (a !== b) add(partners, a).add(b);
    }
    n++;
    const lead = team.includes(r.winner?.bizno) ? r.winner.bizno : team[0];
    const s = matesOf(r, orgs.get(r.org) || [], t - GAP * DAY), mine = partners.get(lead) || new Set(), here = attend.get(r.org) || new Set();
    for (const b of new Set([...mine, ...here, ...(s.m || []), ...(s.w || []), ...(s.j || [])])) {
      if (b === lead || t - last.get(b) > IDLE * DAY) continue;
      const k = mateTier({ partner: mine.has(b), member: s.m?.includes(b), lead: s.w?.includes(b), joined: s.j?.includes(b), org: here.has(b) });
      const z = (tiers[k] ??= { n: 0, hit: 0 });
      z.n++; if (team.includes(b)) z.hit++;
    }
  }
  // 드문 근거는 비율을 말하지 않는다
  return { n, tiers: Object.fromEntries(Object.entries(tiers).filter(([, z]) => z.n >= 40).map(([k, z]) => [k, { n: z.n, real: Math.round((z.hit / z.n) * 100) }])) };
}
