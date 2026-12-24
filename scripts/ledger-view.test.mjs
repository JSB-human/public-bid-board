import test from 'node:test';
import assert from 'node:assert/strict';
import { ledgerRows, scoreRows } from '../site/ledger-view.js';

const e = { t: 1, k: 'nego', i: ['A', '가나'], f: 40, n: [2, 3, 5], b: [90, 98.25], r: [['A', '가나', 80], ['B', '다라', 20]], w: [62, 1, 3] };
const short = (rows) => rows.map((x) => [x.k, x.name || '', x.said, x.got, x.ok]);

test('개찰이 끝나면 예측 옆에 실제를 놓는다', () => {
  const r = { status: '개찰완료', participants: 6, winner: { bizno: 'C', rate: 95.1 }, bidders: [{ bizno: 'A' }, { bizno: 'C' }] };
  assert.deepEqual(short(ledgerRows(r, e)), [
    ['유찰 가능성', '', '40%', '유찰 안 됨', null], ['참여 업체 수', '', '2~5곳', '6곳', false], ['낙찰률', '', '90~98.25%', '95.1%', true],
    ['직전 수행사', '가나', '참여 80%', '참여, 떨어짐', null], ['올 만한 업체', '다라', '참여 20%', '참여 안 함', null],
    ['낙찰한 업체의 확률', '', '62%', '3곳 중 1번째로 높게 봄', null]]);
});
test('유찰까지 넣은 예상 참여 수는 유찰되어도 실제와 견준다', () => {
  const m = (r) => ledgerRows(r, { t: 1, k: 'nego', m: [1, 1, 3] }).map((x) => [x.k, x.said, x.got, x.ok]);
  assert.deepEqual(m({ status: '유찰', participants: 0, note: '단독응찰' }), [['참여 업체 수', '1~3곳', '1곳', true]]);
  assert.deepEqual(m({ status: '개찰완료', participants: 5 }), [['참여 업체 수', '1~3곳', '5곳', false]]);
  assert.deepEqual(m({ status: '개찰 전' }), [['참여 업체 수', '1~3곳', '', null]]);
});
test('유찰되거나 아직 열지 않은 공고는 모르는 칸을 비워 둔다', () => {
  assert.deepEqual(ledgerRows({ status: '유찰', participants: 1 }, { ...e, w: undefined }).map((x) => x.got), ['유찰', '', '', '', '']);
  assert.ok(ledgerRows({ status: '개찰 전' }, { ...e, w: undefined }).every((x) => x.got === '' && x.ok === null));
  assert.deepEqual(short(ledgerRows({ status: '개찰완료', winner: { bizno: 'A' }, bidders: [{ bizno: 'A' }] }, { k: 'sole', i: ['A', '가나'] })), [['직전 수행사', '가나', '', '그대로 맡음', null]]);
});
test('서른 건이 안 되면 비율 대신 모은 수를 말한다', () => {
  const none = { n: 0, bins: [] };
  const sum = { sole: { n: 50, same: 45 }, fail: { n: 40, bins: [{ from: 0, to: 20, n: 31, said: 9, real: 10 }, { from: 60, to: 100, n: 9, said: 70, real: 66 }] }, come: { ...none, n: 20 }, win: { ...none, top: { n: 0, hit: 0 } }, parts: { n: 30, in: 24 }, rate: { n: 4, in: 4 } };
  const s = scoreRows(sum);
  assert.deepEqual(s.rows, [['수의시담을 직전 수행사가 그대로 맡음', '', '90%', '50건'], ['유찰 가능성 0~20%', '9%', '10%', '31건'], ['참여 업체 수가 예상 범위 안', '80%', '80%', '30건']]);
  assert.deepEqual(s.wait.map((w) => w[0]), ['올 만한 업체', '낙찰률']);
});
