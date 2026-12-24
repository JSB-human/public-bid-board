// 나라장터 계약 정보의 절반 가까이는 '총계약금액'이 비어 있고 '금차계약금액'만 들어 있다(2026-12-24: 7,237건 중 3,431건).
// 세 금액이 다 있는 계약 3,793건에서 금차계약금액이 낙찰금액과 같으면(2,627건) 총계약금액도 같았다(2,626건).
// 그래서 금차계약금액이 낙찰금액과 1% 안으로 같을 때만 총계약금액으로 채우고 filled 로 표시한다. 다르면 여러 해 계약일 수 있어 비워 둔다.
export const sameAmount = (a, b) => a > 0 && b > 0 && Math.abs(a / b - 1) <= 0.01;

export function fillContractAmount(r) {
  const k = r.contract;
  if (!k || (k.amount > 0 && !k.filled)) return false;
  const ok = sameAmount(k.thisYear, r.winner?.amount);
  if (ok) { k.amount = k.thisYear; k.filled = 1; }
  else if (k.filled) { k.amount = 0; delete k.filled; }
  return ok;
}

// 채우는 규칙이 지금도 맞는지: 세 금액이 다 있는 계약에서 같은 규칙으로 채웠다면 맞았을 비율
export function fillCheck(results) {
  const same = results.filter((r) => r.contract?.amount > 0 && !r.contract.filled && sameAmount(r.contract.thisYear, r.winner?.amount));
  return { n: same.length, hit: same.filter((r) => sameAmount(r.contract.amount, r.contract.thisYear)).length };
}
export function fillAll(results) {
  const check = fillCheck(results);
  if (check.n >= 200 && check.hit / check.n < 0.97) { // 나라장터가 적는 방식이 바뀌면 채우지 않고, 채웠던 것도 거둔다
    for (const { contract: k } of results) if (k?.filled) { k.amount = 0; delete k.filled; }
    return { ...check, filled: 0 };
  }
  return { ...check, filled: results.filter(fillContractAmount).length };
}
