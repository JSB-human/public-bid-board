// 협상 계약의 기술평가에서 떨어질 확률(값은 scripts/tech-fail.mjs 가 만든다). 화면과 시험이 같은 식을 쓴다.
export const logit = (p) => Math.log(p / (1 - p));
// 조건: 기관 기록, 업체 기록, 직전 수행사인가, 업체 기록이 없는가
export const techVector = (orgLift, coLift, isInc) => [1, orgLift ?? 0, coLift ?? 0, +!!isInc, +(coLift == null)];
export const techP = (w, base, x) => 1 / (1 + Math.exp(-(logit(base) + x.reduce((a, v, i) => a + v * w[i], 0))));

// t: strategy.tech. 회사를 고르지 않았으면 우리 기록 없이 기관 쪽만 돌려준다.
export function techRisk(t, org, me, isInc) {
  if (!t?.w) return null;
  const o = t.orgs?.[org], c = me ? t.cos?.[me] : null;
  return {
    base: Math.round(t.base * 100),
    ...(o ? { org: [o[0], o[1]] } : {}),
    ...(c ? { me: [c[0], c[1]] } : {}),
    ...(me ? { p: Math.max(1, Math.round(techP(t.w, t.base, techVector(o?.[2], c?.[2], isInc)) * 100)) } : {}),
  };
}
