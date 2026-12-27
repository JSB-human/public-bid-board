// 공고문·제안요청서 글에서 "무엇을 어떻게 내야 하는지"를 뽑는다: 제출 서류, 내는 방법, 제안서 마감, 발표, 문의 전화, 입찰보증금.
// 글에 적힌 것만 낸다. 헷갈리면 비워 두고 화면에서 원문을 보라고 한다.

// 서류 이름 사전. 앞에 있는 것부터 맞춰 보고, 한 줄에서 맞은 부분은 지워 겹쳐 세지 않는다. [열쇠, 규칙]
export const PAPERS = [
  ['joint', /공동\s*(?:수급|이행|도급)\s*(?:체\s*)?(?:표준\s*)?협정서|공동수급\s*(?:구성원|업체)[^,]{0,6}(?:서류|현황)/],
  ['applyreg', /(?:경쟁\s*)?입찰\s*참가\s*자격\s*등록증/],
  ['apply', /입찰\s*참가\s*(?:신청|등록)\s*(?:신청\s*)?서|입찰\s*등록\s*신청서|제안서\s*제출\s*신청서|제안\s*참가\s*신청서/],
  ['bondpay', /입찰\s*(?:이행\s*)?보증\s*(?:보험)?\s*(?:증권|증서|서)(?!약)|입찰\s*보증금\s*(?:또는|및|\/|,)\s*(?:이행\s*)?보증\s*(?:보험)?\s*(?:증권|증서|서)(?!약)/],
  ['bondnote', /입찰\s*보증금?[^,]{0,12}(?:지급|납부|면제)?\s*(?:각서|확약서)|보증금\s*지급\s*(?:각서|확약서)/],
  ['sealuse', /사용\s*인감\s*(?:계|신고서|확인서)/],
  ['seal', /(?:법인)?\s*인감\s*증명서?/],
  ['bizcert', /사업자\s*등록\s*(?:증명원?|증\s*명원?)/],
  ['biz', /사업자\s*등록증/],
  ['corp', /(?:법인)?\s*등기\s*(?:부\s*등본|사항\s*(?:전부\s*)?증명서|부)|법인\s*등기부?|등기부\s*등본/],
  ['direct', /직접\s*생산\s*(?:확인)?\s*(?:증명서|확인서|증명|증)/],
  ['sme', /(?:중\s*[·ㆍ・･‧∙•,]?\s*소기업|소기업|소상공인|중소기업)[^()\n]{0,22}\s*확인서/],
  ['swcert', /(?:소프트웨어|S\/?W)\s*사업자?\s*(?:일반\s*현황\s*(?:관리)?\s*)?(?:관리\s*)?(?:신고\s*)?(?:확인서?|신고필?증|등록증)|일반\s*현황\s*(?:관리)?\s*확인서/i],
  ['credit', /신용\s*평가\s*(?:등급)?\s*(?:확인서|서)|경영\s*상태\s*(?:확인서|평가)|신용\s*등급\s*(?:평가|확인)서?/],
  ['record', /(?:용역|사업)?\s*(?:수행|이행|납품|유사\s*사업)?\s*실적\s*(?:증명서|확인서|증명원|증빙)/],
  ['tax', /세금\s*(?:완납|납부|납세)\s*(?:증명서?|확인서)|(?:국세|지방세|4대\s*보험)[^,]{0,24}(?:,\s*(?:4대|건강)[^,]{0,18})?(?:완납|납세|납부)\s*(?:증명서?|확인서)|납세\s*증명서?|(?:국세|지방세)\s*완납/],
  ['insure', /4대\s*(?:사회)?\s*보험[^,\n]{0,24}(?:명부|확인서|증명서?|내역)|(?:건강|국민)\s*(?:보험|연금)[^,\n]{0,24}(?:명부|확인서|확인원|증명서?)/],
  ['proxy', /위임장/],
  ['employ', /재직\s*증명서/],
  ['idcard', /신분증/],
  ['pricebid', /가격\s*(?:입찰|제안)\s*서|입찰\s*가격\s*제안서/],
  ['cost', /(?:산출|견적|비용|금액|소요\s*예산|가격)\s*(?:산출)?\s*(?:내역|명세|근거)\s*서?|견적서/],
  ['clean', /청렴[^,\n]{0,20}(?:서약서|이행각서|각서|서약)/],
  ['secure', /(?:보안|비밀\s*유지|정보\s*보호)[^,\n]{0,12}(?:서약서|각서|확약서)/],
  ['privacy', /개인\s*정보[^,\n]{0,24}(?:동의서|위탁)/],
  ['subcon', /하도급[^,\n]{0,20}(?:계획서|확인서|신청서|승인)/],
  ['pledge', /(?:서약서|확약서|각서)/],
  ['qualp', /정성\s*(?:적)?\s*(?:평가)?\s*(?:제안서|제안\s*서)|기술\s*제안서|정성\s*제안/],
  ['quantp', /정량\s*(?:적)?\s*(?:평가)?\s*(?:제안서|평가표|자료)|정량\s*제안|자가\s*(?:평가|진단|채점)\s*표/],
  ['summary', /(?:제안\s*)?요약\s*(?:서|본|자료)/],
  ['deck', /(?:제안\s*)?(?:발표|설명)\s*(?:용)?\s*(?:자료|서류|PT)|프[리레]젠테이션\s*자료|발표본/],
  ['proposal', /제안서/],
  ['people', /(?:기술\s*(?:인력|자)|투입\s*인력|참여\s*인력|인력)[^,\n]{0,16}(?:경력|자격|보유|현황|이력|증빙|확인)[^,\n]{0,10}/],
  ['usb', /USB|CD(?![A-Za-z])/],
];
// 이 서류가 정말 '낼 것'으로 적힌 줄인가: 표나 목록의 한 줄이어야 한다. 긴 설명 문장은 뺀다.
const COUNT = /\d+\s*(?:부|식|통|개|매|권|본|SET)(?![가-힣])|각\s*\d*\s*(?:부|식)|원본|사본|별지|서식|붙임|해당\s*(?:시|자|업체)|\.(?:pdf|hwp)/i;
const SENTENCE = /(?:니다|하여야|해야|바랍|시오|경우에는|간주|무효|처리(?:함|됨)|불가|않|아니|없음?을|으로\s*한다|한다\.?$|때에는|참조\s*바)/;
// 시작하는 제목. 조건이 붙은 곁가지 목록(특별법인, 조합, 설명회, 계약 때 낼 것)은 뺀다.
const HEAD = /(?:제출|구비|필요)\s*(?:할\s*)?서류|서류\s*(?:제출\s*)?목록|제출\s*(?:목록|물\s*(?:목록|내역)|도서)|제안서\s*등?\s*제출\s*(?:내역|목록)/;
const SIDE = /특별법인|조합|설명회|계약\s*(?:체결\s*)?시|공동\s*(?:수급|도급)[^,]{0,8}(?:인|의)?\s*경우|낙찰자\s*제출|협상\s*(?:적격|대상)자|대가|기성|착수|준공|완료\s*시|적격\s*심사|우선\s*협상/;
const STOP = /^(?:입찰\s*보증금|입찰의\s*무효|낙찰자?\s*(?:결정|선정)|협상\s*(?:대상|적격)|제안서?\s*(?:의\s*)?평가|평가\s*(?:방법|기준|항목)|청렴\s*계약\s*(?:이행)?$|예정\s*가격|개찰|기타\s*(?:사항|유의)|유의\s*사항|공동\s*(?:수급|계약)\s*(?:방법|사항)?$|계약\s*(?:체결|조건)|문의|제안서?\s*작성|착수|대가|작성\s*(?:요령|지침|방법))/;
const strip = (l) => l.replace(/^(?:[\s\-‐–·•‧❍○●◦〇ㅇ□■◇◆▶▷‣*※★☞➀-➓①-⑳❶-❿]|제?\d{1,2}(?:[-.]\d{1,2})*[.)\]]|\(?\d{1,2}\)|[가-하][.)]|\([가-하]\)|[ⅠⅡⅢⅣⅤⅥⅦⅧⅨⅩ]+\.?)+\s*/, '').trim();
const tidy = (s) => strip(s.replace(/\s+/g, ' ')).replace(/\s*[|│]\s*/g, ' ').trim();

