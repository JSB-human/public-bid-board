// 공동수급 후보의 근거. 화면(strategy-ui.js)과 과거 시험(scripts/mates.mjs)이 똑같이 쓴다.
// c = { partner: 우리와 공동계약한 적, member/lead/joined: 비슷한 지난 사업의 공동수급 구성원/수주사/참여사, org: 이 기관 참여 }
export function mateTier(c) {
  const same = c.member || c.lead || c.joined;
  if (c.partner && same) return 'both';
  if (c.member) return 'member';
  if (c.partner && c.org) return 'partnerOrg';
  if (c.lead) return 'lead';
  return c.partner ? 'partner' : c.joined ? 'joined' : c.org ? 'org' : '';
}
export const MATE_LABEL = {
  both: '우리와 공동계약 · 이 사업도 참여', member: '이 사업의 지난 공동수급 구성원', partnerOrg: '우리와 공동계약 · 이 기관 참여', lead: '이 사업의 지난 수행사',
};
export const MATE_MIN = 5; // 실제로 함께한 비율(%)이 이보다 낮은 근거는 추천하지 않는다
