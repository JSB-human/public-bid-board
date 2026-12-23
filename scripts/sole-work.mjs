// 업체별 수의계약 실적. 개찰 결과에는 안 나오는 일감이라, 계약 기록(contracts.mjs)에서 따로 엮는다.
// 같은 기관과 이름이 비슷한 계약을 '한 가지 일'로 묶어 몇 해째 맡는지, 언제 다시 계약할 때인지를 보여 준다.
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { titleSim, coreSim } from './strategy.mjs';
import { orgKey } from './contract-match.mjs';

const DAY = 86400e3, SAME = 0.65; // 직전 수행사를 찾을 때와 같은 기준
const alike = (a, b) => Math.max(titleSim(a, b), coreSim(a, b)) >= SAME;
const isSole = (c) => /수의/.test(c.m || '');
const ms = (d) => Date.parse(d);

// 수의계약이 이듬해(270~480일 뒤) 다시 나온 비율과, 그때 같은 업체가 맡은 비율. 결과를 알 수 있을 만큼 지난 계약만 센다.
export function soleCheck(contracts, nowMs, every = 5) {
  const by = new Map();
  for (const c of contracts) for (const o of new Set(c.o.map(orgKey))) (by.get(o) || by.set(o, []).get(o)).push(c);
  let n = 0, again = 0, same = 0;
  contracts.filter((c) => isSole(c) && ms(c.d) < nowMs - 480 * DAY).filter((_, i) => i % every === 0).forEach((c) => {
    n++;
    const next = (by.get(orgKey(c.o[0])) || []).filter((x) => { const g = (ms(x.d) - ms(c.d)) / DAY; return g >= 270 && g <= 480 && alike(c.n, x.n); });
    if (next.length) { again++; if (next.some((x) => x.b === c.b)) same++; }
  });
  return n >= 300 && again >= 100 ? { n, again: Math.round((again / n) * 100), same: Math.round((same / again) * 100) } : null;
}

export function buildSoleWork(contracts, results, wanted, nowMs = Date.now()) {
  // 우리가 이미 입찰 실적으로 센 공고의 계약은 뺀다(두 번 세지 않게).
  const counted = new Set(results.filter((r) => r.winner?.bizno).map((r) => r.id + '|' + r.winner.bizno));
  const by = new Map();
  for (const c of contracts) if (isSole(c) && wanted.has(c.b) && !(c.t && counted.has(c.t + '|' + c.b))) (by.get(c.b) || by.set(c.b, []).get(c.b)).push(c);
  const known = new Set(results.map((r) => r.org)); // 기관 화면이 있는 곳에만 링크를 건다
  const items = {};
  for (const [b, list] of by) {
    list.sort((x, y) => y.d.localeCompare(x.d));
    const works = [], orgs = new Map();
    for (const c of list) {
      const o = c.o[0], k = orgKey(o);
      const org = orgs.get(k) || orgs.set(k, { o, n: 0 }).get(k);
      org.n++;
      const w = works.length < 400 && works.find((x) => x.k === k && alike(x.n, c.n));
      if (w) { w.years.add(c.d.slice(0, 4)); w.c++; w.first = c.d; } else works.push({ k, n: c.n, o, d: c.d, a: c.a, u: c.k, first: c.d, c: 1, years: new Set([c.d.slice(0, 4)]) });
    }
    const amounts = list.map((c) => c.a).filter(Boolean).sort((x, y) => x - y);
    const since = (a, z) => list.filter((c) => ms(c.d) > nowMs - a * DAY && ms(c.d) <= nowMs - z * DAY).length;
    const row = (w) => {
      const next = ms(w.d) + 365 * DAY, left = (next - nowMs) / DAY, year = (ms(w.d) - ms(w.first)) / DAY >= 270;
      return { n: w.n, o: w.o, d: w.d, ...(w.a ? { a: w.a } : {}), ...(w.u ? { u: w.u } : {}), ...(year ? { y: Math.round((ms(w.d) - ms(w.first)) / DAY / 365) + 1 } : {}),
        // 해마다 하는 일인데 지난 계약에서 아홉 달 넘게 지났으면 다시 계약할 때다
        ...(left <= 95 && left >= -60 && (year || /유지|운영|관리|보수/.test(w.n)) ? { due: new Date(next).toISOString().slice(0, 7) } : {}) };
    };
    const keep = works.filter((w) => (ms(w.d) - ms(w.first)) / DAY >= 270 && ms(w.d) > nowMs - 430 * DAY);
    const others = works.filter((w) => !keep.includes(w));
    items[b] = { n: list.length, w: works.length, med: amounts.length ? amounts[amounts.length >> 1] : null, y1: since(365, 0), y0: since(730, 365), orgN: orgs.size,
      orgs: [...orgs.values()].filter((x) => x.n > 1).sort((x, y) => y.n - x.n).slice(0, 5).map((x) => ({ ...x, ...(known.has(x.o) ? { p: 1 } : {}) })), keepN: keep.length, keep: keep.map(row).sort((x, y) => !!y.due - !!x.due).slice(0, 6), recent: others.slice(0, 5).map(row),
      dueN: works.map(row).filter((x) => x.due).length };
  }
  return items;
}

// 업체 화면에서 한 곳만 보면 되므로 사업자번호 끝 두 자리로 나눠 담는다(전부 받으면 폰에서 무겁다).
export async function writeSoleWork(dir, items, check) {
  await mkdir(dir, { recursive: true });
  const shards = Array.from({ length: 100 }, () => ({}));
  for (const [b, x] of Object.entries(items).sort(([a], [z]) => a.localeCompare(z))) shards[Number(b.slice(-2))][b] = x;
  await Promise.all(shards.map((x, i) => writeFile(path.join(dir, String(i).padStart(2, '0') + '.json'), JSON.stringify({ ...(check ? { check } : {}), items: x }) + '\n')));
}
