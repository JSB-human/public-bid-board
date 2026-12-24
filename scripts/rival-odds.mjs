// 비슷한 사업에 참여했던 업체가 이번에도 참여할 확률. 지난 1년의 개찰마다 '그 전 기록'만으로 후보를 뽑아 배운다.
// 예전에는 여덟 칸(수주 여부·제목 비슷함·참여 횟수)으로만 나눠, 지난번에 온 곳과 몇 해 전에 한 번 온 곳이 같은 확률이었다.
// 지난 9개월 시험(화면에 나오는 다섯 곳, 2,925곳): 오차 0.175 → 0.158, 80%로 뭉쳐 있던 것이 63·78·90%로 나뉘고 실제는 67·79·91%(2026-12-24).
import { rivalEvidence, titleSim, contestType } from './strategy.mjs';

const DAY = 864e5, SIM = 0.55, YEAR = 365, CHECK = 90, MIN = 800;
const dayOf = (r) => String(r.openedAt || r.deadline || '').slice(0, 10);
const msOf = (d) => Date.parse(`${d}T00:00:00+09:00`);
const whoOf = (r) => new Set([...(r.bidders || []).map((b) => b.bizno), r.winner?.bizno].filter(Boolean));

// 업체마다 입찰에 참여한 날
export function activityOf(results) {
  const act = new Map();
  for (const r of results) {
    const t = msOf(dayOf(r));
    if (Number.isFinite(t)) for (const b of whoOf(r)) { if (!act.has(b)) act.set(b, []); act.get(b).push(t); }
  }
  return act;
}

// 후보마다 { e 지난 기록, last 바로 앞 비슷한 사업에 왔는지, joint 대표가 아니라 공동수급으로 함께했는지(참여 명단에는 대표만 나온다), x 식에 넣는 값 }. hist 는 이 공고보다 앞선 같은 기관의 결과다.
export function rivalCands(bid, hist, act, atMs) {
  const ev = rivalEvidence(bid.title, hist, bid.id);
  if (!ev.size) return [];
  const same = hist.filter((r) => r.id !== bid.id && (r.bidders?.length || r.winner?.bizno) && titleSim(bid.title, r.title) >= SIM)
    .sort((a, b) => dayOf(a).localeCompare(dayOf(b)));
  const prev = same.at(-1), came = whoOf(prev), nego = +(contestType(bid) === 'nego');
  const size = Math.log10(Math.max(1e6, bid.amount || 1e8)) - 8;
  return [...ev.values()].map((e) => {
    const days = (act.get(e.bizno) || []).filter((t) => t < atMs && t >= atMs - YEAR * DAY);
    const last = came.has(e.bizno), joint = !last && (prev.contract?.members || []).some((m) => m.bizno === e.bizno);
    return { e, last, joint, x: [1, +!!e.won, e.sim, Math.log(e.times), +last, +(prev.winner?.bizno === e.bizno), nego, Math.log(same.length),
      Math.log(1 + days.filter((t) => t >= atMs - 180 * DAY).length), +!days.length, size] };
  });
}

const oddsOf = (w, x) => 1 / (1 + Math.exp(-x.reduce((a, v, i) => a + v * w[i], 0)));
export function fitOdds(rows) {
  const m = rows[0].x.length, w = Array(m).fill(0);
  for (let it = 0; it < 12; it++) {
    const g = w.map((v) => -v), H = w.map((_, i) => w.map((__, j) => +(i === j)));
    for (const { x, y } of rows) {
      const p = oddsOf(w, x), s = p * (1 - p);
      for (let a = 0; a < m; a++) { g[a] += (y - p) * x[a]; for (let b = 0; b < m; b++) H[a][b] += s * x[a] * x[b]; }
    }
    for (let i = 0; i < m; i++) for (let k = 0; k < m; k++) if (k !== i) {
      const q = H[k][i] / H[i][i];
      for (let j = 0; j < m; j++) H[k][j] -= q * H[i][j];
      g[k] -= q * g[i];
    }
    for (let i = 0; i < m; i++) w[i] += g[i] / H[i][i];
  }
  return w;
}

// old(e): 예전 방식의 확률(0~1). 최근 석 달을 빼고 배워 그 석 달을 맞혀 본 뒤, 예전보다 나을 때만 쓴다.
export function buildRivalOdds(results, old, nowMs = Date.now()) {
  const act = activityOf(results), byOrg = new Map(), rows = [], from = nowMs - YEAR * DAY;
  for (const r of results.filter(dayOf).sort((a, b) => dayOf(a).localeCompare(dayOf(b)))) {
    if (!byOrg.has(r.org)) byOrg.set(r.org, []);
    const hist = byOrg.get(r.org), at = msOf(dayOf(r));
    if (at >= from && at < nowMs && r.winner?.bizno && r.bidders?.length && contestType(r) !== 'sole') {
      const came = new Set(r.bidders.map((b) => b.bizno));
      for (const c of rivalCands(r, hist.filter((h) => dayOf(h) < dayOf(r)), act, at)) rows.push({ ...c, at, y: +came.has(c.e.bizno) });
    }
    hist.push(r);
  }
  const cut = nowMs - CHECK * DAY, before = rows.filter((x) => x.at < cut), recent = rows.filter((x) => x.at >= cut);
  if (before.length < MIN || recent.length < 100) return { act, ok: false, check: { n: recent.length } };
  const w = fitOdds(before), err = (f) => Math.round((recent.reduce((a, r) => a + (f(r) - r.y) ** 2, 0) / recent.length) * 1e4) / 1e4;
  const check = { n: recent.length, old: err((r) => old(r.e)), now: err((r) => oddsOf(w, r.x)) };
  return { act, ok: check.now < check.old, check, w: fitOdds(rows) };
}

// 공고 하나의 후보와 확률(%). 식을 쓸 수 없으면 예전 방식.
export function rivalOdds(bid, hist, odds, old, nowMs = Date.now()) {
  const use = odds.ok && contestType(bid) !== 'sole';
  return rivalCands(bid, hist, odds.act, nowMs).map(({ e, last, joint, x }) => ({ e, last, joint, p: Math.round((use ? oddsOf(odds.w, x) : old(e)) * 100) }));
}
