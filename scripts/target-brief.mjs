// 노릴 사업의 '참가 전략' 자료: 사업마다 지난 결과·다시 들어올 만한 업체·투찰률, 그리고 업체끼리의 맞대결 전적.
// 진행 중 공고의 분석(buildStrategy)을 공고 전 예측에도 똑같이 돌려 쓴다.
import { buildStrategy, contestType } from './strategy.mjs';
import { isContest } from './company-insight.mjs';

// 예측은 '지난번 공고 번호'를 자기 번호로 쓴다. 그대로 두면 지난번 결과가 자기 자신으로 여겨져 빠지므로 번호를 바꾼다.
const PRE = 'fc:';
export function forecastAsBids(items, results) {
  const last = new Map(results.map((r) => [r.id, r]));
  return items.filter((f) => !f.posted).map((f) => {
    const prev = last.get(f.id);
    return { id: PRE + f.id, title: f.baseTitle, org: f.org, amount: f.size?.v || f.lastAmount || f.avgAmount || null, deadline: f.expectedOpen || f.expectedDate,
      award: f.prespec?.award || (prev && contestType(prev) !== 'sole' ? prev.award : ''), category: prev?.category, keywords: prev?.keywords };
  });
}

// 맞대결: 둘이 함께 겨뤄 둘 중 하나가 이긴 입찰만 센다(회사 분석과 같은 기준). { 나: { 상대: [내가 이김, 짐] } }
export function headToHead(results, rivals) {
  const vs = {};
  const add = (a, b, i) => { if (rivals.has(b)) ((vs[a] ??= {})[b] ??= [0, 0])[i]++; };
  for (const r of results) {
    if (!isContest(r)) continue;
    const ids = new Set(r.bidders.map((b) => b.bizno).filter(Boolean)), w = r.winner.bizno;
    if (!ids.has(w)) continue;
    for (const b of ids) if (b !== w) { add(w, b, 0); add(b, w, 1); }
  }
  return vs;
}

// 이력에 없던 사업의 사전규격도 같은 꼴로 바꾼다.
const specsAsBids = (specs) => specs.map((x) => ({ id: PRE + x.no, title: x.title, org: x.org, amount: x.amount, deadline: x.closeAt, award: x.award || '' }));

// fix(strategy, bids): 진행 중 공고와 똑같이 유찰 가능성을 보정한다(fail-bias.mjs)
export function buildTargetBrief(byBid, forecast, results, companies, shapes, fix) {
  const slim = (s) => ({
    ...(s.similar ? { similar: s.similar } : {}),
    ...(s.rivals ? { rivals: s.rivals.map(({ bizno, name, p, times, won, last }) => ({ bizno, name, p, times, won, ...(last != null ? { last } : {}) })) } : {}),
    ...(s.pricing ? { pricing: s.pricing } : {}),
    ...(s.fail ? { fail: s.fail } : {}),
  });
  const list = [...forecastAsBids(forecast.items, results), ...specsAsBids(forecast.specs || [])], early = buildStrategy(list, results, companies);
  fix?.(early, list);
  const soon = Object.fromEntries(Object.entries(early.byBid).map(([id, s]) => [id.slice(PRE.length), slim(s)]));
  const rivals = new Set([...Object.values(byBid), ...Object.values(soon)].flatMap((s) => (s.rivals || []).map((r) => r.bizno)));
  const vs = headToHead(results, rivals);
  for (const b of Object.keys(vs)) if (!shapes[b]) delete vs[b]; // 추천이 나오는 회사만
  return { soon, vs };
}
