import test from 'node:test';
import assert from 'node:assert/strict';
import { activityOf, rivalCands, fitOdds, buildRivalOdds, rivalOdds } from './rival-odds.mjs';

const NEGO = '협상에의한계약', now = Date.parse('2026-12-24T00:00:00+09:00'), DAY = 864e5;
const day = (n) => new Date(now - n * DAY + 9 * 36e5).toISOString().slice(0, 10);
const res = (id, ago, who, win = who[0], o = {}) => ({ id, org: '가기관', title: '통합정보시스템 유지관리 용역', openedAt: `${day(ago)} 10:00:00`, award: NEGO, amount: 1e8, status: '개찰완료',
  bidders: who.map((b) => ({ bizno: b, name: b + '사' })), winner: { bizno: win, name: win + '사' }, ...o });

test('바로 앞 사업에 왔는지와 최근에 입찰했는지를 센다', () => {
  const hist = [res('b', 400, ['A', 'B']), res('a', 800, ['A', 'C']), res('n', 30, ['Z'], 'Z', { title: '구내식당 위탁 운영' })];
  const c = Object.fromEntries(rivalCands({ id: 'x', title: '통합정보시스템 유지관리 용역', award: NEGO, amount: 1e8 }, hist, activityOf([...hist, res('o', 10, ['B'], 'B', { org: '나기관' })]), now).map((v) => [v.e.bizno, v]));
  assert.deepEqual(Object.keys(c).sort(), ['A', 'B', 'C']); // 다른 사업에만 온 Z 는 후보가 아니다
  assert.deepEqual([c.A.last, c.B.last, c.C.last], [true, true, false]);
  assert.deepEqual([c.A.x[5], c.B.x[5]], [1, 0]); // 바로 앞 수주사
  assert.deepEqual([c.A.x[9], c.B.x[9], c.C.x[9]], [1, 0, 1]); // 최근 1년 입찰 없음
  assert.deepEqual(rivalCands({ id: 'x', title: '전혀 다른 사업', award: NEGO }, hist, new Map(), now), []);
});
test('공동수급으로 함께한 업체를 안 왔다고 하지 않는다', () => {
  const hist = [res('a', 800, ['A', 'C']), res('b', 400, ['A', 'B'], 'A', { contract: { members: [{ bizno: 'A' }, { bizno: 'C' }] } })];
  const c = Object.fromEntries(rivalCands({ id: 'x', title: '통합정보시스템 유지관리 용역', award: NEGO }, hist, new Map(), now).map((v) => [v.e.bizno, [v.last, v.joint]]));
  assert.deepEqual(c, { A: [true, false], B: [true, false], C: [false, true] });
});
test('배운 식은 자주 온 쪽에 높은 확률을 준다', () => {
  const rows = [...Array(2000)].map((_, i) => ({ x: [1, i % 2], y: +(i % 2 ? i % 10 !== 1 : i % 10 === 0) }));
  const w = fitOdds(rows), p = (v) => 1 / (1 + Math.exp(-(w[0] + w[1] * v)));
  assert.ok(Math.abs(p(1) - 0.8) < 0.02 && Math.abs(p(0) - 0.2) < 0.02);
});
test('기록이 모자라거나 수의시담이면 예전 방식을 쓴다', () => {
  const hist = [res('b', 400, ['A', 'B'])], odds = buildRivalOdds(hist, () => 0.5, now);
  assert.equal(odds.ok, false);
  const bid = { id: 'x', title: '통합정보시스템 유지관리 용역', award: NEGO, amount: 1e8 };
  assert.deepEqual(rivalOdds(bid, hist, odds, () => 0.5, now).map((v) => v.p), [50, 50]);
  const learned = { ...odds, ok: true, w: [0, 9, 0, 0, 0, 0, 0, 0, 0, 0, 0] };
  assert.deepEqual(rivalOdds(bid, hist, learned, () => 0.5, now).map((v) => v.p), [100, 50]);
  assert.deepEqual(rivalOdds({ ...bid, award: '수의시담' }, hist, learned, () => 0.3, now).map((v) => v.p), [30, 30]);
});
test('예전보다 나을 때만 식을 쓴다', () => {
  // 바로 앞에 온 업체는 늘 다시 오고, 그 앞에만 온 업체는 오지 않는다
  const list = [];
  for (let g = 0; g < 400; g++) for (const [k, ago, who] of [[0, 900, ['A', 'B', 'C']], [1, 500, ['A', 'D']], [2, 20 + (g % 300), ['A', 'D']]]) list.push(res(`${g}-${k}`, ago, who.map((b) => b + g), 'A' + g, { org: `기관${g}` }));
  const odds = buildRivalOdds(list, () => 0.5, now);
  assert.ok(odds.ok && odds.check.now < 0.05, JSON.stringify(odds.check));
  assert.equal(buildRivalOdds(list, (e) => +/^[AD]/.test(e.bizno), now).ok, false);
});