export function papersIn(line) {
  let rest = line; const out = [];
  for (const [k, re] of PAPERS) { const m = rest.match(re); if (m) { out.push(k); if (k === 'tax' && /국세|지방세/.test(m[0]) && /(?:4대|건강|국민)\s*(?:보험|연금)/.test(m[0])) out.push('insure'); rest = rest.replace(new RegExp(re.source, re.flags.replace('g', '') + 'g'), ' '); } }
  return out;
}
// 서류 이야기가 아닌 줄: 기간·방법 안내, 나라장터 화면 설명
const NOTLIST = /^(?:제출|접수)\s*(?:기간|기한|방법|장소|일시|일정|처)|요구하는\s*제출\s*서류\s*일체|제출\s*일정|조견표\s*작성|진입\s*가능|바로가기|투찰\s*버튼|파일\s*첨부|문서\s*구분|문서구분|최종\s*제출|제출\s*(?:기한|기간|마감)|마감\s*(?:일시|전일|일까지)|평가\s*일시|참석\s*인원|사용이?\s*불허|갈음|대신|[·…‥.]{4,}\s*\d*$/;
// 목록이 아니라 제목인 줄('제안서 제출', '하도급 사전승인')
// 서류가 아니라 평가 기준·지침·주의 사항을 적은 줄
const TALK = /(?:평가|심사)\s*(?:항목|기준|세부|배점)|배점\s*기준|승인제|지침|유념|효력|보상|제출\s*자격|작성\s*시\s|업체에\s*한함|제출\s*시\s*함께/;
const TITLE = /(?:제출|접수|안내|작성|서식|참조|관련|승인|평가\)?|발표|방법|일정|온라인\s*제출\))$/;
const CORE = new Set(['proposal', 'qualp', 'quantp', 'applyreg', 'apply', 'pricebid', 'deck', 'summary']);
const AFTER = /착수|계약\s*(?:체결)?\s*(?:후|시)|준공|완료\s*(?:보고|시|후)|대가|기성|투입\s*(?:전|인력\s*변경)|낙찰\s*(?:후|업체|자는)|최종\s*낙찰|우선\s*협상|협상\s*시/;
// 서류 이름에 꼭 들어가는 글자. 없으면 사전을 다 맞춰 볼 필요가 없다
const PAPERISH = /[서증원본표류]|자료|내역|현황|인력|보험|인감|실적|제안|USB|CD|PT|위탁|납세|완납|승인|명부|납부/;
// 근거로 보여 줄 줄 고르기: 부수가 적힌 줄이 가장 낫고, 쪽 번호로 끝나는 목차 줄이 가장 못하다
const proof = (t) => (/\d+\s*(?:부|식|통|매)(?![가-힣])/.test(t) ? 2 : /\s\d{1,3}$/.test(t) ? 0 : 1);
// 글에서 서류 이름이 촘촘히 모인 곳을 찾는다. 제목이 제각각이라 '제출서류' 제목은 가산점으로만 쓴다.
export function paperList(text) {
  const L = text.split('\n').map((s) => s.replace(/\s+/g, ' ').trim()).filter(Boolean);
  const groups = []; let g = null, skip = -1, titled = -99, after = -99;
  for (let i = 0; i < L.length; i++) {
    if (L[i].length > 140) continue; // 긴 설명 문장은 목록이 아니다
    const l = tidy(L[i]), short = l.length < 70;
    if (short && HEAD.test(l) && SIDE.test(l)) { skip = i + 3; continue; }
    if (short && AFTER.test(l)) after = i;
    if (short && /(?:제출|구비)\s*서류|제안서\s*(?:등\s*)?(?:의\s*)?(?:제출|접수)|제출\s*목록|입찰\s*(?:참가)?\s*(?:등록|신청)/.test(l) && !AFTER.test(l)) titled = i;
    if (short && STOP.test(l) && !papersIn(l).some((k) => /^bond/.test(k))) { g = null; continue; } // '입찰보증금 또는 보증서'는 목록의 한 줄이다
    if (i <= skip || l.length > 110 || !PAPERISH.test(l) || TALK.test(l.replace(/\([^)]*\)/g, '')) || SIDE.test(l) || NOTLIST.test(l) || l.length > 110 || SENTENCE.test(l.replace(/\([^)]*\)/g, '')) || (l.length > 60 && !COUNT.test(l))) continue;
    const body = short && HEAD.test(l) ? l.split(/[:：]/).slice(1).join(':') || (COUNT.test(l) ? l.replace(HEAD, '') : '') : l; // '제출서류 • 참가신청서 1부'처럼 제목과 첫 서류가 한 줄인 표
    if (TITLE.test(body) && !COUNT.test(body)) continue;
    let ks = papersIn(body); if (!ks.length) continue;
    if (ks.includes('corp') && ks.includes('biz') && /개인\s*(?:사업자)?/.test(body)) ks = ks.filter((k) => k !== 'biz'); // '개인사업자는 사업자등록증'은 등기부 대신 내는 것
    if (!g || i - g.end > 14) groups.push(g = { at: i, end: i, got: new Map(), titled: i - titled <= 14, after: i - after <= 8 });
    if (i - titled <= 14) g.titled = true;
    g.end = i; const t = tidy(body).slice(0, 90); for (const k of ks) if (!g.got.has(k) || proof(t) > proof(g.got.get(k))) g.got.set(k, t);
  }
  const score = (x) => x.got.size + (x.titled ? 4 : 0) - (x.after ? 5 : 0);
  const best = groups.filter((x) => x.got.size >= 3 && [...x.got.keys()].some((k) => CORE.has(k)) && score(x) >= 6).sort((a, b) => score(b) - score(a) || a.at - b.at)[0];
  if (!best) return null;
  const has = (k) => best.got.has(k);
  if (has('qualp') || has('quantp')) best.got.delete('proposal'); // 정성·정량 제안서로 나눠 적었으면 '제안서'는 같은 말이다
  if (has('bizcert') && has('biz') && best.got.get('biz') === best.got.get('bizcert')) best.got.delete('biz');
  if (has('pledge') && [...best.got].some(([k, t]) => k !== 'pledge' && ['clean', 'secure', 'bondnote'].includes(k) && t === best.got.get('pledge'))) best.got.delete('pledge');
  return { papers: [...best.got].map(([k, t]) => ({ k, t })), at: best.at };
}

