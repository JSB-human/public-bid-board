// 회사별 '일하는 모습'(자주 하는 일·기관·금액)을 만들고, 그 모습으로 다음 참여를 맞히는 식을 배운다.
import { kindOf, contestType } from './strategy.mjs';
import { titleWords, flatTitle, matchVector, targetRank, MATCH_FEATURES } from '../site/match.js';

const DAY = 86400e3;
export const dayOf = (r) => String(r.openedAt || r.deadline || '').slice(0, 10);

// 낱말이 드물수록 무겁게(전체 제목 중 몇 건에 나오나)
export function wordIdf(titles) {
  const df = new Map();
  for (const t of titles) for (const w of titleWords(t)) df.set(w, (df.get(w) || 0) + 1);
  return (w) => Math.log(titles.length / (1 + (df.get(w) || 0)));
}

export function companyShape(bizno, history, region, idf) {
  const n = history.length, tf = new Map(), orgs = {}, kinds = {}, amounts = [];
  for (const h of history) {
    for (const w of titleWords(h.title)) tf.set(w, (tf.get(w) || 0) + 1);
    const o = (orgs[h.org] ??= [0, 0]);
    o[0]++; if (h.won) o[1]++;
    const k = kindOf(h);
    kinds[k] = (kinds[k] || 0) + 1 / n;
    if (h.amount > 0) amounts.push(h.amount);
  }
  // 두 번 이상 한 일을 앞세운다. 무게는 (그 낱말이 나온 비율) × (드문 정도)
  const words = Object.fromEntries([...tf].map(([w, c]) => [w, (c / n) * idf(w), c]).sort((a, b) => (b[2] > 1) - (a[2] > 1) || b[1] - a[1]).slice(0, 14).map(([w, v]) => [w, Math.round(v * 1000) / 1000]));
  amounts.sort((a, b) => a - b);
  return { bizno, words, orgs, kinds, amount: amounts.length ? amounts[amounts.length >> 1] : null, region: String(region || '').slice(0, 2) };
}

// 어느 날(date) 기준으로 그 전 이력만 보고 회사 모습을 만들고, 그 뒤 90일에 나온 입찰을 후보로 둔다.
const SPAN = 90, MIN_BIDS = 5, TOP = 20;
const add = (d, n) => new Date(Date.parse(d) + n * DAY).toISOString().slice(0, 10);
const historyOf = (results) => {
  const hist = new Map();
  for (const r of results) {
    const e = { title: r.title, org: r.org, amount: r.amount, keywords: r.keywords, day: dayOf(r), sole: contestType(r) === 'sole' };
    for (const b of new Set((r.bidders || []).map((x) => x.bizno).filter(Boolean))) (hist.get(b) || hist.set(b, []).get(b)).push({ ...e, won: r.winner?.bizno === b });
  }
  return hist;
};
export function snapshot(list, date, regions, chance, span = SPAN) {
  const { marketFeatures, addSize, usual } = chance;
  const before = list.filter((r) => dayOf(r) < date), org = new Map();
  for (const r of before) (org.get(r.org) || org.set(r.org, []).get(r.org)).push(r);
  const idf = wordIdf(before.map((r) => r.title));
  const xs = list.filter((r) => dayOf(r) >= date && dayOf(r) < add(date, span)).map((r) => {
    const m = marketFeatures(r, org.get(r.org) || []);
    return { m, r, flat: flatTitle(r.title), org: r.org, kind: kindOf(r), amount: r.amount, incumbent: m.incumbent, joined: m.joined, ids: new Set(r.bidders.map((b) => b.bizno)) };
  }).filter((x) => x.m.type !== 'sole');
  const cos = [];
  for (const [b, h] of historyOf(before)) {
    if (h.length < MIN_BIDS || h.at(-1).day < add(date, -365)) continue;
    const won = h.filter((z) => z.won), size = {};
    for (const z of h) addSize(size, z.amount);
    cos.push({ c: companyShape(b, h, regions.get(b), idf), me: { bizno: b, wins: won.length, bids: h.length, ...usual(size) }, orgs: new Set(won.map((z) => z.org)), kinds: new Set(won.map(kindOf)) });
  }
  return { date, before, xs, cos };
}

