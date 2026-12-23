// 제안요청서·공고문 글자에서 참가 조건을 가려내는 규칙. 잘못 읽으면 참가할 수 있는 회사를 막으므로 따로 두고 시험한다.
const DOT = String.raw`[·ㆍ・･∙•‧․⋅,]`;

// 기업 규모 제한. '중·소기업·소상공인 확인서'는 중기업도 되는 조건이다(가운뎃점 뒤의 '소기업'만 읽으면 안 된다).
const NOT_MID = String.raw`(?<!중\s*(?:${DOT}|\.)?\s*)(?<!중기업\s*(?:${DOT}|및|또는)?\s*)`;
const SMALL_ELIGIBLE = new RegExp(`${NOT_MID}소기업\\s*(?:또는|이나|${DOT}|및)\\s*(?:[「｢][^」｣]{0,40}[」｣][^.。]{0,30}?)?소상공인\\s*(?:으로서|에\\s*해당|만\\s*(?:참가|입찰))`);
const SMALL_CERT = new RegExp(`${NOT_MID}소기업\\s*(?:${DOT}|및|또는)?\\s*소상공인\\s*확인서`);
const MID_CERT = new RegExp(`중\\s*(?:${DOT}|\\.)?\\s*소기업\\s*(?:${DOT}|및|또는)?\\s*소상공인\\s*확인서|중기업\\s*${DOT}\\s*소기업`);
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
const ONSITE = [
  /(?<!비\s*)상주\s*(?:인력|인원)(?!\s*중)(?:[^.。/중]|중급){0,34}?(?<![-~\d.])(\d{1,2})\s*(?:명|인(?!력))(?![가-힣]{0,2}분)(?!\s*(?:당|이내))/,
  // '유지관리요원(상주 2명', '상주(센터 상주) 1명', '상주관제 요원(1명', '전문요원 상주(1명 이상)'
  /(?<!비\s*)상주\s*(?:관제\s*)?(?:요원|근무자?|지원)?\s*(?:\([^)\d]{0,12}\)\s*)?[(:：]?\s*(?:총\s*)?(\d{1,2})\s*(?:명|인(?!력))(?![가-힣]{0,2}분)(?!\s*(?:당|이내|은|는|중))/,
  // '운영인력 5명이상 상주', '유지관리인력 최소 1인 이상 상주'
  /(?:인력|요원|개발자|엔지니어|기술자|관리자)\s*(?:은|는|을)?\s*(?:최소\s*)?(\d{1,2})\s*(?:명|인(?!력))\s*(?:이상)?\s*(?:을|이)?\s*상주/,
];
export function onsiteCount(flat) {
  for (const re of ONSITE) {
    const m = re.exec(flat);
    const n = m ? Number(m[1]) : 0;
    if (n >= 1 && n <= 50) return n;
  }
  return null;
}

