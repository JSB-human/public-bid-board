// 회사와 사업이 얼마나 가까운지 재는 식. 배우는 쪽(scripts/match.mjs)과 화면(strategy-ui.js)이 똑같이 쓴다.
const STOP = new Set(['용역', '사업', '구축', '운영', '유지관리', '유지보수', '고도화', '시스템', '통합', '위한', '기반', '서비스', '위탁', '관리', '지원', '개발', '개선', '기능개선', '통합유지관리', '통합유지보수', '정보시스템', '위탁운영', '긴급', '재공고', '및', '등', '년', '년도', '단가', '계약', '추진', '수립', '제작', '설치', '구매', '연간', '신규', '추가', '업무', '정보', '기능', '전산', '차세대', '상반기', '하반기',
  '공고', '입찰', '사전규격', '안내', '견적', '견적제출', '제출', '협상', '협상에', '의한', '수의', '수의계약', '수의시담', '소액수의', '제한경쟁', '일반경쟁', '장기계속', '연간단가', '구축을', '유지', '이상', '단계', '일원', '상동', '기타', '변경', '종합', '대표', '중규모', '중장기', '최신화', '활용', '활성화', '제공', '도입', '전면', '전환', '교체', '개편', '정보화']);
// 지역 이름은 하는 일이 아니다
const PLACE = /^(?:서울|부산|대구|인천|광주|대전|울산|세종|경기|강원|충북|충남|전북|전남|경북|경남|제주|충청[북남]|전라[북남]|경상[북남])(?:특별|광역|특별자치)?[시도]?$|^[가-힣]{2}[시군구]$|^(?:동대문|서대문|영등포|미추홀)구$|^(?:의정부|남양주|동두천|서귀포)시$/;
const TAIL = /(?:통합)?(?:유지관리|유지보수|고도화|시스템|용역|사업|구축|운영|서비스|관리)$/;

