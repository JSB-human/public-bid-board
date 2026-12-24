// 마감 전에 남겨 둔 예측(scripts/ledger.mjs → data/ledger.json)을 실제 결과 옆에 놓는다.
import { turnout } from './fate.js?v=20261224-failed';

export const LEDGER_MIN = 30; // 이보다 적게 모인 항목은 비율을 말하지 않는다
const BIN_MIN = 10;
const rate = (v) => `${Number(v).toFixed(2).replace(/\.?0+$/, '')}%`;
const span = (a, b, unit) => (a === b ? `${a}${unit}` : `${a}~${b}${unit}`);

// 공고 하나: [{ k 항목, said 예측, got 결과, ok 범위 안/밖(따질 수 없으면 null), biz }]
export function ledgerRows(r, e) {
  const failed = r.status === '유찰', opened = r.status === '개찰완료', rows = [];
  const came = opened && r.bidders?.length ? new Set(r.bidders.map((b) => b.bizno)) : null, won = r.winner?.bizno;
  const fate = (b) => (failed ? '' : won === b ? (e.k === 'sole' ? '그대로 맡음' : '낙찰') : came ? (came.has(b) ? (won ? '참여, 떨어짐' : '참여') : '참여 안 함') : won ? '낙찰 못 함' : '');
  if (e.f != null) rows.push({ k: '유찰 가능성', said: `${e.f}%`, got: failed ? '유찰' : opened ? '유찰 안 됨' : '', ok: null });
  if (e.n) rows.push({ k: '참여 업체 수', said: span(e.n[0], e.n[2], '곳'), got: opened && r.participants > 0 ? `${r.participants}곳` : '', ok: opened && r.participants > 0 ? r.participants >= e.n[0] && r.participants <= e.n[2] : null });
  if (e.m) { const n = failed || opened ? turnout(r).n : null; rows.push({ k: '참여 업체 수', said: span(e.m[0], e.m[2], '곳'), got: n == null ? '' : `${n}곳`, ok: n == null ? null : n >= e.m[0] && n <= e.m[2] }); }
  if (e.b) rows.push({ k: '낙찰률', said: `${rate(e.b[0]).slice(0, -1)}~${rate(e.b[1])}`, got: r.winner?.rate > 0 ? rate(r.winner.rate) : '', ok: r.winner?.rate > 0 ? r.winner.rate >= e.b[0] && r.winner.rate <= e.b[1] : null });
  const mine = e.i && (e.r || []).find(([b]) => b === e.i[0]);
  if (e.i) rows.push({ k: '직전 수행사', name: e.i[1], biz: e.i[0], said: e.s != null ? `그대로 ${e.s}%` : mine ? `참여 ${mine[2]}%` : '', got: fate(e.i[0]), ok: null });
  if (e.x != null) rows.push({ k: '수행사가 바뀔 확률', said: `${e.x}%`, got: !won ? '' : won === e.i?.[0] ? '그대로' : (r.contract?.members || []).some((m) => m.bizno === e.i?.[0]) ? '공동으로 남음' : '바뀜', ok: null });
  for (const [b, name, p] of e.r || []) if (b !== e.i?.[0]) rows.push({ k: '올 만한 업체', name, biz: b, said: `참여 ${p}%`, got: came ? (came.has(b) ? '참여' : '참여 안 함') : '', ok: null });
  if (e.w) rows.push({ k: '낙찰한 업체의 확률', said: `${e.w[0]}%`, got: e.w[2] > 1 ? `${e.w[2]}곳 중 ${e.w[1]}번째로 높게 봄` : '혼자 참여', ok: null });
  return rows;
}

// 전체 성적: [항목, 예측이 말한 값, 실제, 센 수] 와 아직 모자란 항목
export function scoreRows(sum) {
  const rows = [], wait = [], pct = (a, n) => `${Math.round((a / n) * 100)}%`;
  const put = (name, n, unit, make) => { if (n >= LEDGER_MIN) rows.push(...make()); else if (n) wait.push([name, n, unit]); };
  const bins = (label, s, unit) => () => s.bins.filter((b) => b.n >= BIN_MIN).map((b) => [`${label} ${b.from}~${b.to}%`, `${b.said}%`, `${b.real}%`, `${b.n}${unit}`]);
  put('수의시담', sum.sole.n, '건', () => [['수의시담을 직전 수행사가 그대로 맡음', '', pct(sum.sole.same, sum.sole.n), `${sum.sole.n}건`]]);
  put('유찰 가능성', sum.fail.n, '건', bins('유찰 가능성', sum.fail, '건'));
  if (sum.swap) put('수행사가 바뀔 확률', sum.swap.n, '건', bins('수행사가 바뀔 확률', sum.swap, '건'));
  put('올 만한 업체', sum.come.n, '곳', bins('올 만한 업체의 참여 확률', sum.come, '곳'));
  put('낙찰 확률', sum.win.n, '곳', bins('참여 업체의 낙찰 확률', sum.win, '곳'));
  put('가장 유력한 업체', sum.win.top.n, '건', () => [['가장 유력하게 본 업체가 낙찰', '', pct(sum.win.top.hit, sum.win.top.n), `${sum.win.top.n}건`]]);
  put('참여 업체 수', sum.parts.n, '건', () => [['참여 업체 수가 예상 범위 안', '80%', pct(sum.parts.in, sum.parts.n), `${sum.parts.n}건`]]);
  put('낙찰률', sum.rate.n, '건', () => [['낙찰률이 예상 범위 안', '50%', pct(sum.rate.in, sum.rate.n), `${sum.rate.n}건`]]);
  return { rows, wait };
}
