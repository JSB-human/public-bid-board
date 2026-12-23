// 유찰되면 어떻게 되나: 처음 유찰된 사업을 넉 달 동안 따라가 한 곳과 수의시담으로 끝났는지, 다시 겨뤄 낙찰됐는지 기관별로 센다.
// 기관마다 뚜렷이 다르고, 과거 비율이 다음 유찰의 결말을 잘 맞혔다(2026-12-23 시험). 값만 써내는 입찰은 수의로 가는 일이 드물어 뺀다.
import { titleSim, contestType } from './strategy.mjs';

const DAY = 86400e3, FOLLOW = 120, FIRST = 90, WEIGHT = 4, MIN = 4;
const msOf = (r) => Date.parse(String(r.openedAt || '').replace(' ', 'T') + '+09:00');

export function failCases(results, nowMs = Date.now()) {
  const by = new Map(), out = [];
  for (const r of results) { const ms = msOf(r); if (Number.isFinite(ms)) (by.get(r.org) || by.set(r.org, []).get(r.org)).push({ r, ms }); }
  for (const [org, list] of by) {
    list.sort((a, b) => a.ms - b.ms);
    list.forEach((f, i) => {
      if (f.r.status !== '유찰' || !['nego', 'ref'].includes(contestType(f.r)) || nowMs - f.ms < FOLLOW * DAY) return; // 아직 끝을 모르는 것은 뺀다
      const same = (x) => titleSim(x.r.title, f.r.title) >= 0.8;
      if (list.slice(0, i).some((x) => f.ms - x.ms < FIRST * DAY && x.r.status === '유찰' && same(x))) return; // 같은 사업의 두 번째 유찰
      const end = list.slice(i + 1).find((x) => x.ms > f.ms && x.ms - f.ms < FOLLOW * DAY && x.r.winner?.bizno && same(x));
      const prev = list.slice(0, i).filter((x) => x.r.winner?.bizno && f.ms - x.ms > 200 * DAY && titleSim(x.r.title, f.r.title) >= 0.65).at(-1);
      out.push({ org, ms: f.ms, end: end ? (contestType(end.r) === 'sole' ? 'sole' : 'comp') : '', days: end ? Math.round((end.ms - f.ms) / DAY) : null, same: end && prev ? end.r.winner.bizno === prev.r.winner.bizno : null });
    });
  }
  return out.sort((a, b) => a.ms - b.ms);
}

const shrink = (sole, n, base) => (sole + base * WEIGHT) / (n + WEIGHT);
const tier = (p) => (p < 0.3 ? 'low' : p < 0.6 ? 'mid' : 'high');
// 그때까지 끝이 드러난 유찰만으로 어림하고 실제와 견준다
export function checkAfter(cases) {
  const bins = { low: [0, 0, 0], mid: [0, 0, 0], high: [0, 0, 0] }, org = new Map();
  let k = 0, n = 0, sole = 0;
  for (const c of cases) {
    for (; k < cases.length && cases[k].ms + FOLLOW * DAY <= c.ms; k++) {
      const z = cases[k], g = org.get(z.org) || org.set(z.org, [0, 0]).get(z.org), y = +(z.end === 'sole');
      g[0]++; g[1] += y; n++; sole += y;
    }
    const g = org.get(c.org);
    if (n < 300 || !g || g[0] < MIN) continue;
    const p = shrink(g[1], g[0], sole / n), b = bins[tier(p)];
    b[0]++; b[1] += p; b[2] += +(c.end === 'sole');
  }
  const out = Object.fromEntries(Object.entries(bins).map(([key, [m, p, y]]) => [key, { n: m, said: m ? Math.round((p / m) * 100) : null, real: m ? Math.round((y / m) * 100) : null }]));
  return { ...out, ok: Object.values(out).every((b) => b.n >= 50 && Math.abs(b.said - b.real) <= 12) && out.low.real < out.mid.real && out.mid.real < out.high.real };
}

export function buildAfterFail(results, nowMs = Date.now()) {
  const cases = failCases(results, nowMs), check = checkAfter(cases);
  if (!check.ok) return { check };
  const sole = cases.filter((c) => c.end === 'sole'), days = sole.map((c) => c.days).sort((a, b) => a - b), known = sole.filter((c) => c.same != null);
  const orgs = {};
  for (const c of cases) { const g = (orgs[c.org] ??= [0, 0, 0]); g[0]++; if (c.end === 'sole') g[1]++; if (c.end === 'comp') g[2]++; }
  for (const [o, g] of Object.entries(orgs)) if (g[0] < MIN) delete orgs[o]; else g.push(Math.round(shrink(g[1], g[0], sole.length / cases.length) * 100));
  return { check, n: cases.length, days: days[days.length >> 1], known: known.length, same: Math.round((known.filter((c) => c.same).length / known.length) * 100), orgs };
}
