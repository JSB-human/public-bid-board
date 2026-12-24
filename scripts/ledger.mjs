// 예측 장부: 마감 전에 화면에 보여 준 예측을 그대로 남겨 두었다가, 결과가 나오면 맞았는지 채점한다.
// 지난 기록으로 되돌려 보는 시험과 달리 '정말로 미리 말한 값'만 센다. 마감 뒤에 계산한 값은 넣지 않는다.
import { contestType } from './strategy.mjs';
import { turnout } from '../site/fate.js';

const DAY = 864e5, KEEP = 200, SHOW = 60;
const kstDay = (ms) => new Date(ms + 9 * 36e5).toISOString().slice(0, 10);
const short = (name) => String(name || '').replace(/주식회사|\(주\)|㈜/g, '').trim();
export const endOf = (x) => { const t = Date.parse(String(x.deadline || x.detail?.opening || x.openedAt || '').trim().replace(' ', 'T') + '+09:00'); return Number.isFinite(t) ? t : null; };

// 공고 하나의 예측. t 는 계산한 때(분), 나머지는 상세 화면에 보이는 숫자다.
export function recordOf(bid, st, nowMs) {
  const k = contestType(bid), pr = st?.pricing || {}, e = {};
  const inc = st?.incumbent?.bizno && st.incumbent.type !== 'regular' ? st.incumbent : null;
  if (inc) e.i = [inc.bizno, short(inc.name)];
  if (k === 'sole' && st?.keep) e.s = st.keep.p;
  if (k !== 'sole') {
    if (inc && st.annual?.takeover) e.x = st.annual.takeover.real; // 수행사가 바뀔 확률
    if (st?.fail) e.f = st.fail.p;
    if (pr.come) e.m = [pr.come.lo, pr.come.mid, pr.come.hi]; // 유찰까지 넣은 참여 수. 예전 기록의 n 은 유찰되지 않을 때만의 값
    else if (pr.parts) e.n = [pr.parts.lo, pr.parts.mid, pr.parts.hi];
    if (pr.floor) e.b = [pr.floor.p25, pr.floor.p75];
    else if (pr.n >= 8 && pr.p25 != null) e.b = [pr.p25, pr.p75];
    const r = (st?.rivals || []).filter((v) => v.bizno && v.p != null).slice(0, 5).map((v) => [v.bizno, short(v.name), v.p]);
    if (r.length) e.r = r;
  }
  return Object.keys(e).length ? { t: Math.floor(nowMs / 6e4), k, ...e } : null;
}

// 아직 마감 전인 공고만 새 예측으로 바꾼다. 마감이 지나면 마지막 값이 그대로 남는다.
export function keepLedger(ledger, bids, byBid, w, nowMs) {
  const items = { ...ledger?.items }, weights = { ...ledger?.w };
  for (const b of bids) {
    const end = endOf(b);
    if (end == null || end <= nowMs) continue;
    const e = recordOf(b, byBid[b.id], nowMs);
    if (e) items[b.id] = e;
  }
  if (w) weights[kstDay(nowMs)] ??= w; // 그날 첫 계산의 식: 그날 나온 결과를 배우기 전 값이라야 '미리 말한 값'이다
  const old = nowMs - KEEP * DAY;
  for (const [id, e] of Object.entries(items)) if (e.t * 6e4 < old) delete items[id];
  for (const d of Object.keys(weights)) if (Date.parse(d) < old) delete weights[d];
  return { w: weights, items };
}

const pctOf = (a, n) => Math.round((a / n) * 100);
export function binsOf(list, cuts) {
  return cuts.slice(0, -1).map((from, i) => {
    const g = list.filter((x) => x.said >= from && x.said < cuts[i + 1]);
    return g.length && { from, to: Math.min(100, cuts[i + 1]), n: g.length, said: Math.round(g.reduce((a, x) => a + x.said, 0) / g.length), real: pctOf(g.filter((x) => x.y).length, g.length) };
  }).filter(Boolean);
}

