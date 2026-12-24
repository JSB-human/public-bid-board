// 수의시담(한 곳을 정해 협의하는 공고)을 직전 수행사가 그대로 맡을 확률.
// 지난 수의시담마다 그날 이전 기록만으로 직전 수행사를 찾고, 실제로 그 업체와 계약했는지 센다. 갈리는 것만 특성으로 쓴다:
// 지난 사업과 이름이 비슷한 정도, 이어서 맡은 횟수, 다른 업체도 맡은 적이 있는지, 사업 규모.
import { titleSim } from './strategy.mjs';
import { marketFeatures, contestType, fitLogistic, predict } from './chance.mjs';

const DAY = 864e5, WARM = 365, TEST = 365, CUTS = [0, 75, 87, 101];
const tierOf = (p) => (p < CUTS[1] ? 0 : p < CUTS[2] ? 1 : 2);
const dayOf = (r) => String(r.openedAt || r.deadline || '').slice(0, 10);

export function keepVector(x, hist, m = marketFeatures(x, hist)) {
  if (!m.incumbent) return null;
  const won = hist.filter((p) => p.id !== x.id && p.winner?.bizno && titleSim(x.title, p.title) >= 0.55);
  const own = won.filter((p) => p.winner.bizno === m.incumbent).length;
  return [1, Math.max(0, m.sim - 0.55), +(own >= 2), +(own >= 3), +(won.length > own), +(x.amount > 0 && x.amount < 1e8)];
}

export function keepRows(results, fromDay) {
  const list = results.filter(dayOf).sort((a, b) => dayOf(a).localeCompare(dayOf(b))), by = new Map(), rows = [];
  for (let i = 0; i < list.length;) {
    const day = dayOf(list[i]);
    let j = i;
    while (j < list.length && dayOf(list[j]) === day) j++;
    const today = list.slice(i, j); // 같은 날 결과는 서로의 이력이 될 수 없다
    for (const r of today) {
      if (day < fromDay || !r.winner?.bizno || contestType(r) !== 'sole') continue;
      const hist = by.get(r.org) || [], m = marketFeatures(r, hist), x = keepVector(r, hist, m);
      if (x) rows.push({ day, x, y: +(m.incumbent === r.winner.bizno) });
    }
    for (const r of today) (by.get(r.org) || by.set(r.org, []).get(r.org)).push(r);
    i = j;
  }
  return rows;
}

const pct = (a, n) => Math.round((a / n) * 100);
export function checkKeep(train, test) {
  const w = fitLogistic(train), ps = test.map((r) => ({ y: r.y, p: predict(w, r.x) * 100 }));
  const bins = [0, 1, 2].map((i) => {
    const g = ps.filter((q) => tierOf(q.p) === i);
    return { n: g.length, said: g.length ? Math.round(g.reduce((a, q) => a + q.p, 0) / g.length) : null, real: g.length ? pct(g.filter((q) => q.y).length, g.length) : null };
  });
  return { n: test.length, base: pct(test.filter((r) => r.y).length, test.length), bins };
}
// 화면에는 식이 낸 값이 아니라, 떼어 둔 최근 1년에서 그 단계가 실제로 그대로 간 비율을 보여 준다. 세 단계가 차례로 갈릴 때만 싣는다.
export const keepOk = ({ bins: [a, b, c] }) => Math.min(a.n, b.n, c.n) >= 50 && b.real - a.real >= 5 && c.real - b.real >= 5;

export function buildSoleKeep(results, nowMs = Date.now()) {
  const days = results.map(dayOf).filter(Boolean).sort();
  if (!days.length) return null;
  const rows = keepRows(results, new Date(Date.parse(days[0]) + WARM * DAY).toISOString().slice(0, 10));
  const cut = new Date(nowMs - TEST * DAY).toISOString().slice(0, 10), train = rows.filter((r) => r.day < cut), test = rows.filter((r) => r.day >= cut);
  if (train.length < 200 || test.length < 100) return null;
  const check = checkKeep(train, test);
  return { w: fitLogistic(rows).map((v) => Math.round(v * 1e4) / 1e4), n: rows.length, check, ok: keepOk(check) };
}

export function keepFor(bid, hist, model) {
  const m = marketFeatures(bid, hist), x = model?.ok && m.type === 'sole' ? keepVector(bid, hist, m) : null;
  if (!x) return null;
  const { real, n } = model.check.bins[tierOf(predict(model.w, x) * 100)];
  return { b: m.incumbent, p: real, n, sim: Math.round(m.sim * 100) / 100, ...(x[2] ? { won: x[3] ? 3 : 2 } : {}), ...(x[4] ? { other: 1 } : {}) };
}
