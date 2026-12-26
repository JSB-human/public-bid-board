// 수주 가능성: 과거 개찰에서 '참여 업체가 낙찰된 비율'을 조건별로 배워(로지스틱 회귀) 진행 중 공고에 적용한다.
// 감으로 정한 가중치를 쓰지 않는다. 최근 6개월을 떼어 두고 맞춰 본 성적(auc, bins)도 함께 내보낸다.
//
// 과거 공고의 조건은 그 공고 '이전' 이력만으로 만든다(나중 결과가 섞이면 성적이 부풀려진다).
// 수의시담은 이미 정해진 한 곳과 협의하는 절차라 확률을 내지 않는다.

import { titleSim, pickPrevious, amountBand, kindOf, contestType, isRenotice } from './strategy.mjs';
import { sizeGap } from '../site/match.js';
import { DOOR, openness } from '../site/door.js';
export { contestType };

const DAY = 86400e3;
const dayOf = (r) => String(r.openedAt || r.deadline || '').slice(0, 10);
const sigmoid = (z) => 1 / (1 + Math.exp(-z));

// 공고 쪽 조건(기관 이력·직전 수행사). hist 는 같은 기관의 앞선 결과.
export function marketFeatures(x, hist) {
  const cands = [], joined = new Set(); // joined: 비슷한 지난 사업에 참여했던 업체
  for (const p of hist) {
    if (p.id === x.id || !(p.winner?.bizno || p.bidders?.length)) continue;
    const sim = titleSim(x.title, p.title);
    if (sim < 0.55) continue;
    for (const b of p.bidders || []) if (b.bizno) joined.add(b.bizno);
    if (p.winner?.bizno) cands.push({ sim, date: dayOf(p), p });
  }
  const pick = pickPrevious(cands, Date.parse(dayOf(x)) || Date.now());
  const prev = pick?.p;
  const ext = prev ? null : x.before; // 개찰 기록에 없을 때만 계약 기록에서 찾은 직전 수행사(contract-match.mjs)
  const last = hist.slice(-60);
  const parts = last.filter((p) => p.participants > 0);
  return {
    type: contestType(x),
    amount: x.amount || null,
    joined,
    incumbent: prev?.winner.bizno || ext?.b || null,
    incumbentName: prev?.winner.name || ext?.w || null,
    prevN: prev?.participants ?? null,
    sim: pick?.sim ?? ext?.sim ?? 0,
    avg: parts.length >= 3 ? parts.reduce((a, p) => a + p.participants, 0) / parts.length : null,
    band: amountBand(x.amount),
    re: isRenotice(x),
  };
}

// 이름 순서가 곧 계수 순서. 앞쪽은 공고 조건, me* 는 업체 조건.
export const FEATURES = ['bias', 'price', 'small', 'ref', 'crowd', 'crowdNa', 'otherInc', 'otherIncCrowd', 'otherIncSim', 'small1', 're', 'meInc', 'meIncSim', 'meRate', 'meOrg', 'meKind', 'meSize'];
export function vector(m, me) {
  const isInc = !!me && !!m.incumbent && m.incumbent === me.bizno;
  const other = m.incumbent && !isInc ? 1 : 0;
  return [
    1, +(m.type === 'price'), +(m.type === 'small'), +(m.type === 'ref'),
    m.avg == null ? 0 : Math.log(Math.min(m.avg, 40)), +(m.avg == null),
    other, other && m.prevN ? Math.log(Math.min(m.prevN, 40)) : 0,
    other ? m.sim - 0.8 : 0,
    +(m.band === 'u1'), +m.re,
    +isInc, isInc ? m.sim - 0.8 : 0,
    // 낙찰률(참여가 적으면 평균 25% 쪽으로 당긴다)의 로그 승산
    Math.log(((me?.wins || 0) + 1) / (Math.max(me?.bids || 0, me?.wins || 0) - (me?.wins || 0) + 3)),
    +!!me?.wonOrg, +!!me?.wonKind,
    isInc ? 0 : sizeGap(m.amount, me?.lm, me?.ln),
  ];
}

// 회사가 참여해 온 규모의 로그 평균. c 에 금액을 더해 가며(addSize) 쓴다
export const addSize = (c, amount) => { if (amount > 0) { c.ls = (c.ls || 0) + Math.log(amount); c.ln = (c.ln || 0) + 1; } };
export const usual = (c) => (c?.ln ? { lm: c.ls / c.ln, ln: c.ln } : {});