// 결과가 나온 공고의 채점. chance 는 낙찰 확률 식(chance.mjs): 예측한 날의 가중치로 참여 업체마다 다시 낸다.
export function scoreLedger(ledger, results, chance) {
  const fail = [], swap = [], come = [], win = [], wins = {}, parts = { n: 0, in: 0, near: 0 }, rate = { n: 0, in: 0 }, inc = { n: 0, came: 0, won: 0 }, sole = { n: 0, same: 0 }, top = { n: 0, hit: 0 };
  const scored = [];
  for (const r of results) {
    const e = ledger.items[r.id], end = endOf(r);
    if (!e || end == null || e.t * 6e4 >= end) continue;
    const failed = r.status === '유찰', opened = r.status === '개찰완료';
    if (!failed && !opened) continue;
    scored.push(r);
    if (e.f != null) fail.push({ said: e.f, y: failed });
    const came = turnout(r).n;
    if (e.m && came != null) { parts.n++; parts.in += came >= e.m[0] && came <= e.m[2]; parts.near += Math.abs(came - e.m[1]) <= 1; }
    if (!opened) continue;
    if (e.n && r.participants > 0) { parts.n++; parts.in += r.participants >= e.n[0] && r.participants <= e.n[2]; parts.near += Math.abs(r.participants - e.n[1]) <= 1; }
    if (e.b && r.winner?.rate > 0) { rate.n++; rate.in += r.winner.rate >= e.b[0] && r.winner.rate <= e.b[1]; }
    if (e.x != null && r.winner?.bizno) swap.push({ said: e.x, y: r.winner.bizno !== e.i[0] && !(r.contract?.members || []).some((m) => m.bizno === e.i[0]) }); // 공동으로라도 남으면 바뀐 것이 아니다
    if (e.k === 'sole' && e.i && r.winner?.bizno) { sole.n++; sole.same += r.winner.bizno === e.i[0]; }
    if (r.bidders?.length) {
      const who = new Set(r.bidders.map((b) => b.bizno));
      for (const [b, , p] of e.r || []) come.push({ said: p, y: who.has(b) });
      if (e.i && e.k !== 'sole' && r.winner?.bizno) { inc.n++; inc.came += who.has(e.i[0]); inc.won += r.winner.bizno === e.i[0]; }
    }
  }
  if (chance && scored.length) {
    const from = scored.map((r) => String(r.openedAt || r.deadline).slice(0, 10)).sort()[0];
    const days = Object.keys(ledger.w).sort(), byId = new Map();
    for (const row of chance.chanceRows(results, from)) if (ledger.items[row.id]) (byId.get(row.id) || byId.set(row.id, []).get(row.id)).push(row);
    for (const r of scored) {
      const rows = byId.get(r.id), day = kstDay(ledger.items[r.id].t * 6e4), w = ledger.w[days.filter((d) => d <= day).at(-1)];
      if (!rows || !w || w.length !== rows[0].x.length) continue;
      const ps = rows.map((q) => ({ y: !!q.y, said: chance.predict(w, q.x) * 100 })).sort((a, b) => b.said - a.said);
      win.push(...ps);
      const at = ps.findIndex((q) => q.y);
      if (at >= 0) wins[r.id] = [Math.round(ps[at].said), 1 + ps.filter((q) => q.said > ps[at].said).length, ps.length];
      if (ps.length > 1) { top.n++; top.hit += ps[0].y; }
    }
  }
  return {
    n: scored.length, wins,
    sum: {
      fail: { n: fail.length, bins: binsOf(fail, [0, 20, 40, 60, 101]) },
      swap: { n: swap.length, bins: binsOf(swap, [0, 25, 35, 60, 101]) },
      come: { n: come.length, bins: binsOf(come, [0, 30, 60, 101]) },
      win: { n: win.length, bins: binsOf(win, [0, 15, 35, 60, 101]), top },
      parts, rate, inc, sole,
    },
  };
}

// 화면용: 마감이 지난 최근 두 달치 예측과 채점표
export function publicLedger(ledger, results, chance, nowMs) {
  const { wins, ...score } = scoreLedger(ledger, results, chance), items = {}, times = Object.values(ledger.items).map((e) => e.t);
  for (const r of results) {
    const e = ledger.items[r.id], end = endOf(r);
    if (!e || end == null || end > nowMs || e.t * 6e4 >= end || end < nowMs - SHOW * DAY) continue;
    items[r.id] = { ...e, ...(e.r ? { r: e.r.slice(0, 3) } : {}), ...(wins[r.id] ? { w: wins[r.id] } : {}) };
  }
  return { updatedAt: new Date(nowMs).toISOString(), since: times.length ? kstDay(Math.min(...times) * 6e4) : null, ...score, items };
}

// 공고마다 한 줄로 써서 수집할 때마다 바뀐 줄만 저장소에 쌓이게 한다.
export const ledgerText = (l) => `{"w":{\n${Object.entries(l.w).map(([k, v]) => `${JSON.stringify(k)}:${JSON.stringify(v)}`).join(',\n')}\n},"items":{\n${Object.entries(l.items).map(([k, v]) => `${JSON.stringify(k)}:${JSON.stringify(v)}`).join(',\n')}\n}}\n`;
