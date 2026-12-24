// 유찰된 공고가 그 뒤 어떻게 됐나: 재공고에서 낙찰됐는지, 수의계약으로 넘어갔는지, 다시 나와 있는지.
// 화면에는 결과 번호나 계약만 넘기고, 이름과 금액은 화면이 이미 가진 결과에서 찾는다.
import { annualGroups, leadOf, contestType } from './strategy.mjs';

const FAILED = new Set(['유찰', '재입찰']);
export const isFailed = (r) => FAILED.has(r.status) && !leadOf(r);

// after(org, title, ms): 그 뒤 맺은 계약(contract-match.mjs 의 contractAfter)
// 돌려주는 값: { 유찰된 공고 번호: { r: 이어진 결과 번호 } | { n 업체, b 사업자번호, d 계약일, a 금액, s: 1 수의계약, k: 계약 주소 번호 } }
export function buildAftermath(results, after) {
  const items = {}, count = { failed: 0, re: 0, sole: 0, bid: 0, again: 0, none: 0 };
  for (const g of annualGroups(results)) for (const { rows } of g.cycles) {
    rows.forEach((x, i) => {
      if (!isFailed(x.r)) return;
      count.failed++;
      const later = rows.slice(i + 1).filter((y) => y.r.id !== x.r.id), won = later.find((y) => leadOf(y.r));
      if (won) { items[x.r.id] = { r: won.r.id }; count[contestType(won.r) === 'sole' ? 'sole' : 're']++; return; }
      const last = [x, ...later].filter((y) => isFailed(y.r)).at(-1), c = after(g.org, last.r.title, last.ms);
      if (c) {
        const sole = /수의/.test(c.m);
        items[x.r.id] = { n: c.w, b: c.b, d: c.d, ...(c.a ? { a: c.a } : {}), ...(sole ? { s: 1 } : {}), ...(c.k ? { k: c.k } : {}) };
        count[sole ? 'sole' : 'bid']++;
      } else if (later.length) { items[x.r.id] = { r: later.at(-1).r.id }; count.again++; } else count.none++;
    });
  }
  return { items, count };
}

// 업체마다 유찰된 공고를 이어받은 사업 수: { 사업자번호: [수의계약, 다시 입찰, 맡은 사업 전체] }. 같은 사업의 유찰이 여러 번이어도 한 건으로 센다.
export function takenAfterFail(results, items, min = 3) {
  const by = new Map(results.map((r) => [r.id, r])), out = new Map();
  const of = (b) => out.get(b) || out.set(b, { sole: new Set(), re: new Set(), extra: new Set(), wins: 0 }).get(b);
  for (const r of results) { const w = leadOf(r)?.bizno; if (w) of(w).wins++; }
  for (const a of Object.values(items)) {
    const to = a.r && by.get(a.r), w = a.r ? to && leadOf(to)?.bizno : a.b;
    if (!w) continue;
    const e = of(w), key = a.r || a.k || `${a.n}|${a.d}`;
    (a.r ? contestType(to) === 'sole' : a.s) ? e.sole.add(key) : e.re.add(key);
    if (!a.r) e.extra.add(key); // 개찰 결과에는 낙찰로 남지 않은 계약
  }
  return Object.fromEntries([...out].filter(([, e]) => e.sole.size + e.re.size >= min).map(([b, e]) => [b, [e.sole.size, e.re.size, e.wins + e.extra.size]]));
}
