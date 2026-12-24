import test from 'node:test';
import assert from 'node:assert/strict';
import { fillContractAmount, fillAll } from './contract-amount.mjs';

const r = (amount, thisYear, won) => ({ winner: won ? { amount: won } : null, contract: { amount, thisYear } });

test('총계약금액이 비고 금차계약금액이 낙찰금액과 같을 때만 채운다', () => {
  const a = r(0, 1000, 1005), b = r(0, 700, 1000), c = r(5000, 1000, 1000), d = r(null, 1000, null);
  assert.deepEqual([a, b, c, d].map(fillContractAmount), [true, false, false, false]);
  assert.deepEqual([a, b, c, d].map((x) => [x.contract.amount, x.contract.filled]), [[1000, 1], [0, undefined], [5000, undefined], [null, undefined]]);
  assert.equal(fillContractAmount({}), false);
});
test('다시 돌려도 같고, 낙찰금액이 바뀌면 채운 값을 거둔다', () => {
  const a = r(0, 1000, 1000);
  fillContractAmount(a); fillContractAmount(a);
  assert.deepEqual(a.contract, { amount: 1000, thisYear: 1000, filled: 1 });
  a.winner.amount = 3000; fillContractAmount(a);
  assert.deepEqual(a.contract, { amount: 0, thisYear: 1000 });
});
test('확인되는 계약에서 규칙이 맞지 않으면 아무것도 채우지 않는다', () => {
  const good = Array.from({ length: 200 }, () => r(1000, 1000, 1000)), bad = Array.from({ length: 200 }, () => r(3000, 1000, 1000)), blank = r(0, 1000, 1000);
  assert.deepEqual(fillAll([...good, blank]), { n: 200, hit: 200, filled: 1 });
  const blank2 = r(0, 1000, 1000);
  assert.equal(fillAll([...bad, blank2]).filled, 0);
  assert.equal(blank2.contract.amount, 0);
});