// 제목에서 뜻이 있는 낱말만 남긴다. '홈페이지유지관리'처럼 붙여 쓴 것은 흔한 꼬리를 뗀다.
export function titleWords(title) {
  const out = new Set();
  for (let w of String(title || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').replace(/\b\d+(?:년도?|차|월|단계)?\b/g, ' ').split(/\s+/)) {
    for (let i = 0; i < 3 && !STOP.has(w) && TAIL.test(w); i++) w = w.replace(TAIL, '');
    if (w.length >= 2 && !STOP.has(w) && !PLACE.test(w) && !/^\d/.test(w)) out.add(w);
  }
  return out;
}
// 평소 참여하던 규모(로그 평균 lm, n번)보다 얼마나 큰 사업인가. 이력이 적으면 0 쪽으로 당긴다.
// 수주 가능성에 넣으니 시험한 네 구간 모두 오차가 줄었다(0.4135 → 0.4113, 2026-12-23). 큰 사업일수록 덜 땄다.
export function sizeGap(amount, lm, n) {
  if (!(amount > 0) || !(n > 0) || lm == null) return 0;
  return (Math.max(-2.1, Math.min(2.8, Math.log(amount) - lm)) * n) / (n + 2);
}
export const flatTitle = (title) => String(title || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');

export const MATCH_FEATURES = ['bias', 'word', 'wordNone', 'org', 'orgWon', 'kind', 'amount', 'amountNa', 'region', 'mine', 'joined'];
// c: { words: {낱말: 무게}, orgs: {기관: [참여, 수주]}, kinds: {분야: 비율}, amount: 보통 금액, region }
// x: { flat, org, kind, amount, incumbent, joined: 비슷한 지난 사업에 참여했던 업체 Set }
// joined 를 넣으니 20건 추천에 든 '실제로 딴 사업'이 43.8 → 45.9%로, 세 구간 모두에서 늘었다(2026-12-23).
export function matchVector(c, x) {
  let s = 0;
  for (const w in c.words) if (x.flat.includes(w)) s += c.words[w];
  const o = c.orgs[x.org] || [0, 0];
  const gap = c.amount && x.amount ? Math.min(3, Math.abs(Math.log(x.amount / c.amount))) : 0;
  const mine = !!x.incumbent && x.incumbent === c.bizno;
  return [1, Math.min(2, s), +(s === 0), Math.log(1 + o[0]), +(o[1] > 0), c.kinds[x.kind] || 0, gap, +!(c.amount && x.amount), +(!!c.region && x.org.includes(c.region)), +mine, +(!mine && !!x.joined?.has(c.bizno))];
}
export const matchScore = (w, v) => 1 / (1 + Math.exp(-v.reduce((a, q, i) => a + q * (w[i] || 0), 0))); // 새 항목을 아직 못 배운 옛 자료면 0으로 친다
// 줄 세우는 점수: 들어갈 만한 정도 × √수주 가능성(0~1).
// 하는 일이 겹치지 않으면(같은 기관이라는 이유뿐이면) 절반만 치고, 조금 겹치면 그만큼만 올린다. 과거 시험에서 적중률은 거의 그대로고 엉뚱한 추천이 3분의 1쯤 줄었다.
export const targetRank = (w, v, chance) => matchScore(w, v) * Math.sqrt(chance) * (0.5 + 0.5 * Math.min(1, v[1] / 0.2));

// 새로 뜬 추천 알림. rec = { seen: {공고번호: 마지막으로 목록에 있던 날}, fresh: {공고번호: 처음 보여 준 시각} }
// openIds: 지금 열려 있는 공고 전부, picks: 그중 추천에 드는 공고. 추천 순위만 바뀐 공고는 새것으로 치지 않는다.
const DAY = 86400e3;
// 처음 고른 회사(rec 없음)는 알릴 것이 없다. 한 번 보여 준 것은 하루 동안 더 보여 준다.
export function newPicks(rec, picks, now) {
  if (!rec) return { unseen: [], shown: [] };
  const unseen = picks.filter((id) => !(id in rec.seen));
  return { unseen, shown: picks.filter((id) => !(id in rec.seen) || now - rec.fresh[id] < DAY) };
}
// view=false(화면을 열지 않음)면 처음 한 번 기준만 잡고 그 뒤로는 그대로 둔다.
export function markPicks(rec, openIds, unseen, now, view) {
  if (rec && !view) return rec;
  const seen = {}, fresh = {};
  // 잠깐 목록에서 빠졌다 돌아온 공고를 새것으로 알리지 않게 60일은 기억한다
  for (const [id, at] of Object.entries(rec?.seen || {})) if (now - at < 60 * DAY) seen[id] = at;
  for (const id of openIds) seen[id] = now;
  for (const [id, at] of Object.entries(rec?.fresh || {})) if (now - at < DAY) fresh[id] = at;
  for (const id of unseen) fresh[id] = now;
  return { seen, fresh };
}

// ---------- 참가할 수 없는 사업 ----------
// 과거 참여로 확인(2026-12-23): 지역 제한 공고에 다른 지역 업체가 들어온 것은 4,212건 중 70건(1.7%),
// 필요한 업종이 하나도 없는 회사가 들어온 것은 945건 중 0건. 공동수급이어도 지역 제한은 구성원 모두에게 걸린다.
const LICENSE_CODE = { '소프트웨어사업자': '1468', '소프트웨어사업자(패키지)': '1426', '소프트웨어사업자(디지털콘텐츠)': '1469', '소프트웨어사업자(데이터베이스)': '1470', '정보통신공사업': '0036' };
export const licenseCodesOf = (names) => (names || []).map((n) => LICENSE_CODE[n]).filter(Boolean);
// me: {region, codes, size} · need: {regions, codes, size, noLarge, noMid}. 모르는 것은 막지 않는다. 막히면 까닭을, 아니면 '' 를 돌려준다.
export function cannotJoin(me, need) {
  if (me.region && need.regions?.length && !need.regions.includes(me.region)) return `${need.regions.join('·')} 업체만 참가 (우리 회사 ${me.region})`;
  if (me.codes?.length && need.codes?.length && !need.codes.some((c) => me.codes.includes(c))) return `필요한 업종 미등록 (${need.codes.map((c) => Object.keys(LICENSE_CODE).find((k) => LICENSE_CODE[k] === c) || c).join('·')})`;
  if (me.size === 'large' && (need.size || need.noLarge)) return '대기업 참여 제한';
  if (me.size === 'midsize' && (need.size || need.noMid)) return '중견기업 참여 제한';
  if (me.size === 'medium' && need.size?.startsWith('소기업')) return '소기업·소상공인만 참가';
  return '';
}
