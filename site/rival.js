// 경쟁사 분석: 추천 사업(rows)과 회사 분석 자료를 엮어 '그 회사가 맡고 있는 것 중 우리가 노릴 만한 것'을 모은다.
//
// 과거 시험으로 확인한 것(2026-12-23):
// - '이 분야·기관·금액에 약하다'는 다음 입찰로 이어지지 않았다(원래 잘 이기는 회사만 보면 기간마다 뒤집힘) → 약점이라 부르지 않는다.
// - 맞대결에서 뒤지는 상대가 맡던 사업에서는 208번 도전해 10%만 땄다(수주 가능성 계산은 17%, 앞뒤 기간 모두 같은 쪽) → 알려 준다.
export const BEHIND = { n: 208, said: 17, real: 10 };

// 우리와의 맞대결 [이김, 짐]. 두 회사 중 어느 쪽 자료에 있어도 찾는다.
export function recordOf(items, me, them, brief) {
  const b = brief?.[me]?.[them];
  if (b) return b;
  const a = items?.[me]?.vs?.find((v) => v.b === them);
  if (a) return [a.w, a.l];
  const c = items?.[them]?.vs?.find((v) => v.b === me);
  return c ? [c.l, c.w] : null;
}
export const isBehind = (r) => !!r && r[0] + r[1] >= 2 && r[0] < r[1];

// 경쟁사 한눈에: 자주 맞붙은 곳(met)과, 그 밖에 우리가 노릴 만한 사업을 여럿 맡고 있는 곳(held)
export function rivalBoard(rows, items, me, top = 5) {
  const by = new Map();
  const of = (b, name) => by.get(b) || by.set(b, { b, name, rec: recordOf(items, me, b), n: 0, v: 0 }).get(b);
  for (const v of items?.[me]?.vs || []) of(v.b, v.name);
  for (const x of rows) {
    if (!x.incNo || x.incNo === me || !x.inc) continue;
    const c = of(x.incNo, x.inc);
    c.n++; c.v += (x.p || 0) * (x.size?.v || 0);
  }
  const met = (c) => (c.rec ? c.rec[0] + c.rec[1] : 0);
  const all = [...by.values()];
  return {
    met: all.filter((c) => met(c) >= 3).sort((a, b) => met(b) - met(a) || b.v - a.v).slice(0, top),
    held: all.filter((c) => met(c) < 3 && c.n >= 2).sort((a, b) => b.v - a.v).slice(0, top), // 한 건뿐이면 경쟁사라 하기 어렵다
  };
}
