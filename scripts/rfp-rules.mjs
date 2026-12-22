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