// chance: chance.mjs 의 함수들(서로 불러 쓰는 고리를 피하려고 받아서 쓴다)
export function buildMatchModel(results, regions, chance, today = new Date().toISOString().slice(0, 10)) {
  const list = results.filter((r) => dayOf(r) && r.bidders?.length).sort((a, b) => dayOf(a).localeCompare(dayOf(b)));
  if (!list.length) return null;
  const first = add(dayOf(list[0]), 365);
  const dates = [5, 4, 3, 2, 1].map((k) => add(today, -SPAN * k)).filter((d) => d >= first);
  if (dates.length < 3) return null;
  const snaps = dates.map((d) => snapshot(list, d, regions, chance));
  // 참여하지 않은 짝은 너무 많아 50건 중 1건만 쓴다(늘 같은 것을 뽑게 씨앗을 고정)
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const rows = snaps.map((s) => {
    const out = [];
    for (const k of s.cos) for (const x of s.xs) {
      const y = +x.ids.has(k.c.bizno);
      if (y || rnd() < 0.02) out.push({ x: matchVector(k.c, x), y });
    }
    return out;
  });
  // 시험: 그때 이 방법으로 20건을 골랐다면 실제로 딴 사업이 몇 % 들어 있었나. 이미 맡고 있던 사업은 빼고 센다.
  // 한 구간만 보면 들쭉날쭉해(46~60%) 최근 세 구간을 합친다. 구간마다 그 전 자료로만 배운다.
  let won = 0, hit = 0, old = 0, pool = 0;
  const from = Math.max(2, snaps.length - 3), tested = snaps.slice(from);
  tested.forEach((test, i) => {
    const w = chance.fitLogistic(rows.slice(0, from + i).flat(), 4);
    const cw = chance.fitLogistic(chance.chanceRows(test.before, first));
    pool += test.xs.length;
    for (const k of test.cos) {
      if (!test.xs.some((x) => x.incumbent !== k.c.bizno && x.r.winner?.bizno === k.c.bizno)) continue;
      const sc = [];
      for (const x of test.xs) {
        if (x.incumbent === k.c.bizno) continue;
        const q = chance.predict(cw, chance.vector(x.m, { ...k.me, wonOrg: k.orgs.has(x.org), wonKind: k.kinds.has(x.kind) }));
        sc.push({ s: targetRank(w, matchVector(k.c, x), q), q, v: x.r.winner?.bizno === k.c.bizno });
      }
      won += sc.filter((z) => z.v).length;
      hit += sc.sort((a, b) => b.s - a.s).slice(0, TOP).filter((z) => z.v).length;
      old += sc.sort((a, b) => b.q - a.q).slice(0, TOP).filter((z) => z.v).length;
    }
  });
  const pct = (v) => (won ? Math.round((v / won) * 100) : null);
  return { w: chance.fitLogistic(rows.flat(), 4).map((v) => Math.round(v * 1e4) / 1e4), features: MATCH_FEATURES, check: { from: tested[0].date, months: tested.length * 3, won, pool: Math.round(pool / tested.length), top: TOP, hit: pct(hit), chanceOnly: pct(old) } };
}

export function buildShapes(results, regions, today = new Date().toISOString().slice(0, 10)) {
  const list = results.filter((r) => dayOf(r) && r.bidders?.length).sort((a, b) => dayOf(a).localeCompare(dayOf(b)));
  const idf = wordIdf(list.map((r) => r.title)), items = {};
  for (const [b, h] of historyOf(list)) {
    if (h.length < MIN_BIDS || h.at(-1).day < add(today, -365)) continue;
    const s = companyShape(b, h, regions.get(b), idf);
    s.orgs = Object.fromEntries(Object.entries(s.orgs).sort((x, y) => y[1][0] - x[1][0]).slice(0, 40));
    s.kinds = Object.fromEntries(Object.entries(s.kinds).map(([k, v]) => [k, Math.round(v * 100) / 100]));
    delete s.bizno;
    // 반년에 몇 번쯤 참여하나(지난 1년의 절반). 수주 전망의 처음 건수로 쓴다: 10건으로 고정하면 평균 7.9건, 이렇게 하면 2.2건 빗나갔다(2026-12-23)
    s.pace = Math.round(h.filter((z) => z.day >= add(today, -365) && !z.sole).length / 2);
    items[b] = s;
  }
  return items;
}
