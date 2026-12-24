// 나라장터 계약 기록에서 직전 수행사를 찾는다. 공고 없이 맺은 수의계약, 개찰 결과를 모으지 못한 사업의 빈칸을 메운다.
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { titleSim, coreSim, pickPrevious, sameWork } from './strategy.mjs';
import { ROOT, config, num } from './lib.mjs';

const DAY = 86400e3;
// 지난 1년 공고로 시험해 정한 기준(2026-12-23). 그 업체가 다시 딴 비율: 0.65 이상 54%, 0.55~0.65 는 23%.
// 감리·영향평가·계획수립처럼 성격이 다른 계약은 12건 중 0건, 이번 사업의 30%도 안 되는 금액은 15~27%만 맞아 뺀다.
export const MIN_SIM = 0.65;
const MIN_RATIO = 0.3;
const stage = (t) => (/감리/.test(t) ? '감리' : /영향평가/.test(t) ? '평가' : /ISP|ISMP|전략계획|컨설팅/i.test(t) ? '계획' : '');
export const orgKey = (s) => String(s || '').replace(/재단법인|사단법인|주식회사|사회복지법인|학교법인|\((재|사|주|유)\)|㈜|\s/g, '');

// 조달청 목록 표기: "[1^주계약업체^공동^이름^대표^나라^지분^이름^^사업자번호],[2^…]"
const rows = (s) => [...String(s || '').matchAll(/\[([^\]]*)\]/g)].map((m) => m[1].split('^'));
export function leadOf(corpList) {
  const list = rows(corpList).map((x) => ({ role: x[1], name: String(x[3] || '').trim(), share: Number(x[6]) || 0, bizno: String(x[9] || '').replace(/\D/g, '') })).filter((x) => x.bizno.length === 10);
  const a = list.find((x) => x.role === '주계약업체') || list.sort((p, q) => q.share - p.share)[0];
  return a ? { bizno: a.bizno, name: a.name } : null;
}
export const demandOrgs = (dminsttList) => rows(dminsttList).map((x) => String(x[2] || '').trim()).filter(Boolean);

// 보관 모양: { no 통합계약번호, d 계약일, n 계약명, o [수요기관], b 사업자번호, w 업체명, m 계약방법, a 금액, t 공고번호, k 원문 주소의 번호 }
const kw = new RegExp(config.keywords.map((k) => k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|'), 'i');
// 계약 이름에 '&#8231;' 같은 표기가 그대로 들어 있는 것이 있다
const plain = (s) => String(s || '').replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d))).replace(/&middot;/g, '·').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
export function normContract(it) {
  const lead = leadOf(it.corpList), o = demandOrgs(it.dminsttList), d = String(it.cntrctCnclsDate || '').slice(0, 10), n = plain(it.cntrctNm);
  const no = it.untyCntrctNo || it.dcsnCntrctNo, a = num(it.totCntrctAmt) || num(it.thtmCntrctAmt), org = String(it.cntrctInsttNm || '').trim();
  if (!lead || !/^\d{4}-\d\d-\d\d$/.test(d) || !no || !kw.test(n) || (a && a < 5e6) || !(o.length || org)) return null;
  const u = /ctrtNo=([\w-]+)&ctrtChgOrd=(\d+)&prcmBsneSeCd=[^\d&]*(\d+)/.exec(it.cntrctDtlInfoUrl || '');
  return { no, d, n, o: o.length ? o : [org], b: lead.bizno, w: lead.name, m: it.cntrctCnclsMthdNm || '', a, ...(it.ntceNo ? { t: it.ntceNo } : {}), ...(u ? { k: u.slice(1).join('/') } : {}) };
}
// 같은 계약이 바뀔 때마다 다시 올라오므로 처음 맺은 날의 것만 남긴다.
export async function loadContracts(dir = path.join(ROOT, 'cache', 'contracts')) {
  const by = new Map();
  for (const f of (await readdir(dir).catch(() => [])).filter((x) => /^\d{4}-\d\d\.json$/.test(x)).sort()) {
    for (const c of JSON.parse(await readFile(path.join(dir, f), 'utf8'))) if (!(by.get(c.no)?.d <= c.d)) by.set(c.no, { ...c, n: plain(c.n) });
  }
  return [...by.values()];
}
export function contractIndex(items) {
  const by = new Map();
  for (const c of items) for (const o of c.o) { const k = orgKey(o); (by.get(k) || by.set(k, []).get(k)).push(c); }
  return by;
}
// 입찰 시점보다 앞서 맺은 같은 기관의 계약 가운데 같은 사업으로 볼 만한 것. 방금 맺은 계약은 이번 입찰의 결과일 수 있어 뺀다.
export function contractBefore(bid, index, at, min = MIN_SIM) {
  const cands = [];
  for (const c of index.get(orgKey(bid.org)) || []) {
    if (!c.d || !c.b || (c.t && c.t === bid.id) || !(Date.parse(c.d) <= at - 20 * DAY)) continue;
    if (stage(bid.title) !== stage(c.n) || (c.a && bid.amount && c.a / bid.amount < MIN_RATIO)) continue;
    const sim = Math.max(titleSim(bid.title, c.n), coreSim(bid.title, c.n));
    if (sim >= min) cands.push({ sim, date: c.d, c });
  }
  const p = pickPrevious(cands, at);
  return p ? { ...p.c, sim: Math.round(p.sim * 100) / 100 } : null;
}
// 유찰로 끝난 회차를 그 뒤 누가 맡았나: 백 일 안에 같은 기관이 거의 같은 이름으로 맺은 계약. 낙찰사를 아는 4,961건으로 시험하니 99.6%가 맞았다(2026-12-24).
// 몇 달 전 계약을 바꾼 기록(변경 차수 01~)은 날짜가 바꾼 날이라, 이름에 적힌 해가 다른 계약은 지난해 것이라 뺀다.
const changed = (c) => Number(String(c.k || '').split('/')[1] || 0) > 0;
const yearIn = (t) => { const m = String(t).match(/(?:20(\d\d)|(?<!\d)(2\d))\s*(?:[-~∼～]|년)/); return m ? m[1] || m[2] : ''; };
export function contractAfter(org, title, from, index) {
  let best = null;
  const lo = new Date(from).toISOString().slice(0, 10), hi = new Date(from + 100 * DAY).toISOString().slice(0, 10);
  for (const c of index.get(orgKey(org)) || []) {
    if (!(c.d > lo && c.d < hi) || !c.b || changed(c) || !sameWork(title, c.n)) continue;
    const y = yearIn(title), z = yearIn(c.n);
    if (y && z && y !== z) continue;
    const sim = Math.max(titleSim(title, c.n), coreSim(title, c.n));
    if (sim >= 0.85 && (!best || sim > best.sim)) best = { sim, c };
  }
  return best?.c || null;
}
// 진행 중 공고와 지난 개찰에 똑같이 붙여야 확률 식이 같은 조건으로 배우고 쓴다. 지난 개찰에는 그 개찰보다 앞선 계약만 쓴다.
export function attachBefore(list, index, atOf) {
  let n = 0;
  for (const x of list) { const c = contractBefore(x, index, atOf(x)); if (c) { x.before = c; n++; } }
  return n;
}
