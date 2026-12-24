// "발주 예측 › 유찰" 화면(#failed): 최근 유찰돼 아직 주인이 없는 사업을 곧 재공고될 것 / 다시 뜬 것 / 수의계약이 될 것으로 나눈다.
import { annualGroups, contestType, isRenotice, kindOf, leadOf, shortRegion } from './strategy.mjs';
import { isFailed } from './aftermath.mjs';
import { turnout } from '../site/fate.js';

const DAY = 86400e3, SOON = 14, KEEP = 45, FOLLOW = 45;
const msOf = (s) => Date.parse(String(s || '').replace(' ', 'T') + '+09:00');
// 처음 유찰된 뒤 N일째 재공고가 없을 때 그 뒤에라도 나온 비율. 게시일이 남아 있는 2026-11-17~12-10 유찰 469건으로 쟀다(2026-12-24).
// 재공고는 빨리 뜬다: 절반이 0.3일, 90%가 3일 안. 결과 자료에는 게시일이 없어 해마다 다시 재지는 못한다.
export const ODDS = [[0, 98], [1, 93], [2, 89], [3, 80], [4, 69], [5, 50], [7, 20]];

const again = (x, k) => k > 0 || isRenotice(x.r) || /재공고/.test(x.r.title);
// 이 회차 전에 그 사업을 맡았던 업체: 앞 회차 낙찰사, 없으면 앞선 계약(contract-match.mjs)
function before(g, i, r) {
  for (let j = i - 1; j >= 0; j--) {
    const w = g.cycles[i].rows[0].ms - g.cycles[j].rows.at(-1).ms < 800 * DAY && g.cycles[j].rows.map((x) => leadOf(x.r)).filter((v) => v?.bizno).at(-1);
    if (w) return { b: w.bizno, n: w.name };
  }
  return r.before?.b ? { b: r.before.b, n: r.before.w } : null;
}

export function buildFailed(results, bids, aftermath, { nowMs = Date.now(), failOf = () => null, cos = new Set() } = {}) {
  const items = aftermath.items, byR = new Map(results.map((r) => [r.id, r])), byB = new Map(bids.map((b) => [b.id, b]));
  const rows = [], stat = { one: { n: 0, sole: 0, re: 0 }, zero: { n: 0, sole: 0, re: 0 } }, keep = { n: 0, same: 0 }, year = nowMs - 365 * DAY;
  for (const g of annualGroups(results)) g.cycles.forEach((c, i) => {
    c.rows.forEach((x, k) => { // 지난 1년: 재공고까지 유찰된 뒤 어디로 갔나, 혼자 들어온 유찰은 누가 맡았나
      if (!isFailed(x.r) || contestType(x.r) === 'sole' || x.ms < year || nowMs - x.ms < FOLLOW * DAY) return;
      const n = turnout(x.r).n, next = c.rows[k + 1], a = items[x.r.id];
      if (again(x, k) && (n === 0 || n === 1)) {
        const s = stat[n ? 'one' : 'zero'];
        s.n++;
        if (next ? contestType(next.r) === 'sole' : a?.s) s.sole++; else if (next || (a && !a.s)) s.re++;
      }
      const won = a && (a.r ? leadOf(byR.get(a.r) || {})?.bizno : a.b), prev = n === 1 && won && before(g, i, x.r);
      if (prev) { keep.n++; keep.same += +(prev.b === won); }
    });
    if (c.rows.some((x) => leadOf(x.r))) return;
    const k = c.rows.findLastIndex((x) => isFailed(x.r)), x = c.rows[k];
    if (!x || nowMs - x.ms > KEEP * DAY) return;
    const a = items[x.r.id], next = a?.o ? byB.get(a.o) : a?.r ? byR.get(a.r) : null;
    if (a && !next) return; // 이미 계약함
    const end = next && msOf(next.deadline), days = (nowMs - x.ms) / DAY, re = again(x, k);
    if (next && !(end > nowMs)) return; // 개찰은 끝났고 결과만 기다리는 중
    const type = contestType(next || x.r), group = next ? (type === 'sole' ? 'sole' : 'open') : re || contestType(x.r) === 'sole' ? 'sole' : 'soon';
    if (group === 'soon' && days >= SOON) return;
    const r = next || x.r, n = turnout(x.r).n, inc = before(g, i, x.r), p = next && failOf(next.id);
    rows.push({
      g: group, id: x.r.id, t: r.title, o: r.org, k: kindOf(r), a: r.amount || null, at: x.r.openedAt || x.r.deadline, n, ...(re ? { re: 1 } : {}),
      ...((v) => (v ? { r: v } : {}))(shortRegion((r.regions || [])[0] || r.org)),
      ...(next ? { bid: next.id, due: next.deadline, ...(byB.get(next.id)?.posted ? { up: byB.get(next.id).posted } : {}) } : {}),
      ...(p != null && group === 'open' ? { p } : {}), ...(inc ? { inc: { ...inc, ...(cos.has(inc.b) ? { p: 1 } : {}) } } : {}),
    });
  });
  const gaps = rows.filter((x) => x.g === 'open' && x.up).map((x) => (msOf(x.due) - msOf(x.up)) / DAY).sort((a, b) => a - b);
  const pct = (s) => (s.n >= 20 ? { n: s.n, sole: Math.round((s.sole / s.n) * 100), re: Math.round((s.re / s.n) * 100) } : null);
  rows.sort((a, b) => b.at.localeCompare(a.at));
  return { odds: ODDS, gap: gaps.length >= 20 ? Math.round(gaps[gaps.length >> 1]) : null, one: pct(stat.one), zero: pct(stat.zero), keep: keep.n >= 100 ? { n: keep.n, pct: Math.round((keep.same / keep.n) * 100) } : null, rows };
}
