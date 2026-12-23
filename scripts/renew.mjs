// 다시 계약할 때가 된 수의계약. 입찰 공고가 안 나는 일이라, 지난 계약의 1년 뒤를 다음 때로 본다.
// 그 근거와 '업체가 바뀐 비율'은 지난 계약으로 재서 같이 내보낸다(2026-12-23: 1년 뒤 ±30일 안에 84%).
import { titleSim, coreSim, shortRegion } from './strategy.mjs';
import { orgKey } from './contract-match.mjs';

const DAY = 86400e3;
const alike = (a, b) => Math.max(titleSim(a, b), coreSim(a, b)) >= 0.65;
const ms = (d) => Date.parse(d);
const isSole = (c) => /수의/.test(c.m || '');
// '관리시스템'처럼 물건 이름에 든 말은 빼고 본다. 새로 만들거나 사는 일은 해마다 되풀이되지 않는다.
export function isYearly(t) {
  if (/감리/.test(t)) return false;
  if (/유지\s*(?:보수|관리)/.test(t)) return true;
  if (/구축|재구축|구입|구매|이관|개발|도입|제작|개선|고도화|이전|교체|설치/.test(t)) return false;
  return /운영|관리|보수|위탁|점검/.test(t.replace(/(?:운영|관리|점검)\s*(?:시스템|플랫폼|포털|프로그램)/g, ''));
}
// 부가세를 넣은 계약 금액 기준: 추정가격 2천만·1억 언저리에서 업체가 바뀐 비율이 뚜렷이 갈린다.
export const bandOf = (a) => (!a ? '' : a <= 2.2e7 ? 'low' : a <= 1.1e8 ? 'mid' : 'high');
// 무인경비·주차·CCTV 같은 현장 장비는 정보시스템 일과 하는 회사가 달라 따로 가른다.
export function groupOf(t) {
  if (/경비|주차|주정차|CCTV|영상감시|방범|방재|방송|검침|단속|펌프|수문|하수|상수|정수|배수|제어|승강기|소방|냉난방|출입|전광판|신호|가로등|보안등|음향|영상(?:장비|시스템)|키오스크|발급기|콜센터/i.test(t)) return 'site';
  if (/홈페이지|누리집|포털|웹사이트|웹/.test(t)) return 'web';
  if (/공간정보|GIS|지도|지리|데이터/i.test(t)) return 'data';
  if (/전산장비|서버|네트워크|통신|하드웨어|스토리지|백업|전산실|통합\s*유지/.test(t)) return 'infra';
  return 'sys';
}

const indexOf = (contracts) => {
  const by = new Map();
  for (const c of contracts) for (const o of new Set(c.o.map(orgKey))) (by.get(o) || by.set(o, []).get(o)).push(c);
  return by;
};

export function renewCheck(contracts, nowMs, every = 4) {
  const by = indexOf(contracts), out = {}, gaps = [];
  contracts.filter((c) => isSole(c) && isYearly(c.n) && c.a && ms(c.d) < nowMs - 480 * DAY).filter((_, i) => i % every === 0).forEach((c) => {
    const q = out[bandOf(c.a)] ||= { n: 0, again: 0, swap: 0, open: 0 };
    q.n++;
    const next = (by.get(orgKey(c.o[0])) || []).map((x) => [(ms(x.d) - ms(c.d)) / DAY, x]).filter(([g, x]) => g >= 270 && g <= 480 && alike(c.n, x.n));
    if (!next.length) return;
    q.again++;
    if (!next.some(([, x]) => x.b === c.b)) q.swap++;
    if (next.every(([, x]) => !isSole(x))) q.open++;
    gaps.push(Math.min(...next.map(([g]) => Math.abs(g - 365))));
  });
  if (Object.values(out).length < 3 || Object.values(out).some((q) => q.again < 100)) return null;
  const pct = (a, b) => Math.round((a / b) * 100);
  return { bands: Object.fromEntries(Object.entries(out).map(([k, q]) => [k, { n: q.n, again: pct(q.again, q.n), swap: pct(q.swap, q.again), open: pct(q.open, q.again) }])), near: pct(gaps.filter((g) => g <= 30).length, gaps.length), n: gaps.length };
}

// rows: [계약명, 기관 번호, 지난 계약일, 금액, 업체 번호, 이어 맡은 햇수, 묶음, 원문 번호, 진행 중 공고 번호]
export function buildRenew(contracts, bids, nowMs = Date.now(), pages = {}) {
  const by = indexOf(contracts), orgs = [], cos = [], oi = new Map(), ci = new Map(), rows = [];
  const posted = new Map(bids.filter((b) => b.before && ms(String(b.deadline || '').slice(0, 10)) > nowMs - DAY).map((b) => [b.before.no, b.id]));
  const id = (map, list, k, v) => { if (!map.has(k)) { map.set(k, list.length); list.push(v); } return map.get(k); };
  const seen = new Set();
  for (const c of [...contracts].sort((a, b) => b.d.localeCompare(a.d))) {
    if (!isSole(c) || !isYearly(c.n)) continue;
    const left = (ms(c.d) + 365 * DAY - nowMs) / DAY;
    if (left > 95 || left < -30) continue;
    const same = (by.get(orgKey(c.o[0])) || []).filter((x) => x !== c && alike(c.n, x.n));
    if (same.some((x) => ms(x.d) - ms(c.d) > 200 * DAY)) continue; // 이미 다시 맺었다
    const key = orgKey(c.o[0]) + '|' + c.n.replace(/\s/g, '') + '|' + c.b;
    if (seen.has(key)) continue;
    seen.add(key);
    const first = Math.min(ms(c.d), ...same.filter((x) => x.b === c.b && x.d < c.d).map((x) => ms(x.d)));
    const years = Math.round((ms(c.d) - first) / DAY / 365) + 1;
    rows.push([c.n, id(oi, orgs, c.o[0], [c.o[0], shortRegion(c.o[0]) || '', ...(pages.orgs?.has(c.o[0]) ? [1] : [])]), c.d, c.a || 0, id(ci, cos, c.b, [c.b, c.w, ...(pages.cos?.has(c.b) ? [1] : [])]), years, groupOf(c.n), String(c.k || '').replace(/\/00\/070003$/, ''), ...(posted.has(c.no) ? [posted.get(c.no)] : [])]);
  }
  rows.sort((a, b) => a[2].localeCompare(b[2]) || b[3] - a[3]);
  return { orgs, cos, rows };
}
