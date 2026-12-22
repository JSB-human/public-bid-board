// 제안요청서·공고문 글자에서 참가 조건을 가려내는 규칙. 잘못 읽으면 참가할 수 있는 회사를 막으므로 따로 두고 시험한다.
const DOT = String.raw`[·ㆍ・･∙•‧․⋅,]`;

// 기업 규모 제한. '중·소기업·소상공인 확인서'는 중기업도 되는 조건이다(가운뎃점 뒤의 '소기업'만 읽으면 안 된다).
const NOT_MID = String.raw`(?<!중\s*${DOT}?\s*)(?<!중기업\s*(?:${DOT}|및|또는)?\s*)`;
const SMALL_ELIGIBLE = new RegExp(`${NOT_MID}소기업\\s*(?:또는|이나|${DOT}|및)\\s*(?:[「｢][^」｣]{0,40}[」｣][^.。]{0,30}?)?소상공인\\s*(?:으로서|에\\s*해당|만\\s*(?:참가|입찰))`);
const SMALL_CERT = new RegExp(`${NOT_MID}소기업\\s*(?:${DOT}|및|또는)?\\s*소상공인\\s*확인서`);
const MID_CERT = new RegExp(`중\\s*${DOT}?\\s*소기업\\s*(?:${DOT}|및|또는)?\\s*소상공인\\s*확인서|중기업\\s*${DOT}\\s*소기업`);
const MID_LEAD = new RegExp(`중\\s*${DOT}?\\s*소기업(?:자)?\\s*(?:또는|및|이나|${DOT})`);
const MID_ELIGIBLE = /중\s*[·ㆍ・･∙•‧․⋅,]?\s*소기업(?:자)?\s*(?:또는|및|이나)\s*[「『｢]?\s*소상공인|중소기업자\s*간\s*경쟁|중소기업기본법[^.。]{0,40}?중소기업자/;
export function companySize(flat) {
  const small = SMALL_ELIGIBLE.exec(flat);
  // '…에 따른 중소기업자 및 「소상공인기본법」에 따른 소기업 또는 소상공인으로서' 처럼 바로 앞에 중소기업이 나오면 중기업도 된다.
  if (small && !MID_LEAD.test(flat.slice(Math.max(0, small.index - 200), small.index + small[0].length))) return '소기업·소상공인';
  if (small) return '중소기업·소상공인';
  if (MID_CERT.test(flat)) return '중소기업·소상공인';
  if (SMALL_CERT.test(flat)) return '소기업·소상공인';
  if (MID_ELIGIBLE.test(flat)) return '중소기업·소상공인';
  return null;
}

// 하도급. '재하도급·다시 하도급·일괄(전부) 하도급 금지'는 하도급 금지가 아니다.
const NOT_RE = String.raw`(?<!재\s*|재\)\s*|다시\s*|일괄\s*|전부\s*|전부를\s*|전체\s*|불법\s*|부당\s*)`;
const SUB_BAN = [
  new RegExp(`${NOT_RE}하도급\\s*(?:허용|가능|승인)?\\s*(?:여부)?\\s*[:：]\\s*(?:불허|불가|금지|허용\\s*(?:안|하지))`),
  new RegExp(`${NOT_RE}하도급\\s*(?:계약)?(?:은|을|를|이|도)?\\s*(?:일체|일절|절대)?\\s*(?:불허(?!가)|불가(?!피)|금지|허용하지\\s*(?:않|아니))(?![^.。]{0,20}(?:경우|사유|위반))[^.。]{0,20}[.。]?(?!\\s*(?:다만|단,|\\(단))`),
];
const SUB_OK = new RegExp(`${NOT_RE}하도급\\s*(?:여부)?\\s*[:：]?\\s*(?:허용(?!하지)|가능(?!\\s*여부))`);
const SUB_APPROVAL = /하도급[^.。]{0,40}?(?:할\s*수\s*없|사전\s*(?:에\s*)?(?:서면\s*)?승인|승인을\s*(?:받|얻)|승인\s*(?:후|신청|요청)|계획서(?:를)?\s*제출)|하도급[^.。]{0,60}?100분의\s*50/;
export function subcontract(flat) {
  if (SUB_BAN.some((re) => re.test(flat))) return '불가';
  if (SUB_APPROVAL.test(flat)) return '사전승인';
  if (SUB_OK.test(flat)) return '가능';
  return null;
}