// ---------- 날짜·방법·문의 ----------
const WD = String.raw`(?:\(\s*[월화수목금토일][^)]{0,4}\)\s*)?`;
const DAY = String.raw`(?:(?:20)?(2\d)\s*(?:[.\-/]|년)\s*)?(\d{1,2})\s*(?:[.\-/]|월)\s*(\d{1,2})\s*(?:일|\.)?\s*,?\s*${WD},?\s*`;
const TIME = String.raw`(오전|오후|낮)?\s*(\d{1,2})\s*(?:[:：]\s*(\d{2})|시(?:\s*(\d{2})\s*분)?)`;
const p2 = (n) => String(n).padStart(2, '0');
const clock = (ap, h, mi) => { let H = +h; if (ap === '오후' && H < 12) H += 12; return H > 24 ? null : `${p2(H)}:${mi || '00'}`; };
// 글 한 줄에서 날짜·시각을 차례로 읽는다. '12. 28.(월) 14:00 ~ 17:00'의 뒤쪽 시각은 앞 날짜를 잇는다. near(공고 마감일)에서 너무 먼 날짜는 절 번호이거나 옛 날짜로 보고 버린다.
export function whenIn(line, near) {
  const base = Date.parse(near.slice(0, 10)), year = +near.slice(0, 4), out = [];
  const re = new RegExp(`${DAY}(?:${TIME})?|${TIME}`, 'g'); let day = null;
  // 점심시간 같은 제외 시간은 기한이 아니다
  const text = line.replace(/[(（][^)）]*(?:중식|점심|제외|휴게)[^)）]*[)）]/g, ' ').replace(/※\s*[^※]*(?:제외|점심|중식).*$/, '');
  for (const m of text.matchAll(re)) {
    if (m[2]) {
      const mo = +m[2], d = +m[3]; if (mo < 1 || mo > 12 || d < 1 || d > 31) { day = null; continue; }
      if (!m[1] && !/월|\([월화수목금토일]/.test(m[0])) { day = null; continue; } // 연도도 요일도 없는 숫자는 절 번호일 때가 많다
      const at = (m[1] ? [2000 + +m[1]] : [year, year - 1, year + 1]).map((y) => `${y}-${p2(mo)}-${p2(d)}`).filter((x) => Math.abs(Date.parse(x) - base) <= 45 * 864e5).sort((a, b) => Math.abs(Date.parse(a) - base) - Math.abs(Date.parse(b) - base))[0];
      day = at || null; if (!day) continue;
      const t = m[5] ? clock(m[4], m[5], m[6] || m[7]) : null; out.push(t ? `${day} ${t}` : day);
    } else if (day && m[9]) { const t = clock(m[8], m[9], m[10] || m[11]); if (t) out.push(`${day} ${t}`); }
  }
  return out.filter((x, i) => !(x.length === 10 && out[i + 1]?.startsWith(x))); // 날짜만 읽고 바로 뒤에서 시각까지 읽은 경우
}
const ONLINE = /나라장터|국가종합전자조달|온라인|G2B|e-?발주|전자조달/i;
const ADDRESS = /\d+\s*층|\d+\s*호(?!선)|(?:로|길)\s*\d+|청사|별관|본관|[가-힣]{2,}(?:과|팀|실|부|처|국|담당관)(?:\s|$|\)|,)/;
const VISIT = /직접\s*(?:방문|제출|접수)|방문\s*(?:하여|제출|접수)|인편/;
const NOMAIL = /우편[^.。]{0,24}(?:불가|인정하지|받지\s*않|접수하지|제외|안\s*됨|금지)|(?:우편|택배)[^.。]{0,30}(?:불허|않(?:음|습니다|는다))/;
// 특별법인·조합·협정서·낙찰 뒤 서류처럼 제안서가 아닌 것의 제출 안내
const OTHER = /특별법인|조합|협정서|낙찰자?\s*(?:결정|선정|업체|은|는)|개찰\s*후|외국업체|보증(?:금|서)|설명회|질의|계약\s*(?:서류|체결)|하도급/;
const NOTPAPER = /(?:개찰|평가|발표|심사|협상|질의|질문|설명회|공고)\s*(?:일시|일정|기간|장소|기한|일)|투찰|추첨/;
// 입찰 전에 따로 내는 참가 자격 확인 서류
const QUAL = /(?:참가\s*자격|실적|자격)\s*(?:확인|증빙|증명)\s*(?:서류|서)[^:：]{0,24}(?:제출|안내)|실적\s*증명서[^:：]{0,30}제출\s*안내/;
const priceOnly = (x) => /가격/.test(x) && !/제안서\s*(?:및|,|[·ㆍ/]|와|\()\s*가격|가격\s*(?:제안|입찰)?서?\s*(?:및|,|[·ㆍ/]|와)\s*(?:기술\s*)?제안서/.test(x);
// 한 줄에 여러 항목을 이어 적은 글을 항목별로 나눈다: '1) 일시 : … 2) 장소 : …'
// 제안서를 온라인으로 낸다고 바로 적은 줄이 있는가
const sure = (S) => S.some((x) => x.length < 220 && /제안서/.test(x) && /제출|접수|송신|등록/.test(x) && /나라장터|국가종합전자조달|온라인|G2B|e-?발주|전자\s*제출/i.test(x) && !/가격|않|협정서/.test(x));
const segments = (text) => text.split('\n').flatMap((x) => x.replace(/\s+/g, ' ').trim().split(/\s(?=(?:[ㆍ•◦○▶※]\s*[가-힣(])|(?:[가-하]\.|\d\))\s*[가-힣]{1,6}[^\d]{0,14}[:：])/)).map((x) => x.trim()).filter(Boolean);
const NOVISIT = /(?:직접\s*)?방문\s*(?:접수|제출)?[는은]?\s*(?:불가|금지)|직접\s*(?:방문\s*)?(?:제출|접수)[는은]?\s*(?:불가|금지)/;
// 제안서를 방문해서 낸다고 분명히 적은 줄. '방문 접수 불가', '방문제출 가능(사전협의)', 전자시스템 이야기는 아니다
const FIRM = /제출\s*방법[^:：]{0,12}[:：]\s*(?:직접\s*)?방문|제안서[^.。]{0,40}(?:직접\s*(?:방문\s*)?제출|방문\s*(?:제출|접수))|직접\s*방문\s*제출|방문\s*제출\s*\(?\s*※?\s*우편|방문\s*접수만/;
const isFirm = (x) => x.length < 200 && FIRM.test(x) && !ONLINE.test(x) && !NOVISIT.test(x) && !/전자시스템|방문\s*제출\s*가능|또는|혹은|보고서|유지\s*보수|장애/.test(x);
// 이메일이나 우편으로 받는 공고
const MAIL = /제안서[^.。]{0,60}(?:전자우편|이메일|e-?mail)[^.。]{0,14}(?:제출|접수)/i;
const isMail = (x) => x.length < 160 && MAIL.test(x) && !/불가|않|금지|요청|협정서|조합/.test(x);
export function submitWay(text, near, onsite = false) {
  const S = segments(text);
  // 바로 위 제목이 특별법인·협정서 같은 곁가지면 그 아래 '제출기한'도 곁가지 것이다
  const other = (i) => { if (OTHER.test(S[i])) return true; for (let j = i - 1; j >= Math.max(0, i - 4); j--) { const h = S[j]; if (h.length < 60 && !/[:：]|다\.?$/.test(h)) return !/제안서/.test(h) && (OTHER.test(h) || QUAL.test(h)); } return false; };
  // 유지보수 보고서 제출 같은 과업 이야기를 거른다: 가까이에 제안서나 입찰 이야기가 있어야 한다
  const bidTalk = (i) => S.slice(Math.max(0, i - 6), i + 7).some((x) => /제안서|입찰\s*(?:참가|등록|서)|가격\s*제안/.test(x));
  const noVisit = (x) => NOVISIT.test(x) || (ONLINE.test(x) && /제안서|서류/.test(x) && !/가격/.test(x)); // '방문 접수 불가', '온라인으로 내며 우편은 불가'
  const isVisit = (x) => VISIT.test(x) && !noVisit(x) && !/직접\s*제출\s*(?:하여야|또는)|외국|계약\s*(?:서류|체결)|팩스[^.]{0,30}(?:직접|방문)/.test(x);
  const seen = S.map((x, i) => (x.length < 200 && ((isVisit(x) && /제출|접수|등록/.test(x)) || (NOMAIL.test(x) && !noVisit(x) && /제출|접수|제안서/.test(x) && !/이메일\s*[(:（]|e-?mail\s*[(:]/i.test(x))) && !other(i) && bidTalk(i) ? i : -1)).filter((i) => i >= 0);
  const online = S.some((x) => /제안서|제출\s*서류|서류\s*제출|제출\s*방법|접수\s*방법/.test(x) && ONLINE.test(x) && !OTHER.test(x) && (noVisit(x) || !/않|불가|직접\s*(?:방문|제출)|등록/.test(x)));
  const firm = S.some((x, i) => isFirm(x) && !other(i));
  const post = !firm && S.find((x, i) => isMail(x) && !other(i));
  if (post && !onsite) return { way: 'mail', ...(/우편/.test(post.replace(/전자우편/g, '')) ? { post: true } : {}) };
  if (!seen.length && !onsite) return online ? { way: 'online', ...(sure(S) ? { sure: true } : {}) } : null;
  const close = (i, n) => !seen.length || seen.some((k) => Math.abs(k - i) <= n);
  const found = [];
  S.forEach((x, i) => {
    const head = x.split(/[:：]|\s(?=(?:20)?2\d\s*[.년]\s*\d)/)[0];
    const label = head.length < 46 && /(?:제출|접수|등록|제안서|입찰)[^:：]{0,24}(?:기간|일\s*시|기한|마감|일정|접수|제출|방문\)?)|^\W*(?:[\d가-하]{1,2}[.)]\s*)?(?:일\s*시|기\s*간|기\s*한|마\s*감)\s*$/.test(head);
    if (!label || x.length > 220 || other(i) || (NOTPAPER.test(head) && !/접수|제출/.test(head)) || priceOnly(x) || /전자\s*(?:입찰서|투찰)|[(（]\s*전자\s*[)）]|개시|시작|교부|열람/.test(head) || !close(i, 8)) return;
    const w = whenIn(x, near); if (!w.length) return;
    const timed = w.filter((d) => d.length > 10), lab = /제안서|서류|접수/.test(x) ? 2 : 0;
    found.push({ i, w, timed, s: lab + (timed.length > 1 ? 2 : timed.length ? 1 : 0) + (isVisit(x) ? 2 : 0) + (seen.some((k) => Math.abs(k - i) <= 3) ? 1 : 0) });
  });
  const best = found.sort((x, y) => y.s - x.s || x.i - y.i)[0];
  // 온라인으로 낸다고 분명히 적혀 있고 방문 기한이 따로 없으면 온라인으로 본다(인쇄본을 더 내는 경우 등)
  if (online && !best && !firm && !onsite) return { way: 'online', ...(sure(S) ? { sure: true } : {}) };
  const anchors = [...(best ? [best.i] : []), ...seen];
  let place = '';
  for (const n of [3, 7]) { for (const k of anchors) { for (let d = 0; d <= n && !place; d++) for (const j of [k + d, k - d]) {
    const x = S[j]; if (!x || place || x.length > 170 || OTHER.test(x) || /개찰|평가\s*장소|발표\s*장소|추첨/.test(x)) continue;
    const m = x.match(/(?:(?:제출|접수|등록)\s*(?:장소|처)(?!리)|장\s*소)[^:：]{0,20}[:：]\s*(.+)$/); if (!m || (ONLINE.test(m[1]) && !ADDRESS.test(m[1])) || /별도|추후|동일|참조|안내|참고|통보|의함|따름/.test(m[1])) continue;
    place = m[1];
  } if (place) break; } if (place) break; }
  place = place.replace(/\s*[(（]?\s*담당(?!관).*$/, '').replace(/\s+[가-힣]{2,4}\s*(?:주무관|행정원|선생님?|과장|차장|대리|팀장|연구원|사무관).*$/, '').replace(/\s*(?:[(（/,]\s*)?(?:☎|☏|T\s*[.)]|Tel|전화|담당자|문의|\d{2,3}\s*[-)]\s*\d{3,4}).*$/i, '').replace(/\s*[(（][^)）]*$/, '').replace(/[,.\s]+$/, '').trim().slice(0, 80);
  if (/^(?:구분|비고|제출방법|0{2}|[○O]{2})/.test(place) || place.length < 4) place = '';
  const all = seen.map((i) => S[i]).join(' ');
  if (!best && !place && !seen.length) return null;
  const out = { way: 'visit', ...(firm ? { firm: true } : {}) };
  if (place) out.place = place;
  if (best) { const t = best.timed.length ? best.timed : best.w; out.to = t.at(-1); if (t[0] !== t.at(-1)) out.from = t[0]; out.src = S[best.i].slice(0, 160); }
  if (NOMAIL.test(all)) out.noMail = true; else if (/우편/.test(all)) out.mail = true;
  return out;
}
const TEL = /(?<!\d)(?:0(?!505)\d{1,2}|1\d{3})\s*[-).]\s*\d{3,4}(?:\s*[-.]\s*\d{4})?/;
// 입찰 마감 전에 따로 내야 하는 참가 자격 서류(실적증명서 등)의 기한
export function earlyPapers(text, near) {
  const S = segments(text);
  for (let i = 0; i < S.length; i++) {
    if (S[i].length > 90 || !QUAL.test(S[i])) continue;
    for (let j = i; j <= i + 4 && j < S.length; j++) {
      if (!/(?:제출|접수)\s*(?:기한|기간|마감|일시)/.test(S[j])) continue;
      const to = whenIn(S[j], near).at(-1); if (!to) continue;
      const how = S.slice(i, i + 8).join(' ');
      return { to, ...(/이메일|전자우편|e-?mail/i.test(how) ? { by: 'email' } : /팩스/.test(how) ? { by: 'fax' } : /방문|직접/.test(how) ? { by: 'visit' } : {}) };
    }
  }
  return null;
}
const DEPT = /[가-힣A-Za-z0-9·]{2,14}(?:과|팀|실|처|부|국|센터|담당관|본부|단|사업소)(?=[\s,(:：)]|$)/;
// 문의 전화. 사람 이름은 싣지 않고 부서와 번호만 둔다.
export function askTels(text) {
  const out = [], seen = new Set();
  for (const raw of text.split('\n')) {
    const l = raw.replace(/\s+/g, ' ').trim();
    if (l.length > 240 || !/문의|담당/.test(l) || /콜센터|고객센터|신고|상담|팩스\s*[:：]?\s*0|교육|인증|보증보험/.test(l)) continue;
    for (const m of l.matchAll(new RegExp(TEL.source, 'g'))) {
      const t = m[0].replace(/\s/g, '').replace(/[).]/g, '-'); if (/^1[5-9]\d\d/.test(t) || t.length < 9 || seen.has(t)) continue;
      const before = l.slice(0, m.index); if (/(?:FAX|팩스|F\.)\s*[:：.)]?\s*$/i.test(before)) continue;
      const dept = before.match(new RegExp(DEPT.source, 'g'))?.filter((x) => !/^(?:사업|제안|입찰|계약|기타|수요|발주|담당|문의)?(?:부서|기관|내부|외부|일부|전부|여부|세부|본부)$|(?:문의|연락|제출|접수|수출|거래|근무)처$|결과$|효과$|성과$/.test(x)).at(-1);
      const what = /계약|입찰|공고/.test(before) && !/제안|과업|사업|기술|규격/.test(before) ? 'contract' : /제안|과업|사업|기술|규격|평가/.test(before) && !/계약|입찰\s*(?:공고|등록)/.test(before) ? 'task' : '';
      seen.add(t); out.push({ t, ...(dept ? { d: dept } : {}), ...(what ? { w: what } : {}) });
    }
    if (out.length >= 4) break;
  }
  return out.slice(0, 3);
}
// 제안서 발표: 언제, 누가
export function presentAt(text, near) {
  const L = text.split('\n').map((x) => x.replace(/\s+/g, ' ').trim()).filter(Boolean), out = {};
  for (const l of L) {
    if (l.length > 200 || out.at || !/일/.test(l) || !/평가|발표|설명/.test(l)) continue;
    if (/(?:제안서?\s*)?(?:평가|발표|설명)(?:회)?\s*(?:\([^)]*\)\s*)?(?:예정\s*)?(?:일시|일정|일자|일(?=\s*[:：]))/.test(l) && !/사업\s*설명회|현장\s*설명|제안\s*요청\s*설명/.test(l)) {
      const w = whenIn(l, near).filter((x) => x >= near.slice(0, 10)); if (w.length) out.at = w[0];
    }
  }
  if (L.some((l) => /발표|설명/.test(l) && /(?:발표|설명)[^.。]{0,60}(?:사업\s*(?:관리|책임|총괄)\s*(?:자|책임자)|PM)[^.。]{0,30}(?:직접|만|이어야|하여야|해야)|(?:사업\s*(?:관리|책임|총괄)\s*(?:자|책임자)|PM)[^.。]{0,30}(?:직접|반드시)[^.。]{0,20}(?:발표|설명)/i.test(l))) out.pm = true;
  return Object.keys(out).length ? out : null;
}
// 입찰보증금: 지급각서로 대신하는지(note) 돈이나 보증서를 내야 하는지(pay)
export function bidBond(flat) {
  const near = [...flat.matchAll(/입찰\s*보증금?[^。]{0,260}/g)].map((m) => m[0]).join(' ');
  if (!near) return null;
  if (/(?:납부|납입)[^.。]{0,20}면제|면제\s*(?:하|함|되)|지급\s*(?:각서|확약)[^.。]{0,60}(?:갈음|대신|대체|제출)|입찰서로\s*(?:갈음|대신)/.test(near)) return 'note';
  if (/보증\s*보험\s*증권|보증서|현금|100분의\s*(?:5|2\.5)|5\s*%|5\s*\/\s*100/.test(near) && /납부|제출/.test(near)) return 'pay';
  return null;
}
// 공고 하나. parts: 공고문·제안요청서 글 묶음, near: 입찰 마감(없으면 개찰) 일시
// onsite: 나라장터에 '직찰'로 올라온 공고. again: 재공고(제안요청서의 날짜는 지난 공고 것일 수 있어 쓰지 않는다)
// 하도급 계획서는 목록에 없고 "제출하여야 한다"는 문장으로만 적힌 공고가 많다. 입찰할 때 내라고 적은 문장만 쓴다.
//   { t, always }  always: 맡길 일이 없어도 '계획 없음'으로 써서 내라는 공고
export function subPlan(text) {
  const L = text.split('\n').map((s) => s.replace(/\s+/g, ' ').trim()).filter(Boolean); let hit = null, later = false;
  // "하도급이 없는 경우에도 '없음'으로 표시하여 제출". PDF 에서는 줄이 끊겨 있어 이어 붙인 글에서 찾는다
  const all = L.join(' ').match(/하도급[^.]{0,30}?없(?:는\s*경우(?:에는|에도|도)?|더라도|어도)[^.]{0,60}?(?:없음|0%|계획서)[^.]{0,40}?제출/);
  if (all) return { t: tidy(all[0]), always: true };
  for (let i = 0; i < L.length; i++) {
    if (!/하도급\s*(?:계약\s*)?계획서/.test(L[i]) || L[i].length > 260) continue;
    const l = /제출|작성/.test(L[i]) || !L[i + 1] ? L[i] : `${L[i]} ${L[i + 1]}`.slice(0, 260);
    if (!/제출\s*(?:하여야|해야|하며|할\s*것|한다|바람|하시기|필수)|반드시[^.]{0,20}제출|작성하여\s*제출/.test(l)) continue;
    if (/공동수급협정서|재하도급|보고|낙찰자는|선정된/.test(l)) continue;
    if (/계약\s*(?:체결\s*)?(?:시|후)/.test(l) && !/입찰\s*(?:및|시|\/)|제안\s*시|입찰서/.test(l.replace(/\(\s*입찰\s*시\s*\)/g, ''))) { later = true; continue; } // 계약할 때 낼 것
    const form = /^위와\s*같이/.test(tidy(l)); // 서식 안의 문구. 다른 문장이 없을 때만 근거로 쓴다
    const always = /계획이?\s*없(?:더라도|어도)[^.]{0,40}계획서[^.]{0,16}제출|하도급을?\s*하지\s*않(?:는|을)\s*경우[^.]{0,20}내용을?\s*(?:명시|기재|표기)|계획\s*없음\s*[’'”"」]?\s*(?:으로|이라고|을|를)?\s*(?:작성|기재|명기)[^.]{0,8}제출/.test(l);
    if (hit && !(always && !hit.always) && !(hit.form && !form)) continue;
    // 긴 문장은 '계획서를 제출' 부분이 보이게 앞을 줄인다
    const t = tidy(l), m = t.match(/계획서.*?제출[가-힣]{0,6}/), end = m ? m.index + m[0].length : t.length, t2 = t.length <= 120 ? t : `${end > 120 ? '… ' : ''}${t.slice(Math.max(0, end - 118), end)}${end < t.length ? ' …' : ''}`;
    hit = { t: t2, form, ...(always ? { always: true } : {}) };
  }
  if (!hit || (hit.form && later)) return null;
  delete hit.form;
  return hit;
}
export function submitInfo(parts, near, { onsite = false, again = false } = {}) {
  const lists = parts.map((p) => ({ kind: p.kind, name: p.name, r: paperList(p.text) })).filter((x) => x.r);
  const top = (kind) => lists.filter((x) => x.kind === kind).sort((a, b) => b.r.papers.length - a.r.papers.length)[0];
  const out = {}, seen = new Set();
  for (const x of [top('notice'), top('rfp')]) {
    const add = x?.r.papers.filter((q) => !seen.has(q.k) && !(q.k === 'proposal' && (seen.has('qualp') || seen.has('quantp')))) || [];
    if (!add.length) continue;
    add.forEach((q) => seen.add(q.k));
    (out.papers ||= []).push({ from: x.kind, list: add });
  }
  const notice = parts.filter((p) => p.kind === 'notice').map((p) => p.text).join('\n'), rfp = parts.filter((p) => p.kind === 'rfp').map((p) => p.text).join('\n');
  const way = submitWay(notice, near, onsite && !!notice), way2 = way?.way === 'visit' ? null : submitWay(rfp, near, onsite && !way);
  // 공고문이 분명하지 않을 때만 제안요청서를 따른다. 조달청이 대신 낸 공고는 제안요청서의 '직접 제출'이 옛 문구일 때가 많다
  if (out.papers) {
    const from = subPlan(notice) ? 'notice' : 'rfp', sub = subPlan(from === 'notice' ? notice : rfp), any = [notice, rfp].map(subPlan).find((x) => x?.always);
    const old2 = out.papers.flatMap((g) => g.list).find((q) => q.k === 'subcon');
    if (old2) { if (any) Object.assign(old2, any); }
    else if (sub) { let g = out.papers.find((x) => x.from === from); if (!g) out.papers.push(g = { from, list: [] }); g.list.push({ k: 'subcon', ...sub, ...(any ? { always: true } : {}) }); }
  }
  const w = way2?.way === 'visit' && (!way || (way.way === 'online' && !way.sure && way2.firm)) ? way2 : way || way2; 
  if (w?.way === 'visit' && !w.place && w === way) { const q = submitWay(rfp, near); if (q?.place) w.place = q.place; }
  if (w) { if (w === way2) { delete w.to; delete w.from; delete w.src; } out.how = w; }
  if (out.how) { delete out.how.sure; delete out.how.firm; }
  const pre = earlyPapers(notice, near); if (pre && pre.to < near) out.pre = pre;
  const ask = askTels(notice); if (ask.length) out.ask = ask; else { const a = askTels(rfp); if (a.length) out.ask = a; }
  const old = presentAt(rfp, near); if (again && old) delete old.at;
  const pr = { ...old, ...presentAt(notice, near) }; if (Object.keys(pr).length) out.show = pr;
  const bond = bidBond(notice.replace(/\s+/g, ' ')) || bidBond(rfp.replace(/\s+/g, ' ')); if (bond) out.bond = bond;
  return out;
}

// 목록과 달력에 쓸 '실제로 내야 하는 때'. 나라장터에 적힌 입찰 마감과 다를 때만 낸다.
//   { to, from?, visit: true }  to 가 날짜뿐이면(시각 없음) 그대로 둔다.
// 나라장터 마감보다 늦은 것도 싣는다: 가격은 오전에 나라장터로, 제안서는 오후에 방문해서 내는 공고가 있다.
export function realDue(info, bid) {
  const h = info?.how; if (h?.way !== 'visit' || !h.to) return null;
  const portal = String(bid.deadline || '').slice(0, 16), posted = String(bid.posted || '').slice(0, 10);
  if (h.to.length > 10 ? h.to === portal : portal && h.to === portal.slice(0, 10)) return null;
  if (posted && h.to.slice(0, 10) < posted) return null; // 공고보다 앞선 날짜는 옛 공고의 것이다
  return { to: h.to, ...(h.from ? { from: h.from } : {}) };
}