// '정량적 평가점수(20점)', '정량적 평가항목 및 배점한도(5점)' 같은 합계 표기. 한 줄 안에서만 본다.
export function quantScore(line) {
  const m = /정량(?:적)?\s*(?:기술능력\s*)?(?:평가|지표)?\s*(?:점수|항목|지표|기준|세부기준|의\s*평가\s*기준)?(?:\s*및\s*배점\s*(?:한도)?)?\s*[:：]?\s*[(\[（]\s*(?:총\s*)?(\d{1,2})\s*점\s*[)\]）]/.exec(line)
    || /정량(?:적)?\s*(?:평가|배점)?[^\d]{0,24}소\s*계\s*[(:]?\s*(\d{1,2})(?!\d)/.exec(line);
  const v = m ? Number(m[1]) : 0;
  return v >= 5 && v <= 40 && v % 5 === 0 ? v : null;
}

// 본점(주된 영업소) 소재지 제한. 한 문장 안에서 '본점·주된 영업소·사업장'과 '지역 + 에 소재한·둔·있는 업체'를 함께 찾는다.
const SIDO = [
  ['서울', '서울(?:특별시|시)?'], ['부산', '부산(?:광역시|시)?'], ['대구', '대구(?:광역시|시)?'], ['인천', '인천(?:광역시|시)?'],
  ['광주', '광주(?:광역시)'], ['대전', '대전(?:광역시|시)?'], ['울산', '울산(?:광역시|시)?'], ['세종', '세종(?:특별자치시|시)?'],
  ['경기', '경기도?'], ['강원', '강원(?:특별자치도|도)?'], ['충북', '충청북도|충북'], ['충남', '충청남도|충남'],
  ['전북', '전북특별자치도|전라북도|전북'], ['전남', '전라남도|전남'], ['경북', '경상북도|경북'], ['경남', '경상남도|경남'], ['제주', '제주(?:특별자치도|도)?'],
];
const ONE = SIDO.map(([, p]) => p).join('|');
const Q = String.raw`[\s"'‘’“”′＇｢｣「」]*`;
const LIST = String.raw`((?:수도권\s*\(\s*)?(?:${ONE})(?:${Q}(?:,|및|또는|[·ㆍ/])${Q}(?:${ONE}))*(?:\s*\))?)`;
const SEAT = String.raw`(?:본점|본사|주된\s*(?:영업소|사무소|사업장)|주사무소|사업장)`;
const TAIL = String.raw`${Q}(?:지역)?${Q}(?:관?내)?${Q}(?:에)?\s*(?:계속\s*)?(?:소재\s*(?:해야|하여야)|(?:소재(?:하는|한|하고)|있는|둔|두고|위치한|인)\s*[^.。]{0,14}?(?:업체|자(?![가-힣])|자이|자로|사업자|법인|기업))`;
const REGION_LIMIT = new RegExp(`${SEAT}[^.。]{0,170}?(?:가|이|를|을|로|현재|계속|\\)|기준으로)${Q}(?:계속\\s*)?${LIST}${TAIL}`, 'g');
export function regionLimit(flat) {
  const found = [];
  let evidence = '';
  for (const m of flat.matchAll(REGION_LIMIT)) {
    const near = flat.slice(Math.max(0, m.index - 40), m.index + m[0].length + 10);
    if (/공동\s*수급|구성원|분담|지분|가점|우대/.test(near)) continue;
    for (const [name, p] of SIDO) if (new RegExp(p).test(m[1]) && !found.includes(name)) found.push(name);
    if (!evidence) evidence = m[0].length <= 120 ? m[0] : `…${m[0].slice(-110)}`;
  }
  return { regions: found, evidence };
}

// 사업기간. 뒤에 붙은 계약서 빈칸('20 년 월 일 ~ 년 월 일')을 건너뛰고 실제 날짜가 있는 첫 표기를 쓴다.
const YMD = String.raw`(?:[‘’'′]?\s*\d{2,4}\s*[.년]?\s*\d{1,2}\s*[.월]\s*(?:\d{1,2}\s*[.일]?)?)`;
const FROM = String.raw`(?:${YMD}|계약\s*(?:체결)?\s*일|착수일)`;
const LABEL = String.raw`(?:용역|사업|과업|계약|수행|위탁)\s*기\s*간\s*[:：•]?\s*`;
const RANGE = new RegExp(`${LABEL}(${FROM}\\s*(?:부터|로부터)?\\s*[~∼～〜-]?\\s*${YMD}(?:\\s*까지)?(?:\\s*\\([^)]{0,24}\\))?)`, 'g');
const TERM = new RegExp(`${LABEL}((?:계약\\s*(?:체결)?\\s*일|착수일)\\s*(?:로?부터)?\\s*(?:~\\s*)?\\d{1,4}\\s*(?:일|개월|년)(?:\\s*(?:이내|간))?)`, 'g');
export function projectPeriod(flat) {
  for (const re of [RANGE, TERM]) {
    for (const m of flat.matchAll(re)) {
      const v = m[1].replace(/\s+/g, ' ').trim();
      if (/20(?:2[4-9]|3\d)|[‘’'′]\s*(?:2[4-9]|3\d)|\d+\s*(?:일|개월|년)(?:\s*(?:이내|간))?$/.test(v)) return v;
    }
  }
  return '';
}

// 처음 찾은 기간 표기를 다듬고, 빈 서식·잘린 값이면 본문에서 다시 찾는다.
export function pickPeriod(first, flat) {
  const v = String(first || '').replace(/\s+/g, ' ')
    .replace(/\s*(?:제\s*\d+\s*조.*|[「｢*※].*|[①-⑳☐▮❍○◦●□■ㅇ〇,]+)$/u, '').trim();
  const ranged = /(?:20\d\d|[‘’'′`]\s*\d\d)[^~∼～〜]*(?:[~∼～〜]|부터|로부터)\s*\S*\d/.test(v) || /(?:계약|착수|효력)[^~∼～〜]*(?:[~∼～〜]|부터|후)\s*\S*\d.*\d/.test(v);
  const term = /\d\s*(?:일|개월|년)(?:\s*(?:이내|간|까지))?(?:\s*\([^)]*\))?$/.test(v) && !/^20\d\d\s*년$/.test(v);
  const blank = /년\s+월|[oO○]{1,2}\s*[년월일]|\.\s+\.\s|예시|\((?:또는)?$/.test(v);
  if (blank || !(ranged || term)) return projectPeriod(flat);
  return v.lastIndexOf('(') > v.lastIndexOf(')') ? `${v})` : v;
}

// 입찰 전 설명회에 꼭 가야 하는가. 제안서를 발표하는 '제안설명회'와는 다르다.
export function briefingRequired(flat) {
  return /(?:현장|사업|과업|제안\s*요청)\s*설명회[^.。]{0,55}?(?:(?:불참|미참[석가]|참[석가]하지\s*(?:않|아니))[^.。]{0,40}?(?:입찰[^.。]{0,12}(?:불가|제한|무효|없)|참가[^.。]{0,8}(?:불가|제한|없)|제출[^.。]{0,8}(?:불가|없))|필수\s*참석|반드시\s*참석|참석\s*필수)/.test(flat);
}

// 제안 발표에 빠지면 어떻게 되는가: 'out' 평가 제외, 'zero' 정성평가 0점, 'paper' 서면으로만 평가
export function presentationAbsent(flat) {
  const re = /(?:제안\s*(?:서\s*)?)?(?:설명회|평가회|발표회?|설명)[^.。]{0,45}?(?:불참|미참[석여가]|참[석여]하지\s*(?:않|아니|못))([^.。]{0,90})/g;
  let paper = false;
  for (const m of flat.matchAll(re)) {
    if (/평가\s*(?:대상)?\s*에서\s*제외|실격|포기하는\s*것으로|포기한\s*것으로/.test(m[1])) return 'out';
    if (/['‘’]?0['‘’]?\s*점/.test(m[1])) return 'zero';
    if (/서면|서류만|제안서만|제안서로만/.test(m[1])) paper = true;
  }
  return paper ? 'paper' : null;
}

// 소프트웨어사업자(1468)와 정보통신공사업(0036)을 함께 올린 공고에서 둘 다 필요한가('all'), 하나면 되는가('any').
const SW = String.raw`(?:소프트웨어\s*사업자?|1468)`;
const ICT = String.raw`(?:정보통신공사업(?!법)자?|0036)`;
const EITHER = new RegExp(`(?:${SW}[^。]{0,60}?(?:또는|이거나|혹은)[^。]{0,45}?${ICT}|${ICT}[^。]{0,60}?(?:또는|이거나|혹은)[^。]{0,45}?${SW}|(?:하나|어느\\s*하나|1개)\\s*(?:이상)?[^。]{0,40}?${SW}[^。]{0,70}?${ICT})`);
const BOTH = new RegExp(`(?:모두|각각|다음\\s*각\\s*호)[^。]{0,110}?(?:${SW}[^。]{0,140}?${ICT}|${ICT}[^。]{0,140}?${SW})|(?:${SW}[^。]{0,90}?${ICT}|${ICT}[^。]{0,90}?${SW})[^。]{0,40}?모두|(?:${SW}[^。]{0,40}?(?:및|과|와|이면서|[,+])[^。]{0,45}?${ICT}|${ICT}[^。]{0,40}?(?:및|과|와|이면서|[,+])[^。]{0,45}?${SW})`);
export function licenseNeed(flat) {
  // 업종코드나 근거 법이 함께 적힌 문장만 본다(실적표 서식의 '소프트웨어사업 또는 정보통신공사업'은 아니다).
  const either = EITHER.exec(flat);
  if (either && /1468|0036|공사업법/.test(flat.slice(either.index, either.index + either[0].length + 15)) && !/실적|협회/.test(either[0])) return 'any';
  return BOTH.test(flat) ? 'all' : null;
}

// 제안 발표 시간(분). '발표시간 40분(발표 20분, 질의응답 20분)'이면 질의응답을 뺀 20분.
export function presentMinutes(flat) {
  const ok = (m) => (m && Number(m[1]) >= 5 && Number(m[1]) <= 60 ? Number(m[1]) : null);
  return ok(/(?:발표|설명|PT)\s*(?:시간)?\s*[:：]?\s*(?:약\s*)?(\d{1,2})\s*분\s*(?:이내|내외)?\s*[,，/·및+)\s-]{0,4}(?:질의|질문|Q\s*&\s*A)/i.exec(flat))
    ?? ok(/(\d{1,2})\s*분\s*(?:이내|내외)?(?:의)?\s*(?:제안\s*)?발표\s*[,，/·및+\s]{0,4}(?:\d{1,2}\s*분\s*)?(?:이내|내외)?\s*(?:질의|질문|Q\s*&\s*A)/i.exec(flat))
    ?? ok(/(?:제안\s*)?(?:발표|설명)\s*(?:시간)?\s*[:：]?\s*(?:은|는)?\s*(?:제안사별|업체별|업체당|제안사당|제안업체당|제안업체별)?\s*(?:약|최대)?\s*(\d{1,2})\s*분/.exec(flat));
}

// 제안서 본문 분량(쪽). '100장'은 양면이라 200쪽으로 셈하고, 요약서·발표자료 분량은 세지 않는다.
export function proposalPages(flat) {
  const U = String.raw`(\d{2,3})\s*(쪽|페이지|면|매|장|page|p(?![a-z]))`;
  const pats = [
    new RegExp(`제안\\s*서\\s*(?:의\\s*)?본문[^.。]{0,40}?${U}`, 'gi'),
    new RegExp(`(?<!요약\\s?)제안\\s*서(?![^.。]{0,10}요약)[^.。]{0,60}?(?:총|전체|분량|이내|본문|는|은)?[^.。]{0,20}?${U}\\s*(?:\\([^)]{0,45}\\))?\\s*(?:이내|내외|이하|[,，]|로)`, 'gi'),
    new RegExp(`본문\\s*(?:내용|분량)?\\s*(?:\\([^)]{0,20}\\))?\\s*(?:은|는)?\\s*(?:가급적|양면으로)?\\s*${U}\\s*(?:\\([^)]{0,45}\\))?\\s*(?:이내|내외)`, 'gi'),
  ];
  for (const re of pats) {
    for (const m of flat.matchAll(re)) {
      if (/요약|발표\s*자료|첫\s*페이지/.test(m[0].replace(/\([^)]*\)/g, ''))) continue;
      const n = Number(m[1]);
      const both = /장|매/.test(m[2]) && /양면[^\d]*$/.test(m[0].slice(0, m[0].search(/\d{2,3}\s*(?:장|매)/)));
      const twin = /^\s*\(\s*(?:양면[^)\d]{0,8})?(\d{2,3})\s*(?:쪽|페이지|면)\s*\)/.exec(flat.slice(m.index + m[0].search(/\d{2,3}\s*(?:쪽|페이지|면|매|장|page|p)/i)).replace(/^\d{2,3}\s*\S{1,4}?(?=\s*\()/, ''));
      const v = twin && /장|매/.test(m[2]) ? Number(twin[1]) : both ? n * 2 : n;
      if (v >= 10 && v <= 500) return v;
    }
  }
  const last = /제안\s*서(?:는|의\s*분량은)\s*(?:A4\s*용지|가급적|A4)?\s*(\d{2,3})\s*(?:쪽|페이지|매)/.exec(flat);
  return last && Number(last[1]) <= 500 ? Number(last[1]) : null;
}

// PM 경력 요건(년). 'PM은 …에 5년 이상 경험', 'PM / 10년 이상'
export function pmYears(flat) {
  const re = /(?:사업\s*(?:책임자|관리자)|프로젝트\s*관리자|(?<![A-Za-z])PM(?![A-Za-z]))([^.。]{0,70}?)(\d{1,2})\s*년\s*(?:이상|차)/g;
  for (const m of flat.matchAll(re)) {
    const v = Number(m[2]);
    if (v < 2 || v > 30 || /최근|이내|\bPL\b|개발자|명\s|엔지니어|운영자|기술자\s*\d|팀원|응용|보안|실적/.test(m[1])) continue;
    if (/경력|경험|\/\s*$|수행/.test(m[1] + flat.slice(m.index + m[0].length, m.index + m[0].length + 22))) return v;
  }
  return null;
}

// 계약(낙찰자 결정) 방법. '계약방법 : …' 처럼 이름표가 붙은 자리만 믿고, 없으면 '협상에 의한 계약'이 여러 번 나올 때만 쓴다.
const METHOD_LABEL = /(?:계약|입찰|낙찰자?\s*(?:결정|선정)?|사업자\s*선정|업체\s*선정)\s*(?:체결\s*)?(?:및\s*(?:입찰|계약|낙찰자\s*결정)\s*|\(\s*(?:계약|입찰)\s*\)\s*)?방\s*(?:법|식)\s*[:：|)]?\s*([^。]{0,90})/g;
const METHODS = [['수의계약', /수의\s*(?:계약|시담)/], ['협상에 의한 계약', /협상에\s*의한\s*계약/], ['적격심사', /적격\s*심사/], ['2단계 입찰', /2\s*단계\s*(?:경쟁)?\s*입찰|규격\s*[·ㆍ]?\s*가격\s*(?:동시|분리)/], ['최저가 낙찰', /최저가/]];
export function contractMethod(flat) {
  for (const m of flat.matchAll(METHOD_LABEL)) {
    // '■ 제한경쟁 □ 수의계약' 서식에서 빈 칸에 붙은 것은 고르지 않은 것이다
    const said = m[1].replace(/[□☐▢]\s*[^□☐▢■☑▣]*/g, ' ');
    const hit = METHODS.map(([name, re]) => [name, said.search(re)]).filter(([, i]) => i >= 0).sort((a, b) => a[1] - b[1])[0];
    if (hit) return hit[0];
  }
  return (flat.match(/협상에\s*의한\s*계약/g) || []).length >= 2 ? '협상에 의한 계약' : null;
}

// 입찰 참가 업종: '업종코드 1468', '(1468)' 처럼 코드가 적힌 것만.
const LICENSE = { 1468: '소프트웨어사업자', 1426: '소프트웨어사업자(패키지)', 1469: '소프트웨어사업자(디지털콘텐츠)', 1470: '소프트웨어사업자(데이터베이스)', '0036': '정보통신공사업' };
export function licenseCodes(flat) {
  const out = [];
  for (const m of flat.matchAll(/(?:업종\s*코드|업종\s*번호|코드\s*번호|코드|사업자?|공사업자?)[^가-힣\d]{0,8}(1468|1426|1469|1470|0036)(?!\d)/g)) {
    const name = LICENSE[m[1]];
    if (!out.includes(name)) out.push(name);
  }
  return out;
}

// 기술 : 가격 배점. '기술능력평가(90점) 입찰가격평가(10점)', '기술평가 80%, 가격평가 20%'. 합이 100일 때만.
export function scoreSplit(flat) {
  const re = /기술\s*(?:능력)?\s*(?:평가)?\s*(?:점수|분야|비중|부문|비율)?(?:를|을|은|는)?\s*[:：(\[]?\s*(?:배점\s*)?(\d{2})\s*(?:점|%)?[^.。]{0,60}?가격\s*(?:평가)?\s*(?:점수|분야|비중|부문|비율)?(?:를|을|은|는)?\s*[:：(\[]?\s*(?:배점\s*)?(\d{2})\s*(?:점|%)?/g;
  for (const m of flat.matchAll(re)) if (Number(m[1]) + Number(m[2]) === 100 && Number(m[1]) >= 60) return [Number(m[1]), Number(m[2])];
  return null;
}
