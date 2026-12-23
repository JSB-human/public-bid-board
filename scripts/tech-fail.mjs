// 협상 계약의 기술평가 탈락: 개찰 기록에 '협상평가부적격자'로 남은 업체. 기술 점수가 기준(보통 배점의 85%)에 못 미쳐 협상 대상에서 빠진 곳이다.
//
// 2026-12-24 시험(여러 곳이 겨룬 협상 입찰의 제안 1만 2천여 건):
// - 자주 떨어지던 업체와 자주 떨어뜨리던 기관은 다음에도 그랬다. 그때까지의 기록만으로 낸 확률이 실제와 맞았다.
// - 요즘 늘고 있어(2025년 12% → 2026년 19%) 최근 반년 비율을 바탕으로 삼고, 업체·기관 기록은 그 무렵 평균과 견준다.
// - 수주 가능성 식에 넣으면 네 기간 모두 나아지지만 오차가 0.2%만 줄어 넣지 않았다.
import { contestType } from './strategy.mjs';
import { fitLogistic, evaluate } from './chance.mjs';
import { incumbents } from './price-habit.mjs';
import { logit, techVector, techP } from '../site/tech-fail.js';

const DAY = 86400e3;
const dayOf = (r) => String(r.openedAt || r.deadline || '').slice(0, 10);
export const failed = (b) => /협상평가부적격/.test(b.note || '');
const isRow = (r) => contestType(r) === 'nego' && r.winner?.bizno && r.bidders?.length > 1 && dayOf(r);

// 실제로 떨어진 수 ÷ 그 무렵 평균으로 떨어졌을 수. 기록이 적으면 1배 쪽으로 당긴다.
export const lift = (c, k) => Math.log(((c?.bad || 0) + k) / ((c?.exp || 0) + k));
const KC = 1, KO = 2;

export function techRows(results) {
  const inc = incumbents(results), list = results.filter(isRow).sort((a, b) => dayOf(a).localeCompare(dayOf(b)));
  const cos = new Map(), orgs = new Map(), days = [], rows = [];
  let head = 0, sum = [0, 0];
  const of = (m, k) => m.get(k) || m.set(k, { n: 0, bad: 0, exp: 0 }).get(k);
  const base = (day) => { // 앞선 180일
    const from = new Date(Date.parse(day) - 180 * DAY).toISOString().slice(0, 10);
    while (days[head]?.[0] < from) { sum[0] -= days[head][1]; sum[1] -= days[head][2]; head++; }
    return (sum[0] + 15) / (sum[1] + 100);
  };
  for (let i = 0; i < list.length;) {
    const day = dayOf(list[i]), b = base(day), same = [];
    while (i < list.length && dayOf(list[i]) === day) same.push(list[i++]);
    for (const r of same) for (const x of r.bidders) if (x.bizno) rows.push({ day, y: +failed(x), b, o: logit(b), x: techVector(lift(orgs.get(r.org), KO), cos.has(x.bizno) ? lift(cos.get(x.bizno), KC) : null, inc.get(r.id) === x.bizno) });
    let bad = 0, n = 0;
    for (const r of same) for (const x of r.bidders) {
      const y = +failed(x); bad += y; n++;
      for (const c of [of(orgs, r.org), ...(x.bizno ? [of(cos, x.bizno)] : [])]) { c.n++; c.bad += y; c.exp += b; }
    }
    days.push([day, bad, n]); sum[0] += bad; sum[1] += n;
  }
  return { rows, cos, orgs, base };
}

export function buildTechFail(results, nowMs = Date.now()) {
  const { rows, cos, orgs, base } = techRows(results);
  const cut = new Date(nowMs - 180 * DAY).toISOString().slice(0, 10);
  const train = rows.filter((r) => r.day < cut), test = rows.filter((r) => r.day >= cut);
  if (train.length < 1000 || test.length < 500) return null;
  const w0 = fitLogistic(train), p = test.map((r) => ({ p: techP(w0, r.b, r.x), y: r.y }));
  const bins = [[0, 0.08], [0.08, 0.15], [0.15, 0.25], [0.25, 0.4], [0.4, 1.01]].map(([a, b]) => {
    const q = p.filter((r) => r.p >= a && r.p < b);
    return { n: q.length, said: q.length ? Math.round(q.reduce((t, r) => t + r.p, 0) / q.length * 100) : null, real: q.length ? Math.round(q.reduce((t, r) => t + r.y, 0) / q.length * 100) : null };
  });
  const auc = Math.round(evaluate([1], p.map((r) => ({ x: [logit(r.p)], y: r.y }))).auc * 1000) / 1000;
  const pack = (m, k, min) => Object.fromEntries([...m].filter(([, c]) => c.n >= min).map(([key, c]) => [key, [c.n, c.bad, Math.round(lift(c, k) * 100) / 100, Math.round(c.exp)]]));
  const now = base(new Date(nowMs).toISOString().slice(0, 10));
  return { base: Math.round(now * 1000) / 1000, w: fitLogistic(rows).map((v) => Math.round(v * 1e3) / 1e3), orgs: pack(orgs, KO, 5), cos: pack(cos, KC, 1), check: { n: test.length, auc, bins } };
}
// 말한 확률이 실제와 크게 어긋나면 화면에 싣지 않는다
export const techOk = (t) => !!t && t.check.auc >= 0.65 && t.check.bins.every((b) => b.n < 80 || Math.abs(b.said - b.real) <= 8);