export function chanceRows(results, fromDay) {
  const list = results.filter(dayOf).sort((a, b) => dayOf(a).localeCompare(dayOf(b)));
  const byOrg = new Map(), byCo = new Map(), rows = [];
  // 같은 날 결과는 서로의 '이전 이력'이 될 수 없다: 하루치를 다 만든 뒤에 한꺼번에 더한다.
  for (let i = 0; i < list.length;) {
    const day = dayOf(list[i]);
    let j = i;
    while (j < list.length && dayOf(list[j]) === day) j++;
    for (const r of list.slice(i, j)) {
      if (day < fromDay || !r.winner?.bizno || !r.bidders?.length) continue;
      const m = marketFeatures(r, byOrg.get(r.org) || []);
      if (m.type === 'sole') continue;
      const kind = kindOf(r), mx = vector(m, null).slice(0, FEATURES.indexOf('meInc')), nego = m.type === 'nego';
      for (const b of r.bidders) {
        if (!b.bizno) continue;
        const c = byCo.get(b.bizno);
        const me = { bizno: b.bizno, wins: c?.wins || 0, bids: c?.bids || 0, wonOrg: c?.orgs.has(r.org), wonKind: c?.kinds.has(kind), ...usual(c) };
        rows.push({ day, id: r.id, y: b.bizno === r.winner.bizno ? 1 : 0, x: vector(m, me), mx, nego, fresh: b.bizno !== m.incumbent && !me.wonOrg });
      }
    }
    for (const r of list.slice(i, j)) {
      if (!byOrg.has(r.org)) byOrg.set(r.org, []);
      byOrg.get(r.org).push(r);
      for (const b of r.bidders || []) {
        if (!b.bizno) continue;
        let c = byCo.get(b.bizno);
        if (!c) byCo.set(b.bizno, (c = { wins: 0, bids: 0, orgs: new Set(), kinds: new Set() }));
        c.bids++;
        addSize(c, r.amount);
        if (b.bizno === r.winner?.bizno) { c.wins++; c.orgs.add(r.org); c.kinds.add(kindOf(r)); }
      }
    }
    i = j;
  }
  return rows;
}

