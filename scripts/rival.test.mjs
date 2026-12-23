import test from 'node:test';
import assert from 'node:assert/strict';
import { recordOf, isBehind, rivalBoard } from '../site/rival.js';

const items = { me: { vs: [{ b: 'a', name: '가', w: 2, l: 5 }] }, z: { vs: [{ b: 'me', name: '나', w: 1, l: 3 }] } };
test('맞대결 전적은 우리 기준으로 읽는다', () => {
  assert.deepEqual(recordOf(items, 'me', 'a'), [2, 5]);
  assert.deepEqual(recordOf(items, 'me', 'z'), [3, 1]); // 상대 자료에서는 뒤집어 읽는다
  assert.deepEqual(recordOf(items, 'me', 'a', { me: { a: [1, 1] } }), [1, 1]);
  assert.equal(recordOf(items, 'me', 'q'), null);
});
test('두 번 이상 만나 뒤질 때만 뒤진다고 한다', () => {
  assert.deepEqual([[0, 1], [0, 2], [1, 1], [3, 1]].map(isBehind), [false, true, false, false]);
  assert.equal(isBehind(null), false);
});
test('우리가 맡은 사업과 한 번 스친 회사는 경쟁사에 넣지 않는다', () => {
  const row = (incNo, v, p = 0.5) => ({ incNo, inc: incNo + '사', p, size: { v } });
  const r = rivalBoard([row('a', 100), row('b', 300), row('b', 100), row('c', 900), row('me', 500), { inc: '', p: 1, size: { v: 9 } }], items, 'me');
  assert.deepEqual(r.met.map((c) => [c.b, c.n, c.v, c.rec]), [['a', 1, 50, [2, 5]]]);
  assert.deepEqual(r.held.map((c) => [c.b, c.n, c.v]), [['b', 2, 200]]);
});