// 대기업·중견기업 참여 제한. mid 는 중견기업도 막는 공고.
const BIG_BAN = String.raw`(?:(?:참여|참가)(?:가|를|는)?\s*(?:제한|불가|제외|할\s*수\s*없)|입찰\s*대상\s*제한|사업금액의\s*하한)`;
const LARGE = new RegExp(`대기업[^.。]{0,60}?${BIG_BAN}`);
const MID = new RegExp(`(?:대기업\\s*(?:및|과|[·ㆍ,/]|또는)\\s*중견\\s*기업|중견\\s*기업\\s*(?:및|과|[·ㆍ,/]|또는)\\s*대기업)[^.。]{0,60}?${BIG_BAN}`);
export function bigFirms(flat) {
  const mid = MID.test(flat);
  return { large: mid || LARGE.test(flat), mid };
}

// 공동수급. 구성원 변경·중복 결성 금지는 공동수급 금지가 아니다.
const JOINT_BAN = [
  /공동\s*(?:수급|계약|도급)(?:\s*체)?\s*(?:방식|여부|구성)?\s*(?:\([^)]{0,20}\))?\s*(?:[:：]|은|는|을|를|이)?\s*(?:불허(?!가)|불가(?!피|\s*시)|허용하지\s*(?:않|아니)(?!는\s*경우)|허용\s*안)/,
  /공동\s*(?:수급|계약|도급)\s*(?:및|과|[·ㆍ,])\s*하도급\s*(?:은|을|이)?\s*(?:불허(?!가)|불가(?!피)|허용하지\s*(?:않|아니))/,
];
const JOINT_OK = /공동\s*(?:수급|계약|도급|이행)(?:\s*체)?\s*(?:방식)?(?:의\s*공동수급)?\s*(?:\([^)]{0,20}\))?\s*(?:[:：]|은|을|이|를)?\s*(?:허용(?!하지|\s*안)|가능(?!\s*여부))/;
export function jointRule(flat) {
  if (JOINT_BAN.some((re) => re.test(flat)) && !JOINT_OK.test(flat)) return '불가';
  const parts = [];
  const m = /공동\s*수급체[^.。]{0,45}?(\d{1,2})\s*(?:개\s*사|개\s*업체|인|개)\s*(?:이내|이하)/.exec(flat);
  if (m && Number(m[1]) >= 2 && Number(m[1]) <= 10) parts.push(`${m[1]}개사 이내`);
  const s = /최소\s*(?:지분율|지분|참여\s*비율|출자\s*비율)[^.。]{0,16}?(\d{1,2})\s*%/.exec(flat);
  if (s && Number(s[1]) >= 5 && Number(s[1]) <= 50) parts.push(`최소 ${s[1]}%`);
  return parts.join(' · ') || null;
}

// PM 등급. 빈 서식의 '□특급 □고급 □중급'과 '특급 명 고급 명' 표는 요건이 아니다.
export function pmGrade(flat) {
  for (const m of flat.matchAll(/(?:사업\s*책임자|사업\s*관리자|(?<![A-Za-z])PM(?![A-Za-z]))[^.。]{0,60}?(특급|고급|중급)/g)) {
    const around = m[0].slice(-14) + flat.slice(m.index + m[0].length, m.index + m[0].length + 24);
    if (/[□■☐▢]/.test(around) || /특급[^가-힣]{0,4}(?:명\s*)?[^가-힣]{0,4}(?:책\s*임\s*)?.{0,6}고급/.test(around)) continue;
    return m[1];
  }
  return null;
}

// 상주 인원. '비상주 1명'이나 '상주인력 중 1명을 보안책임자로'는 상주 인원이 아니다.
export function onsiteCount(flat) {
  const m = /(?<!비\s*)상주\s*(?:인력|인원)(?!\s*중)(?:[^.。/중]|중급){0,34}?(?<![-~\d.])(\d{1,2})\s*(?:명|인)(?![가-힣]{0,2}분)(?!\s*(?:당|이내))/.exec(flat);
  const n = m ? Number(m[1]) : 0;
  return n >= 1 && n <= 50 ? n : null;
}

// '정량적 평가점수(20점)', '정량적 평가항목 및 배점한도(5점)' 같은 합계 표기. 한 줄 안에서만 본다.
export function quantScore(line) {
  const m = /정량(?:적)?\s*(?:기술능력\s*)?(?:평가|지표)?\s*(?:점수|항목|지표|기준|세부기준|의\s*평가\s*기준)?(?:\s*및\s*배점\s*(?:한도)?)?\s*[:：]?\s*[(\[（]\s*(?:총\s*)?(\d{1,2})\s*점\s*[)\]）]/.exec(line)
    || /정량(?:적)?\s*(?:평가|배점)?[^\d]{0,24}소\s*계\s*[(:]?\s*(\d{1,2})(?!\d)/.exec(line);
  const v = m ? Number(m[1]) : 0;
  return v >= 5 && v <= 40 && v % 5 === 0 ? v : null;
}