// 뉴턴법 로지스틱 회귀(약한 L2). 특성이 열댓 개라 금방 끝난다.
export function fitLogistic(rows, l2 = 1) {
  const k = rows[0].x.length;
  let w = new Array(k).fill(0);
  for (let it = 0; it < 30; it++) {
    const g = w.map((v, i) => (i ? -l2 * v : 0));
    const H = w.map((_, i) => w.map((__, j) => (i === j ? (i ? l2 : 1e-9) : 0)));
    for (const { x, y, o = 0 } of rows) { // o: 배우지 않고 그대로 더하는 값
      const p = sigmoid(x.reduce((a, v, i) => a + v * w[i], o));
      const s = p * (1 - p);
      for (let i = 0; i < k; i++) {
        if (!x[i]) continue;
        g[i] += (y - p) * x[i];
        for (let j = 0; j < k; j++) H[i][j] += s * x[i] * x[j];
      }
    }
    const step = solve(H, g);
    w = w.map((v, i) => v + step[i]);
    if (Math.max(...step.map(Math.abs)) < 1e-6) break;
  }
  return w;
}
function solve(A, b) {
  const n = b.length, M = A.map((r, i) => [...r, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    [M[c], M[p]] = [M[p], M[c]];
    for (let r = 0; r < n; r++) {
      if (r === c || !M[r][c]) continue;
      const f = M[r][c] / M[c][c];
      for (let q = c; q <= n; q++) M[r][q] -= f * M[c][q];
    }
  }
  return M.map((r, i) => r[n] / r[i]);
}
export const predict = (w, x) => sigmoid(x.reduce((a, v, i) => a + v * w[i], 0));

export function evaluate(w, rows) {
  const s = rows.map((r) => ({ p: predict(w, r.x), y: r.y })).sort((a, b) => a.p - b.p);
  let rank = 0, pos = 0;
  for (let i = 0; i < s.length;) {
    let j = i;
    while (j < s.length && s[j].p === s[i].p) j++;
    for (let q = i; q < j; q++) if (s[q].y) { rank += (i + 1 + j) / 2; pos++; }
    i = j;
  }
  const neg = s.length - pos;
  const bins = [[0, 0.1], [0.1, 0.2], [0.2, 0.35], [0.35, 0.5], [0.5, 0.7], [0.7, 1.01]].map(([a, b]) => {
    const q = s.filter((r) => r.p >= a && r.p < b);
    return { from: Math.round(a * 100), to: Math.min(100, Math.round(b * 100)), n: q.length,
      said: q.length ? Math.round((q.reduce((t, r) => t + r.p, 0) / q.length) * 100) : null,
      real: q.length ? Math.round((q.reduce((t, r) => t + r.y, 0) / q.length) * 100) : null };
  });
  return { n: s.length, auc: pos && neg ? (rank - (pos * (pos + 1)) / 2) / (pos * neg) : null, bins };
}

// 재공고에 들어간 업체가 처음 공고보다 더 땄나. 지난 1년, 값만 써내는 입찰과 직전 수행사 본인은 빼고 '다른 직전 수행사가 있나'로 나눈다.
// 확률 식에는 재공고가 이미 들어 있고(예상 34%, 실제 33%), 이 구분을 더 넣어도 오차가 줄지 않아 비율만 보여 준다(2026-12-23)
export function reRates(rows, fromDay) {
  const at = (k) => FEATURES.indexOf(k), out = { first: {}, again: {} };
  for (const [key, re] of [['first', 0], ['again', 1]]) for (const [who, inc] of [['inc', 1], ['none', 0]]) {
    const z = rows.filter((r) => r.day >= fromDay && !r.x[at('price')] && !r.x[at('small')] && !r.x[at('meInc')] && r.x[at('re')] === re && r.x[at('otherInc')] === inc);
    if (z.length < 100) return null;
    out[key][who] = [z.length, Math.round((z.reduce((a, r) => a + r.y, 0) / z.length) * 100)];
  }
  return out;
}

// 직전 수행사가 아닌 참여 업체의 평균 조건
const typicalOf = (rows) => FEATURES.map((f, i) => { if (!f.startsWith('me') || f.startsWith('meInc')) return 0; const q = rows.filter((r) => !r.x[FEATURES.indexOf('meInc')]); return Math.round((q.reduce((a, r) => a + r.x[i], 0) / q.length) * 1e4) / 1e4; });

// '처음 들어가 볼 만한 사업'(site/door.js)의 성적: 배울 때 쓰지 않은 기간에서, 기준을 넘은 사업과 못 넘은 사업을 그 기관에서 수주한 적 없는 업체가 얼마나 땄나
export function doorCheck(rows, model) {
  const by = new Map();
  for (const r of rows) {
    if (!r.nego) continue;
    if (!by.has(r.id)) by.set(r.id, { p: openness(r.mx, model), won: false });
    if (r.y && r.fresh) by.get(r.id).won = true;
  }
  const all = [...by.values()], a = all.filter((x) => x.p >= DOOR.cut), b = all.filter((x) => x.p < DOOR.cut);
  const pct = (l) => Math.round((l.filter((x) => x.won).length / l.length) * 100);
  if (a.length < 100 || b.length < 100 || pct(a) < pct(b) + 20) return null; // 뚜렷하게 갈리지 않으면 화면에 내지 않는다
  return { cut: DOOR.cut, n: a.length, won: pct(a), restN: b.length, rest: pct(b) };
}

const HOLDOUT_DAYS = 180;
export function buildChanceModel(results, nowMs = Date.now()) {
  const days = results.map(dayOf).filter(Boolean).sort();
  if (!days.length) return null;
  // 처음 1년은 이력을 쌓는 데만 쓴다(이력이 비면 '직전 수행사 없음'으로 잘못 배운다).
  const from = new Date(Date.parse(days[0]) + 365 * DAY).toISOString().slice(0, 10);
  const rows = chanceRows(results, from);
  const cut = new Date(nowMs - HOLDOUT_DAYS * DAY).toISOString().slice(0, 10);
  const train = rows.filter((r) => r.day < cut), test = rows.filter((r) => r.day >= cut);
  if (train.length < 500 || test.length < 200) return null;
  const early = fitLogistic(train), check = evaluate(early, test), door = doorCheck(test, { w: early, typical: typicalOf(train) });
  const w = fitLogistic(rows);
  return {
    features: FEATURES, w: w.map((v) => Math.round(v * 1e4) / 1e4), n: rows.length,
    base: Math.round((rows.reduce((a, r) => a + r.y, 0) / rows.length) * 1000) / 10,
    // 회사를 고르지 않았을 때 쓰는 '보통 참여 업체'. 직전 수행사가 아닌 참여 업체의 평균 조건.
    typical: typicalOf(rows),
    ...(door ? { door } : {}),
    ...((v) => (v ? { re: v } : {}))(reRates(rows, new Date(nowMs - 365 * DAY).toISOString().slice(0, 10))),
    check: { from: cut, n: check.n, auc: Math.round(check.auc * 1000) / 1000, bins: check.bins },
  };
}

export function chanceFor(bid, orgHist) {
  const m = marketFeatures(bid, orgHist), joined = [...m.joined].filter((b) => b !== m.incumbent);
  return { type: m.type, x: vector(m, null).slice(0, FEATURES.indexOf('meInc')).map((v) => Math.round(v * 1e3) / 1e3),
    ...(m.incumbent ? { inc: m.incumbent, incName: m.incumbentName, sim: Math.round(m.sim * 100) / 100 } : {}),
    ...(m.prevN != null ? { prevN: m.prevN } : {}), ...(m.avg != null ? { avg: Math.round(m.avg * 10) / 10 } : {}),
    ...(joined.length ? { joined } : {}) }; // 지난번에 들어왔다가 떨어진 업체
}
