// 수집 스크립트들이 같이 쓰는 설정·API 호출·거르기 규칙.
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const config = JSON.parse(await readFile(path.join(ROOT, 'config.json'), 'utf8'));

export const API = {
  bid: 'https://apis.data.go.kr/1230000/ad/BidPublicInfoService02', // 입찰공고
  scsbid: 'https://apis.data.go.kr/1230000/as/ScsbidInfoService', // 낙찰·개찰
  cntrct: 'https://apis.data.go.kr/1230000/ao/CntrctInfoService', // 계약
  usr: 'https://apis.data.go.kr/1230000/ao/UsrInfoService02', // 조달업체 정보
  nps: 'https://apis.data.go.kr/B552015/NpsBplcInfoInqireServiceV2', // 국민연금 가입 사업장
  prespec: 'https://apis.data.go.kr/1230000/ao/HrcspSsstndrdInfoService', // 사전규격(공고 전 규격 공개)
};

// 포털은 인코딩된 키와 디코딩된 키를 둘 다 준다. 인코딩된 키면 풀어서 쓴다.
let key = process.env.DATA_GO_KR_KEY || '';
if (/%[0-9A-Fa-f]{2}/.test(key)) key = decodeURIComponent(key);
export const apiKey = key;

// API 는 한국시간 yyyyMMddHHmm 을 받는다.
export function kstStamp(date) {
  const d = new Date(date.getTime() + 9 * 3600 * 1000);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}${p(d.getUTCMonth() + 1)}${p(d.getUTCDate())}${p(d.getUTCHours())}${p(d.getUTCMinutes())}`;
}
export const parseKst = (s) => {
  if (!s) return null;
  const t = Date.parse(String(s).trim().replace(' ', 'T') + (String(s).length <= 10 ? 'T00:00:00+09:00' : '+09:00'));
  return Number.isNaN(t) ? null : t;
};
export const num = (v) => (v !== undefined && v !== null && v !== '' && !Number.isNaN(Number(v)) ? Number(v) : null);

export const stats = { calls: 0 };

// ---------- API 별 하루 호출 예산 ----------
// 하루 한도(한국시간 자정 초기화). 입찰공고·낙찰·계약은 2026-11-20 운영계정(하루 10만 회)으로 신청했다.
// 승인 전에 한도를 넘으면 포털이 "요청제한" 오류를 내고, 그날은 그 API 를 멈춘다(아래 callApi).
// 조달업체·국민연금은 개발계정 10,000회. 바뀌면 config.dailyLimits 로 덮는다.
const NAMES = { [API.bid]: 'bid', [API.scsbid]: 'scsbid', [API.cntrct]: 'cntrct', [API.usr]: 'usr', [API.nps]: 'nps', [API.prespec]: 'prespec' };
const LIMITS = { bid: 100000, scsbid: 100000, cntrct: 100000, usr: 10000, nps: 10000, prespec: 1000, ...(config.dailyLimits || {}) };
const USAGE = path.join(ROOT, 'cache', 'api-usage.json');
const today = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
let usage = { date: today, calls: {} };
try { const u = JSON.parse(await readFile(USAGE, 'utf8')); if (u.date === today) usage = u; } catch {}
export const apiName = (base) => NAMES[base] || base;
// share: 이 스크립트가 쓸 수 있는 한도 비율. 진행 중 공고 수집(fetch)이 늘 쓸 수 있게 다른 스크립트는 낮게 잡는다.
export const budgetLeft = (base, share = 0.85) => (usage.calls[apiName(base)] || 0) < LIMITS[apiName(base)] * share;
export const usageOf = (base) => `${usage.calls[apiName(base)] || 0}/${LIMITS[apiName(base)]}`;
export async function saveUsage() {
  const { mkdir, writeFile } = await import('node:fs/promises');
  await mkdir(path.dirname(USAGE), { recursive: true });
  await writeFile(USAGE, JSON.stringify(usage, null, 1) + '\n');
}

// 공공데이터포털은 가끔 "어플리케이션 에러"를 내므로 몇 번 다시 시도한다. 입력값 오류는 재시도하지 않는다.
// 서버에 아예 닿지 않는 연결 오류(연결 시간 초과 등)는 몇 분씩 이어지기도 해서 더 길게 기다리며 다시 시도한다.
// 그래도 안 되면 포털이 내려간 것으로 보고, 이번 실행의 나머지 호출은 기다리지 않고 바로 실패시킨다.
const isNetErr = (e) => e instanceof TypeError || e?.name === 'TimeoutError' || /fetch failed|ECONN|ETIMEDOUT|UND_ERR/.test(String(e?.message) + String(e?.cause?.code));
let portalDown = false;
export const isPerSecondLimit = (m) => /초당|오류 23:|PER_SECOND/i.test(String(m));
// 하루 호출 한도를 다 썼을 때(오류 22). 초당 제한은 여기에 들지 않는다.
export const isDailyQuota = (m) => !isPerSecondLimit(m) && /요청제한|LIMITED_NUMBER|오류 22|22:/.test(String(m));

export async function callApi(base, operation, params, { allowNoData = false } = {}) {
  // 이미 5분을 기다려도 닿지 않았으면 남은 호출은 연결 시간 초과(10초)도 기다리지 않는다.
  if (portalDown) throw new TypeError('fetch failed (공공데이터포털 연결 안 됨: 이번 실행에서는 더 부르지 않음)');
  for (let attempt = 1; ; attempt++) {
    try {
      const out = await callApiOnce(base, operation, params);
      portalDown = false;
      return out;
    } catch (e) {
      if (isNetErr(e)) {
        // 10·20·30·40·50·60초 기다리며 7번까지 (연결 시간 초과까지 합쳐 5분쯤)
        if (attempt >= 7) { portalDown = true; throw e; }
        console.warn(`공공데이터포털 연결 실패, ${attempt * 10}초 뒤 다시 시도 (${attempt}/6): ${e.cause?.code || e.message}`);
        await new Promise((r) => setTimeout(r, attempt * 10000));
        continue;
      }
      if (allowNoData && /^API 오류 0?3:/.test(e.message)) return { items: [], total: 0 };
      // '초당' 요청 제한(오류 23)은 잠깐 쉬었다 다시 부르면 된다. 하루 한도(22)와 헷갈리면 수집 전체가 멈춘다.
      if (isPerSecondLimit(e.message)) {
        if (attempt >= 8) throw e;
        await new Promise((r) => setTimeout(r, 700 * attempt + Math.random() * 500));
        continue;
      }
      // 하루 한도를 넘었으면 오늘은 이 API 를 더 부르지 않는다.
      // 원래 메시지("요청제한…")는 그대로 둔다. results.mjs 가 이 글자로 한도 초과를 알아챈다.
      if (isDailyQuota(e.message)) { usage.calls[apiName(base)] = LIMITS[apiName(base)]; throw e; }
      if (attempt >= 4 || /API 오류 (06|07|08)|등록되지 않은/.test(e.message)) throw e;
      await new Promise((r) => setTimeout(r, attempt * 3000));
    }
  }
}

async function callApiOnce(base, operation, params) {
  stats.calls++;
  usage.calls[apiName(base)] = (usage.calls[apiName(base)] || 0) + 1;
  const fmt = base === API.nps ? { dataType: 'json' } : { type: 'json' };
  const qs = new URLSearchParams({ serviceKey: key, ...fmt, ...params });
  const res = await fetch(`${base}/${operation}?${qs}`);
  const text = await res.text();
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    throw new Error(`JSON 이 아닌 응답 (HTTP ${res.status}): ${text.slice(0, 300)}`);
  }
  const header = json?.response?.header;
  if (header && !['00', '0'].includes(String(header.resultCode))) {
    throw new Error(`API 오류 ${header.resultCode}: ${header.resultMsg}`);
  }
  const gw = json?.OpenAPI_ServiceResponse?.cmmMsgHeader;
  if (gw) throw new Error(`API 게이트웨이 오류 ${gw.returnReasonCode}: ${gw.returnAuthMsg || gw.errMsg}`);
  const errHeader = Object.values(json || {}).find((v) => v?.header && !v.body)?.header;
  if (errHeader) throw new Error(`API 오류 ${errHeader.resultCode}: ${errHeader.resultMsg}`);
  const body = json?.response?.body;
  if (!body) throw new Error(`예상과 다른 응답 구조: ${text.slice(0, 300)}`);
  const raw = body.items;
  const items = Array.isArray(raw) ? raw : Array.isArray(raw?.item) ? raw.item : raw?.item ? [raw.item] : [];
  return { items, total: Number(body.totalCount) || 0 };
}

// ---------- 거르기 규칙 (진행 중 공고와 마감 공고가 같이 쓴다) ----------
const exclude = config.excludePattern ? new RegExp(config.excludePattern, 'i') : null;
const excludeOrg = config.excludeOrgPattern ? new RegExp(config.excludeOrgPattern, 'i') : null;

// 분야와 먼 공고, 너무 큰 공고를 걸러낸다.
// 공고를 받을 참가 자격 업종 코드들. industryCodes 가 없으면 예전 설정(industryCode 하나)을 쓴다. 비면 업종 제한 없이 받는다.
export const industryCodes = () => [...new Set((config.industryCodes?.length ? config.industryCodes : config.industryCode ? [config.industryCode] : []).map(String))];

export function wanted(row) {
  if (exclude && exclude.test(row.title || '')) return false;
  if (excludeOrg && excludeOrg.test(row.org || '')) return false;
  if (config.maxAmount && row.amount != null && row.amount > config.maxAmount) return false;
  return true;
}
// 지역제한이 있는데 우리 지역이 포함되지 않으면 뺀다. 제한이 없거나 조회하지 못한 공고는 남긴다.
export const regionOk = (row) => !config.homeRegion || !row.regions?.length || row.regions.includes(config.homeRegion);

const REGIONS = [
  ['서울', /서울/], ['부산', /부산/], ['대구', /대구/], ['인천', /인천/], ['광주', /광주/], ['대전', /대전/],
  ['울산', /울산/], ['세종', /세종/], ['경기', /경기/], ['강원', /강원/], ['충북', /충북|충청북/], ['충남', /충남|충청남/],
  ['전북', /전북|전라북/], ['전남', /전남|전라남/], ['경북', /경북|경상북/], ['경남', /경남|경상남/], ['제주', /제주/],
];
export function regionsOf(apiItems) {
  const found = new Set();
  for (const it of apiItems) {
    const keys = Object.keys(it).filter((k) => /rgn/i.test(k));
    for (const k of keys.length ? keys : Object.keys(it).filter((k) => !/ntce|dt$/i.test(k))) {
      const v = String(it[k] ?? '');
      for (const [name, re] of REGIONS) if (re.test(v)) found.add(name);
    }
  }
  return [...found];
}

// 입찰공고 API 한 줄을 사이트에서 쓰는 모양으로 바꾼다.
export function normalizeNotice(it, keyword) {
  const id = it.bidNtceNo;
  const ord = it.bidNtceOrd || '000';
  return {
    id,
    ord,
    title: (it.bidNtceNm || '').trim(),
    org: it.dminsttNm || it.ntceInsttNm || '',
    amount: num(it.presmptPrce) ?? num(it.asignBdgtAmt),
    deadline: it.bidClseDt || null,
    posted: it.bidNtceDt || null,
    method: it.cntrctCnclsMthdNm || '',
    url: `https://www.g2b.go.kr/link/PNPE027_01/single/?bidPbancNo=${id}&bidPbancOrd=${ord}`,
    keywords: keyword ? [keyword] : [],
    detail: {
      category: [it.pubPrcrmntMidClsfcNm, it.pubPrcrmntClsfcNm].filter(Boolean),
      kind: it.ntceKindNm || '',
      reNotice: it.reNtceYn === 'Y',
      noticeOrg: it.ntceInsttNm || '',
      award: it.sucsfbidMthdNm || '',
      ...(num(it.sucsfbidLwltRate) >= 60 ? { floorRate: num(it.sucsfbidLwltRate) } : {}), // 낙찰하한율
      bidMethod: it.bidMethdNm || '',
      joint: it.cmmnSpldmdMethdNm || '',
      techRate: num(it.techAbltEvlRt),
      priceRate: num(it.bidPrceEvlRt),
      budget: num(it.asignBdgtAmt),
      regDeadline: it.bidQlfctRgstDt || null,
      bidBegin: it.bidBeginDt || null,
      opening: it.opengDt || null,
      refNo: it.refNo || '',
      files: Array.from({ length: 10 }, (_, i) => ({ name: it[`ntceSpecFileNm${i + 1}`], url: it[`ntceSpecDocUrl${i + 1}`] })).filter((f) => f.name && f.url),
    },
  };
}

// 회사 이름 비교용: 법인 표기와 띄어쓰기를 뺀다.
export const corpKey = (name) => String(name || '').replace(/주식회사|\(주\)|㈜|\(유\)|유한회사|\(사\)|사단법인|재단법인|\(재\)|\s|[.,·]/g, '').toLowerCase();
