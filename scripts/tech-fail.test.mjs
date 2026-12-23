import test from 'node:test';
import assert from 'node:assert/strict';
import { buildTechFail, techOk, techRows, lift, failed } from './tech-fail.mjs';
import { techRisk } from '../site/tech-fail.js';

const bid = (id, day, win, bad = [], ok = [], extra = {}) => ({ id, org: '가기관', title: `사업 ${id}`, amount: 1e8, openedAt: `${day} 11:00:00`, award: '협상에의한계약', winner: { bizno: win },
  bidders: [{ bizno: win, note: '정상' }, ...bad.map((b) => ({ bizno: b, note: '협상평가부적격자' })), ...ok.map((b) => ({ bizno: b, note: '정상' }))], ...extra });

test('협상평가 부적격만 탈락으로 센다', () => {
  assert.deepEqual(['협상평가부적격자', '정상', '서류미제출', undefined].map((note) => failed({ note })), [true, false, false, false]);
});
test('혼자 참여했거나 협상이 아닌 입찰은 빼고, 같은 날 결과는 서로의 기록으로 쓰지 않는다', () => {
  const { rows, cos } = techRows([bid('가', '2026-01-01', 'A', ['B']), bid('나', '2026-01-01', 'A', ['B']), bid('다', '2026-01-02', 'A', [], ['B']), bid('라', '2026-01-03', 'A'), bid('마', '2026-01-03', 'A', ['B'], [], { award: '적격심사제' })]);
  assert.equal(rows.length, 6);
  assert.deepEqual(rows.slice(0, 4).map((r) => [r.x[2], r.x[4]]), Array(4).fill([0, 1])); // 첫날은 모두 기록 없음
  assert.ok(rows[5].x[2] > 0 && rows[5].x[4] === 0 && rows[4].x[2] < 0); // B는 두 번 떨어졌고 A는 통과했다
  assert.deepEqual([cos.get('B').n, cos.get('B').bad], [3, 2]);
});
test('기록이 적으면 평균 쪽으로 당긴다', () => {
  assert.equal(lift(undefined, 1), 0);
  assert.ok(lift({ bad: 1, exp: 0.2 }, 1) < lift({ bad: 10, exp: 2 }, 1));
});
test('자료가 적거나 말한 확률이 어긋나면 싣지 않는다', () => {
  assert.equal(buildTechFail([bid('가', '2026-01-01', 'A', ['B'])]), null);
  const t = (auc, real) => ({ check: { auc, bins: [{ n: 500, said: 30, real }, { n: 10, said: 60, real: 10 }] } });
  assert.deepEqual([techOk(null), techOk(t(0.75, 33)), techOk(t(0.6, 33)), techOk(t(0.75, 45))], [false, true, false, false]);
});
test('화면 값: 회사를 고르지 않으면 기관 기록만, 직전 수행사는 낮게', () => {
  const t = { base: 0.2, w: [0, 1, 1, -2, 0.2], orgs: { 가: [50, 20, 0.7, 10] }, cos: { A: [10, 6, 1, 2] } };
  assert.deepEqual(techRisk(t, '가', '', false), { base: 20, org: [50, 20] });
  const a = techRisk(t, '가', 'A', false), inc = techRisk(t, '가', 'A', true), other = techRisk(t, '나', 'Z', false);
  assert.ok(a.p > 50 && inc.p < a.p && other.p > 20 && other.p < 30 && !other.org && !other.me);
  assert.equal(techRisk(null, '가', 'A'), null);
});
