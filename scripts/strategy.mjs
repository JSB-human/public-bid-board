// 기존 공고·결과·업체 데이터를 바탕으로 입찰 전략(승률 공식), 연례 공고 예측, 경량 업체 색인을 만든다.
// 외부 API 호출 없이 로컬 JSON 만 읽어 site/data/strategy.json, forecast.json, company-index.json 을 생성한다.
//
//   node scripts/strategy.mjs

import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { awardTotal } from '../site/company-stats.js';
import { buildRivalOdds, rivalOdds } from './rival-odds.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA = path.join(ROOT, 'site', 'data');
const DAY = 86400000;

const STOP_WORDS = new Set([
  '용역', '사업', '구축', '운영', '유지관리', '유지보수', '고도화', '시스템', '통합',
  '및', '등', '위한', '기반', '서비스', '위탁', '관리', '지원', '개발', '개선',
  '기능개선', '통합유지관리', '통합유지보수', '정보시스템', '위탁운영', '긴급', '재공고',
]);

// 같은 이름을 수십 번 다시 쪼개지 않게 결과를 기억해 둔다
const memo = (fn) => { const seen = new Map(); return (t) => { let v = seen.get(t); if (v === undefined) seen.set(t, v = fn(t)); return v; }; };
export const normTitle = memo(normTitleOf);
function normTitleOf(t) {
  return String(t || '')
    .replace(/\b20\d{2}\s*[-~∼～]\s*(?:20)?\d{2}\s*년?(?:도)?/g, ' ')
    .replace(/\b20\d{2}\s*년?(?:도)?/g, ' ')
    .replace(/['’]\d{2}\s*[-~∼～]\s*['’]?\d{2}\s*년?/g, ' ')
    .replace(/['’]\d{2}\s*년?/g, ' ')
    .replace(/\b\d{2}\s*[-~∼～]\s*\d{2}\s*년/g, ' ')
    .replace(/[(\[【「][^)\]】」]{0,20}(?:재공고|긴급|정정|장기계속|협상|수의|수의시담|단가|\d차|연차)[^)\]】」]{0,12}[)\]】」]/g, ' ')
    .replace(/\b\d+차\b|\(\d+차\)|제\s*\d+\s*차/g, ' ')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .toLowerCase();
}

const tokenSet = memo((s) => new Set(titleTokens(s)));
function titleTokens(s) {
  return normTitle(s).split(/\s+/).filter((w) => w.length >= 2 && !STOP_WORDS.has(w));
}

const titleBigrams = memo(bigramsOf);
function bigramsOf(s) {
  const clean = normTitle(s).replace(/\s+/g, '');
  const set = new Set();
  for (let i = 0; i < clean.length - 1; i++) set.add(clean.slice(i, i + 2));
  return set;
}

// 예상 사업명: 원래 제목 앞의 연도·연도 범위("2026년", "2026년~2027년도", "26~27년", "2026-2027년")를 떼고
// 예상 사업연도를 붙인다. 떼고 난 제목에 여전히 연도 표기(예: "(2026~2027)")가 있으면 연도를 붙이지 않는다.
const YEAR_PART = String.raw`['’‘\x60]?(?:20)?\d{2}(?:\s*년(?:도)?)?`;
const YEAR_END = String.raw`(?:${YEAR_PART}|\d\s*년(?:도)?)`; // '2026~7년'처럼 끝 연도를 한 자리로 쓰기도 한다
const LEADING_YEARS = new RegExp(String.raw`^\s*(?:${YEAR_PART}\s*[-~∼]\s*${YEAR_END}|20\d{2}(?:\s*년(?:도)?)?|['’‘]?2\d\s*년(?:도)?(?![사간차]))\s*`);
export function predictTitle(base, year) {
  const raw = String(base || '').trim();
  // 괄호 속 지난 계약 기간 '(2025~2026)', '(25-26년)'은 다음 사업에 맞지 않아 뗀다
  let clean = raw.replace(new RegExp(String.raw`\(\s*${YEAR_PART}\s*[-~∼]\s*${YEAR_PART}\s*\)`, 'g'), ' ').replace(/\s+/g, ' ').trim();
  for (let i = 0; i < 2; i++) clean = clean.replace(LEADING_YEARS, '').trim();
  if (!clean) return raw;
  if (/(?:^|[^\d])(?:20\d{2}|\d{2}\s*[-~∼]\s*\d{2}\s*년)/.test(clean)) return clean;
  return `${year}년 ${clean}`;
}

export function titleSim(a, b) {
  const na = normTitle(a), nb = normTitle(b);
  if (!na || !nb) return 0;
  if (na === nb) return 1;
  const ba = titleBigrams(na), bb = titleBigrams(nb);
  if (!ba.size || !bb.size) return 0;
  let inter = 0;
  for (const x of ba) if (bb.has(x)) inter++;
  const dice = (2 * inter) / (ba.size + bb.size);
  const ta = tokenSet(na), tb = tokenSet(nb);
  let tInter = 0;
  for (const x of ta) if (tb.has(x)) tInter++;
  const tok = ta.size && tb.size ? (2 * tInter) / (ta.size + tb.size) : dice;
  return dice * 0.65 + tok * 0.35;
}

// 띄어쓰기·가운뎃점·'유지보수/유지관리' 차이를 없앤 알맹이끼리의 비슷한 정도. 알맹이가 너무 짧으면(다섯 자 미만) 재지 않는다.
const coreText = memo((t) => normTitle(t).replace(/(?:^|\s)\d{2}\s*(?:\d{2}\s*)?년도?/g, ' ').replace(/유지\s*보수/g, '유지관리').replace(/용역|사업|위탁|\s/g, ''));
const core = memo((t) => { const c = coreText(t); return new Set(Array.from({ length: Math.max(0, c.length - 1) }, (_, i) => c.slice(i, i + 2))); });
export function coreSim(a, b) {
  const x = core(a), y = core(b);
  if (x.size < 4 || y.size < 4) return 0;
  let n = 0;
  for (const g of x) if (y.has(g)) n++;
  return (2 * n) / (x.size + y.size);
}
// 표기만 다른 같은 이름이면 알맹이로, 아니면 원래대로 잰다
const alike = (a, b) => { const c = coreSim(a, b); return Math.max(titleSim(a, b), c >= 0.9 ? c : 0); };
// 시스템 이름이 같아도 유지관리와 고도화·구축, 본 사업과 감리·설계·계획 용역은 다른 사업이다. 이름으로 알 수 없으면 막지 않는다.
const RUN_WORK = /유지\s*[,·ㆍ]?\s*(?:관리|보수)|운영|운용|안정화|상주/, BUILD_WORK = /고도화|구축|개선|개발|구현|확충|도입|재설계|전환|확산|보강/;
const workOf = memo((t) => (RUN_WORK.test(t) ? 1 : 0) | (BUILD_WORK.test(t) ? 2 : 0));
const sideOf = memo((t) => (/감리/.test(t) ? '감리' : /영향평가/.test(t) ? '평가' : /설계\s*용역|실시\s*설계|기본\s*설계/.test(t) ? '설계' : /ISP|ISMP|전략계획/i.test(t) ? '계획' : ''));
export const sameWork = (a, b) => { const p = String(a || ''), q = String(b || ''), x = workOf(p), y = workOf(q); return sideOf(p) === sideOf(q) && (!x || !y || (x & y) > 0); };

// '직전 사업' 고르기: 가장 비슷한 것과 비슷한 정도가 거의 같은 후보들 중 가장 최근 것.
// 넉 달 안의 것은 같은 해의 다른 사업일 때가 많아(다시 딴 비율 33%, 그 밖은 73%) 다른 후보가 있으면 뒤로 미룬다.
// cands: [{ sim, date: 'YYYY-MM-DD' }], at: 이 공고의 날짜(ms)
export function pickPrevious(cands, at) {
  if (!cands.length) return null;
  const old = cands.filter((c) => at - Date.parse(c.date) >= 120 * DAY);
  const top = Math.max(...cands.map((c) => c.sim));
  const near = (list) => list.filter((c) => c.sim >= top - 0.1).sort((a, b) => b.date.localeCompare(a.date) || b.sim - a.sim)[0];
  return near(old) || near(cands);
}

export function percentile(sorted, p) {
  if (!sorted.length) return null;
  if (sorted.length === 1) return sorted[0];
  const idx = (sorted.length - 1) * p;
  const lo = Math.floor(idx), hi = Math.ceil(idx);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (idx - lo);
}

const round1 = (v) => (v == null ? null : Math.round(v * 10) / 10);
const round2 = (v) => (v == null ? null : Math.round(v * 100) / 100);

export function amountBand(amount) {
  if (amount == null || amount <= 0) return 'mid';
  if (amount < 1e8) return 'u1';
  if (amount < 5e8) return '1to5';
  if (amount < 15e8) return '5to15';
  return '15p';
}
const BAND_LABEL = { u1: '1억 미만', '1to5': '1~5억', '5to15': '5~15억', '15p': '15억 이상', mid: '전체 금액' };

export function awardKeyOf(x) {
  const a = String(x.detail?.award || x.award || '').split('-')[0].trim();
  if (/협상/.test(a)) return '협상에의한계약';
  if (/적격/.test(a)) return '적격심사';
  if (/수의/.test(a) || /수의/.test(x.method || '')) return '수의계약';
  if (/최저가/.test(a)) return '최저가';
  return a || x.method || '기타';
}

// 경쟁 방식. '수의계약'이라도 소액 견적은 여러 곳이 겨루고(낙찰률 88% 안팎) 수의시담은 한 곳과 협의한다(98% 안팎).
// 둘을 섞으면 투찰률 참고값이 크게 어긋난다.
export function contestType(x) {
  const award = String(x.detail?.award || x.award || '');
  if (/소액수의|2인 이상/.test(award)) return 'small';
  if (/수의시담/.test(award)) return 'sole';
  if (/협상/.test(award)) return 'nego';
  if (/적격|최저가|규격가격/.test(award)) return 'price';
  if (awardKeyOf(x) === '수의계약') return 'sole';
  return 'ref'; // 공고서참조 등 방식이 적혀 있지 않은 것
}
// 규격서에서 읽은 계약 방법(spec-docs.mjs)을 공고의 낙찰 방법 표기로 바꾼다. 이미 공고된 818건과 견주니 경쟁 방식이 어긋난 것이 없었다.
export function specAward(doc) {
  if (!doc) return '';
  if ((doc.files || doc.none || []).some((f) => /(?:수의|특정)[^긴]*사유서/.test(typeof f === 'string' ? f : f?.name || ''))) return '수의시담'; // 업체를 정해 놓은 계약
  const m = doc.method || '';
  return /협상/.test(m) ? '협상에의한계약' : /적격/.test(m) ? '적격심사제' : /최저가/.test(m) ? '최저가낙찰제' : /2단계|규격/.test(m) ? '규격가격동시입찰' : /수의/.test(m) ? '소액수의견적' : '';
}
const CONTEST_LABEL = { nego: '협상에의한계약', price: '적격심사·최저가', small: '소액 견적', sole: '수의시담', ref: '방식 미표기 공고' };

export function categoryOf(x) {
  return (x.detail?.category || x.category || [])[0]?.trim() || '';
}

export function kindOf(x) {
  const s = (x.keywords || []).join(' ') + ' ' + (x.title || '');
  if (/\bAI\b|인공지능|생성형/i.test(s)) return 'ai';
  if (/스마트도시|스마트시티|드론/.test(s)) return 'city';
  if (/공간정보|GIS|도시계획|3차원|디지털\s?트윈|지도/.test(s)) return 'map';
  if (/빅데이터|데이터/.test(s)) return 'data';
  if (/시스템|플랫폼|정보화|소프트웨어|전산|홈페이지|\bSW\b|\bIT\b/i.test(s)) return 'it';
  return 'etc';
}

const REGION_MAP = [
  ['서울', /서울/], ['부산', /부산/], ['대구', /대구/], ['인천', /인천/], ['광주', /광주/],
  ['대전', /대전/], ['울산', /울산/], ['세종', /세종/], ['경기', /경기/], ['강원', /강원/],
  ['충북', /충청북|충북/], ['충남', /충청남|충남/], ['전북', /전라북|전북/], ['전남', /전라남|전남/],
  ['경북', /경상북|경북/], ['경남', /경상남|경남/], ['제주', /제주/],
];
export function shortRegion(s) {
  const t = String(s || '');
  for (const [name, re] of REGION_MAP) if (re.test(t)) return name;
  return '';
}

function parseKstDate(s) {
  if (!s) return null;
  const clean = String(s).trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(clean)) return null;
  const t = Date.parse(clean + 'T09:00:00+09:00');
  return Number.isNaN(t) ? null : t;
}

function fmtKstDate(ms) {
  const d = new Date(ms + 9 * 3600000);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
}

function dayOfYear(ms) {
  const d = new Date(ms + 9 * 3600000);
  const start = Date.UTC(d.getUTCFullYear(), 0, 1);
  return Math.floor((Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - start) / DAY);
}

// 연말(12월)·연초(1월)를 걸쳐 반복되는 공고도 자연스럽게 평균 날짜를 잡기 위해 원형 평균(circular mean)을 쓴다.
export function circularMeanDoy(doys) {
  if (!doys.length) return 0;
  let sinSum = 0, cosSum = 0;
  for (const d of doys) {
    const rad = (d / 365) * 2 * Math.PI;
    sinSum += Math.sin(rad);
    cosSum += Math.cos(rad);
  }
  let ang = Math.atan2(sinSum / doys.length, cosSum / doys.length);
  if (ang < 0) ang += 2 * Math.PI;
  return Math.round((ang / (2 * Math.PI)) * 365) % 365;
}

export function circularDoySpread(doys) {
  if (doys.length < 2) return 0;
  const mean = circularMeanDoy(doys);
  let maxDist = 0;
  for (const d of doys) {
    const raw = Math.abs(d - mean);
    maxDist = Math.max(maxDist, Math.min(raw, 365 - raw));
  }
  return maxDist;
}

// 계약서의 업체 순서는 뜻이 없다: 공동계약 1,421건 중 698건은 맨 앞이 주계약 업체가 아니었다(2026-12-24). 꼭 역할을 보고 고른다.
export const leadMember = (members) => members?.find((m) => /주계약|대표/.test(m.role || '')) || members?.[0] || null;
export function leadOf(r) {
  const members = r.contract?.members, lead = leadMember(members);
  if (lead) return { bizno: lead.bizno || '', name: lead.name || '', others: Math.max(0, members.length - 1) };
  if (r.winner?.name) return { bizno: r.winner.bizno || '', name: r.winner.name, others: 0 };
  return null;
}

function winnerRateOf(r) {
  const rate = r.winner?.rate;
  if (Number.isFinite(rate) && rate >= 50 && rate <= 105) return rate;
  const lead = leadOf(r);
  if (lead?.bizno && r.bidders?.length) {
    const m = r.bidders.find((b) => b.bizno === lead.bizno && Number.isFinite(b.rate) && b.rate >= 50 && b.rate <= 105);
    if (m) return m.rate;
  }
  return null;
}

// ---------- 1. 투찰률 · 경쟁강도 코호트 집계 ----------
export const PARTS = Symbol('parts'); // 참여 수를 센 원본. 파일에는 쓰이지 않고 예상 참여(fail-bias.mjs)를 낼 때만 쓴다
export function buildPricingBuckets(results) {
  const buckets = new Map();
  const add = (key, r) => {
    let b = buckets.get(key);
    if (!b) buckets.set(key, (b = { rates: [], parts: [], total: 0, failed: 0 }));
    b.total++;
    if (r.status === '유찰') b.failed++;
    if (Number.isFinite(r.participants) && r.participants > 0) b.parts.push(r.participants);
    const rate = winnerRateOf(r);
    if (rate != null) b.rates.push(rate);
  };
  for (const r of results) {
    const ty = contestType(r), band = amountBand(r.amount);
    add(`org:${r.org}|${ty}`, r);
    add(`org:${r.org}`, r);
    add(`ty:${ty}|${band}`, r);
    add(`ty:${ty}`, r);
    add('all', r);
  }
  for (const b of buckets.values()) b.rates.sort((a, c) => a - c);
  return buckets;
}

// 규칙은 2026년 6~12월 개찰 494건으로 고른 것(중앙값 오차: 예전 1.42%p → 0.95%p, 소액 견적은 5.59 → 1.34).
export function summarizePricing(bid, buckets, similarRates = [], floors = {}) {
  const ty = contestType(bid), band = amountBand(bid.amount), label = CONTEST_LABEL[ty];
  const fl = hasFloor(ty) && floors[ty], floor = fl ? floorOf(bid) : null;
  const candidates = [
    [`org:${bid.org}|${ty}`, `${bid.org} · ${label}`, 8],
    [`ty:${ty}|${band}`, `${label} (${BAND_LABEL[band]})`, 30],
    [`ty:${ty}`, `${label} 전체`, 5],
    [`org:${bid.org}|${ty}`, `${bid.org} · ${label}`, 1],
  ];
  let rateBucket = null, scope = '';
  for (const [key, name, minN] of candidates) {
    const b = buckets.get(key);
    if (b && b.rates.length >= minN) { rateBucket = b; scope = name; break; }
  }
  // 참여 업체 수·유찰률도 같은 방식끼리 본다.
  const orgTy = buckets.get(`org:${bid.org}|${ty}`), tyBand = buckets.get(`ty:${ty}|${band}`), orgB = buckets.get(`org:${bid.org}`);
  const [compB, compScope] = orgTy?.total >= 5 ? [orgTy, `${bid.org} · ${label}`]
    : tyBand?.total >= 30 ? [tyBand, `${label} (${BAND_LABEL[band]})`]
    : orgB?.total >= 3 ? [orgB, `${bid.org} 이력`]
    : [rateBucket || buckets.get('all'), scope || '유사 공고'];

  if (!rateBucket && !compB) return null;
  const base = rateBucket?.rates || [];
  // 같은 기관의 비슷한 사업 투찰률은 한 건을 표본의 35%만큼 무겁게 센다.
  const heavy = Math.max(1, Math.round(base.length * 0.35));
  const rs = similarRates.length && base.length ? [...base, ...similarRates.flatMap((v) => Array(heavy).fill(v))].sort((a, b) => a - b) : base;
  // 참여 업체 수는 가운데 값으로 본다. 평균은 몇십 곳이 몰린 한두 건에 끌려가, 협상 계약에서 1곳 안쪽으로 맞은 것이 83%가 아니라 63%였다.
  const parts = [...(compB?.parts || [])].sort((a, b) => a - b);
  return {
    scope,
    n: base.length,
    ...(similarRates.length && base.length ? { simN: similarRates.length } : {}),
    p25: rs.length ? round2(percentile(rs, 0.25)) : null,
    median: rs.length ? round2(percentile(rs, 0.5)) : null,
    p75: rs.length ? round2(percentile(rs, 0.75)) : null,
    min: rs.length ? round2(rs[0]) : null,
    max: rs.length ? round2(rs[rs.length - 1]) : null,
    ...(floor ? { floor: { rate: floor, n: fl.n, miss: fl.miss, p25: round2(floor + fl.p25), median: round2(floor + fl.p50), p75: round2(floor + fl.p75) } } : {}),
    compScope,
    compN: compB?.total || 0,
    ...(parts.length ? { parts: { mid: parts[parts.length >> 1], lo: parts[Math.floor(parts.length * 0.1)], hi: parts[Math.floor(parts.length * 0.9)], [PARTS]: parts } } : {}),
    swFloor80: !!bid.doc?.eval?.priceFloor80 || (ty === 'nego' && (bid.detail?.techRate ?? 0) >= 80),
  };
}

// ---------- 낙찰하한율 ----------
// 적격심사·소액 견적은 하한율 바로 위에서 낙찰이 갈리고, 하한 아래로 쓴 업체는 탈락한다. 기관이나 금액으로 묶은 투찰률은 하한이 다른 공고를 섞는다.
// 지난 결과에는 하한율이 없는 것이 많아, '하한선 미달' 업체 가운데 가장 높은 값과 정상 업체 가운데 가장 낮은 값 사이에 든 하한율로 되짚는다.
const FLOOR_RATES = [80.495, 82.995, 84.245, 85.495, 86.745, 87.745, 88, 89.745, 89.995, 90];
export const hasFloor = (ty) => ty === 'price' || ty === 'small';
export function floorOf(x) {
  const known = x.detail?.floorRate ?? x.floor ?? x.doc?.floor;
  if (known) return known;
  const rates = (re) => (x.bidders || []).filter((b) => re.test(b.note || '') && b.rate > 50).map((b) => b.rate);
  const below = rates(/하한/), ok = rates(/^정상/);
  if (!below.length || !ok.length) return null;
  const lo = Math.max(...below), hi = Math.min(...ok), fit = FLOOR_RATES.filter((k) => k >= lo && k <= hi + 0.001);
  return fit.length === 1 ? fit[0] : null;
}
// 낙찰률이 하한보다 얼마나 위였나, 들어온 업체 가운데 몇 %가 하한 미달로 떨어졌나
export function floorStats(results) {
  const out = {};
  for (const ty of ['price', 'small']) {
    const gaps = [];
    let miss = 0, all = 0;
    for (const r of results) {
      if (contestType(r) !== ty) continue;
      // 탈락 비율은 같은 방식 전체에서 센다. 하한을 되짚은 공고만 세면 미달이 나온 공고만 남아 부풀려진다.
      for (const b of r.bidders || []) if (b.rate > 0) { all++; if (/하한/.test(b.note || '')) miss++; }
      const f = floorOf(r), rate = winnerRateOf(r);
      if (f && rate != null && rate >= f - 0.01) gaps.push(Math.max(0, rate - f));
    }
    gaps.sort((a, b) => a - b);
    if (gaps.length >= 30) out[ty] = { n: gaps.length, p25: percentile(gaps, 0.25), p50: percentile(gaps, 0.5), p75: percentile(gaps, 0.75), miss: Math.round((miss / all) * 100) };
  }
  return out;
}

// ---------- 유찰 가능성 ----------
// 기관의 유찰률을 그대로 보여 주면 양 끝이 과장된다(87%라고 하면 실제 66%). 방식·규모 → 재공고 여부 → 기관 → 비슷한 지난 사업 순으로
// 넓은 묶음에서 좁은 묶음으로 조금씩 당긴다. 과거 시험(협상 4,231건): 오차 0.247 → 0.226, 말한 값과 실제가 5%p 안(2026-12-23).
const FAIL_DAYS = 730;
// 재공고 여부는 개찰 결과에는 reNotice, 진행 중 공고에는 detail.reNotice 로 들어 있다.
export const isRenotice = (x) => !!(x.reNotice ?? x.detail?.reNotice);
export function failModel(results, nowMs = Date.now()) {
  const tabs = new Map(), hist = new Map();
  const put = (k, f) => { const e = tabs.get(k) || tabs.set(k, [0, 0]).get(k); e[0]++; e[1] += f; };
  for (const r of results) {
    if (r.status !== '유찰' && r.status !== '개찰완료') continue;
    const at = openMsOf(r);
    if (!(at > nowMs - FAIL_DAYS * DAY && at < nowMs)) continue;
    const ty = contestType(r), band = amountBand(r.amount), f = r.status === '유찰' ? 1 : 0;
    for (const k of [ty, `${ty}|${band}`, `${ty}|${band}|${isRenotice(r)}`, `${ty}@${r.org}`]) put(k, f);
    if (ty === 'nego') (hist.get(r.org) || hist.set(r.org, []).get(r.org)).push({ id: r.id, title: r.title, f });
  }
  return { tabs, hist };
}
export function failChance(bid, { tabs, hist }) {
  const ty = contestType(bid), band = amountBand(bid.amount);
  if (!((tabs.get(ty)?.[0] || 0) >= 30)) return null;
  const pull = (e, prior, w) => ((e?.[1] || 0) + prior * w) / ((e?.[0] || 0) + w);
  let p = pull(tabs.get(ty), 0.4, 5);
  p = pull(tabs.get(`${ty}|${band}`), p, 20);
  p = pull(tabs.get(`${ty}|${band}|${isRenotice(bid)}`), p, 20);
  const org = tabs.get(`${ty}@${bid.org}`);
  p = pull(org, p, 10);
  // 비슷한 지난 사업은 협상 계약에서만 도움이 됐다. 다른 방식에서는 오히려 틀렸다.
  const past = ty === 'nego' ? (hist.get(bid.org) || []).filter((h) => h.id !== bid.id && alike(h.title, bid.title) >= 0.65) : [];
  const f = past.reduce((s, h) => s + h.f, 0);
  p = pull([past.length, f], p, 4);
  return { p: Math.round(p * 100), ...(past.length ? { past: [past.length, f] } : {}), ...(org?.[0] >= 5 ? { org } : {}), ...(isRenotice(bid) ? { re: 1 } : {}) };
}

// ---------- 예상 경쟁사의 실제 참여율 ----------
const dayOfResult = (r) => String(r.openedAt || r.deadline || '').slice(0, 10);
// 같은 기관의 비슷한 사업(제목 유사도 0.55 이상)에 참여했던 업체 → { sim: 가장 비슷한 정도, times: 참여 횟수, won: 수주 횟수 }
export function rivalEvidence(title, orgHist, selfId) {
  const out = new Map();
  for (const r of orgHist) {
    if (r.id === selfId || !(r.bidders?.length || r.winner?.bizno)) continue;
    const sim = titleSim(title, r.title);
    if (sim < 0.55) continue;
    const names = new Map((r.bidders || []).filter((b) => b.bizno).map((b) => [b.bizno, b.name]));
    if (r.winner?.bizno) names.set(r.winner.bizno, r.winner.name);
    for (const [bizno, name] of names) {
      const e = out.get(bizno) || { bizno, name, sim: 0, times: 0, won: 0 };
      e.times++;
      if (r.winner?.bizno === bizno) e.won++;
      e.sim = Math.max(e.sim, sim);
      out.set(bizno, e);
    }
  }
  return out;
}
const rivalCell = (e) => `${e.won ? 'w' : 'l'}${e.sim >= 0.8 ? 'h' : 'm'}${e.times >= 2 ? 2 : 1}`;
// 표본이 모자랄 때 쓰는 값(2026-12-22 에 최근 1년으로 잰 비율)
const RIVAL_DEFAULT = { wh2: 0.8, wh1: 0.8, wm2: 0.5, wm1: 0.48, lh2: 0.45, lh1: 0.25, lm2: 0.15, lm1: 0.08 };
// 최근 1년의 개찰마다 '그 전 이력'으로 후보를 뽑아 실제로 참여한 비율을 센다.
export function rivalRates(results, nowMs = Date.now()) {
  const from = new Date(nowMs - 365 * DAY).toISOString().slice(0, 10);
  const list = results.filter(dayOfResult).sort((a, b) => dayOfResult(a).localeCompare(dayOfResult(b)));
  const byOrg = new Map(), cells = {};
  for (const r of list) {
    const hist = byOrg.get(r.org) || byOrg.set(r.org, []).get(r.org);
    if (dayOfResult(r) >= from && r.winner?.bizno && r.bidders?.length) {
      const came = new Set(r.bidders.map((b) => b.bizno));
      const before = hist.filter((h) => dayOfResult(h) < dayOfResult(r));
      for (const e of rivalEvidence(r.title, before, r.id).values()) {
        const c = (cells[rivalCell(e)] ??= [0, 0]);
        c[0]++; if (came.has(e.bizno)) c[1]++;
      }
    }
    hist.push(r);
  }
  return cells;
}
const rivalRate = (cells, e) => {
  const k = rivalCell(e), c = cells[k];
  return c?.[0] >= 50 ? c[1] / c[0] : RIVAL_DEFAULT[k];
};
// 같은 결과 묶음으로 두 번(진행 중 공고, 공고 전 예측) 불리므로 배운 식은 한 번만 만든다.
const oddsMemo = new WeakMap();
function rivalModel(results) {
  if (!oddsMemo.has(results)) {
    const cells = rivalRates(results), old = (e) => rivalRate(cells, e);
    const odds = buildRivalOdds(results, old);
    if (odds.check.n > 0) console.log(`다시 참여할 확률: ${odds.ok ? '배운 식' : '예전 방식'} ${JSON.stringify(odds.check)}`);
    oddsMemo.set(results, { old, odds });
  }
  return oddsMemo.get(results);
}

// ---------- 2. 진행 중 공고별 전략 (전작 매칭 · 안방 경보 · 예상 경쟁사 · 파트너 후보) ----------
export function buildStrategy(bids, results, companies) {
  const byOrg = new Map();
  const byCatCompany = new Map(); // cat -> Map(bizno -> { wins, bids, bandWins })
  const orgCompany = new Map();   // org -> Map(bizno -> { wins, bids, name })
  const coByBiz = new Map(companies.map((c) => [c.bizno, c]));

  for (const r of results) {
    if (!byOrg.has(r.org)) byOrg.set(r.org, []);
    byOrg.get(r.org).push(r);

    const cat = categoryOf(r);
    const band = amountBand(r.amount);
    const winners = new Set();
    if (r.winner?.bizno) winners.add(r.winner.bizno);
    for (const m of r.contract?.members || []) if (m.bizno) winners.add(m.bizno);

    const participants = new Map();
    for (const b of r.bidders || []) if (b.bizno) participants.set(b.bizno, b.name);
    for (const m of r.contract?.members || []) if (m.bizno) participants.set(m.bizno, m.name);
    if (r.winner?.bizno) participants.set(r.winner.bizno, r.winner.name);

    let om = orgCompany.get(r.org);
    if (!om) orgCompany.set(r.org, (om = new Map()));
    let cm = cat ? byCatCompany.get(cat) : null;
    if (cat && !cm) byCatCompany.set(cat, (cm = new Map()));

    for (const [bizno, name] of participants) {
      const won = winners.has(bizno);
      const oe = om.get(bizno) || { bizno, name, wins: 0, bids: 0 };
      oe.bids++;
      if (won) oe.wins++;
      om.set(bizno, oe);

      if (cm) {
        const ce = cm.get(bizno) || { bizno, name, wins: 0, bids: 0, bands: new Map() };
        ce.bids++;
        if (won) {
          ce.wins++;
          ce.bands.set(band, (ce.bands.get(band) || 0) + 1);
        }
        cm.set(bizno, ce);
      }
    }
  }

  const buckets = buildPricingBuckets(results);
  const { old, odds } = rivalModel(results);
  const fails = failModel(results), floors = floorStats(results);
  const byBid = {};

  for (const bid of bids) {
    const orgHist = byOrg.get(bid.org) || [];
    const cat = categoryOf(bid);
    const band = amountBand(bid.amount);

    // 2-1. 같은 기관 내 유사·전작 사업 찾기
    const sims = [];
    for (const r of orgHist) {
      if (r.id === bid.id) continue;
      const sim = titleSim(bid.title, r.title);
      if (sim < 0.42) continue;
      const dt = (r.openedAt || r.deadline || '').slice(0, 10);
      const lead = leadOf(r);
      sims.push({
        id: r.id,
        title: r.title,
        date: dt,
        amount: r.contract?.amount || r.winner?.amount || r.amount || null,
        ...(r.contract?.amount || r.winner?.amount ? {} : { est: 1 }), // 낙찰·계약 금액을 몰라 추정가격으로 대신함
        participants: r.participants ?? null,
        rate: winnerRateOf(r),
        status: lead ? '낙찰' : r.status === '유찰' ? '유찰' : '대기',
        lead,
        sim: round2(sim),
      });
    }
    // 낙찰된 유사 사업 우선 + 유사도 높은 순 + 최신 순, 동일 제목·연도 중복 유찰은 정리
    sims.sort((a, b) => ((b.lead ? 1 : 0) - (a.lead ? 1 : 0)) || (b.sim - a.sim) || b.date.localeCompare(a.date));
    const similar = [];
    const seenSimKey = new Set();
    for (const s of sims) {
      const k = `${s.date.slice(0, 4)}:${normTitle(s.title)}:${s.status}`;
      if (seenSimKey.has(k)) continue;
      seenSimKey.add(k);
      similar.push(s);
      if (similar.length >= 3) break;
    }

    // 2-2. 안방 업체(기득권) 경보
    const om = orgCompany.get(bid.org) || new Map();
    const orgWonTotal = orgHist.filter((r) => r.winner || r.contract).length;
    let incumbent = null;
    const bidAt = Date.parse(String(bid.deadline || '').slice(0, 10)) || Date.now();
    const bestPrev = pickPrevious(sims.filter((s) => s.lead?.bizno && s.sim >= 0.55 && s.date), bidAt);
    if (bestPrev) {
      const oe = om.get(bestPrev.lead.bizno);
      incumbent = {
        type: 'prev',
        bizno: bestPrev.lead.bizno,
        name: bestPrev.lead.name,
        reason: '직전 유사 사업 수행사',
        prevId: bestPrev.id,
        prevTitle: bestPrev.title,
        prevDate: bestPrev.date,
        prevRate: bestPrev.rate,
        prevParticipants: bestPrev.participants,
        orgWins: oe?.wins || 1,
        orgTotal: orgWonTotal,
        sim: bestPrev.sim,
      };
    } else if (bid.before) {
      const c = bid.before;
      incumbent = { type: 'contract', bizno: c.b, name: c.w, reason: '지난 계약 업체', prevTitle: c.n, prevDate: c.d, method: c.m, amount: c.a, sim: c.sim, ...(c.k ? { k: c.k } : {}) };
    } else if (orgWonTotal >= 3) {
      const topRegular = [...om.values()]
        .filter((e) => e.wins >= 2 && e.wins / orgWonTotal >= 0.4)
        .sort((a, b) => b.wins - a.wins)[0];
      if (topRegular) {
        incumbent = {
          type: 'regular',
          bizno: topRegular.bizno,
          name: topRegular.name,
          reason: `이 기관 단골 수주사 (${orgWonTotal}건 중 ${topRegular.wins}건)`,
          orgWins: topRegular.wins,
          orgTotal: orgWonTotal,
        };
      }
    }

    // 2-3. 예상 경쟁사: 비슷한 사업에 참여했던 업체만, 과거에 실제로 다시 참여한 비율(p)과 함께.
    // 예전에는 기관·분야 상위 업체로 다섯 자리를 채웠는데 실제 참여율이 12%뿐이었다(2026-12-22 확인).
    const rivals = rivalOdds(bid, orgHist, odds, old)
      .sort((a, b) => b.p - a.p || b.e.sim - a.e.sim || b.e.times - a.e.times)
      .slice(0, 5)
      .map(({ e, p, last, joint }) => {
        const co = coByBiz.get(e.bizno);
        const oe = om.get(e.bizno);
        return {
          bizno: e.bizno,
          name: co?.name || e.name,
          region: shortRegion(co?.basic?.region),
          p, times: e.times, won: e.won,
          ...(e.times > 1 ? { last: joint ? 2 : +last } : {}), // 바로 앞 비슷한 사업에도 왔는지(2 는 공동수급으로)
          orgWins: oe?.wins || 0,
          orgBids: oe?.bids || 0,
          winRate: co?.stats?.bids ? Math.round((co.stats.wins / co.stats.bids) * 100) : null,
        };
      });

    const ty = contestType(bid);
    const similarRates = orgHist.filter((r) => r.id !== bid.id && contestType(r) === ty && winnerRateOf(r) != null && titleSim(bid.title, r.title) >= 0.55).map(winnerRateOf);
    const pricing = summarizePricing(bid, buckets, similarRates, floors);
    byBid[bid.id] = {
      ...(incumbent ? { incumbent } : {}),
      ...(similar.length ? { similar } : {}),
      ...(pricing ? { pricing } : {}),
      ...(rivals.length ? { rivals } : {}),
      ...((f) => (f ? { fail: f } : {}))(failChance(bid, fails)),
    };
  }

  return { updatedAt: new Date().toISOString(), byBid };
}

// ---------- 3. 연례·반복 공고 예측 레이더 ----------
const RECURRING_RE = /유지\s*(?:관리|보수)|위탁\s*운영|통합\s*운영|연간|임대|운영\s*및\s*유지/;

// 공고 게시일 → 개찰일 사이 날 수(낙찰 방법별 가운데값). 개찰 이력으로 예측한 날짜를 '공고가 올라올 날'로 당긴다.
const awardHead = (x) => String(x || '').split('-')[0].trim() || '기타';
export function postingLeads(bids) {
  const by = new Map();
  for (const b of bids) {
    const p = Date.parse(String(b.posted || '').replace(' ', 'T') + '+09:00');
    const o = Date.parse(String(b.detail?.opening || b.deadline || '').replace(' ', 'T') + '+09:00');
    if (!Number.isFinite(p) || !Number.isFinite(o) || o <= p) continue;
    const d = (o - p) / DAY;
    for (const k of [awardHead(b.detail?.award || b.award), '전체']) (by.get(k) || by.set(k, []).get(k)).push(d);
  }
  const out = {};
  for (const [k, v] of by) if (v.length >= 5 || k === '전체') { v.sort((a, c) => a - c); out[k] = Math.round(v[v.length >> 1]); }
  if (out['전체'] == null) out['전체'] = 12;
  return out;
}

// 해마다 반복된 날짜(1년 중 몇째 날)로 다음 날짜를 잡는다. 시험해 보니 평균보다 '작년 날짜'가 잘 맞아서 작년에 3배 무게를 준다.
const nextDoy = (doys) => (doys.length < 2 ? doys[0] : circularMeanDoy([...doys, doys.at(-1), doys.at(-1), doys.at(-1)]));
const circDist = (a, b) => { const d = Math.abs(a - b) % 365; return Math.min(d, 365 - d); };
const spreadBucket = (doys) => (doys.length < 2 ? 'one' : ((sp) => (sp <= 7 ? 'tight' : sp <= 14 ? 'steady' : sp <= 30 ? 'loose' : 'wild'))(circularDoySpread(doys)));

// 지난 이력으로 '그다음 해'를 맞혀 보는 시험. 이력이 얼마나 고른지(묶음)별로 얼마나 맞았는지 센다.
export function backtestForecast(cycleLists) {
  const errs = {};
  for (const cycles of cycleLists) {
    if (cycles.length < 2) continue;
    const doys = cycles.map((ms) => dayOfYear(ms));
    for (let i = 1; i < doys.length; i++) {
      const prev = doys.slice(0, i);
      (errs[spreadBucket(prev)] ??= []).push(circDist(nextDoy(prev), doys[i]));
    }
  }
  const out = {};
  const all = [];
  for (const [k, v] of Object.entries(errs)) {
    v.sort((a, c) => a - c);
    all.push(...v);
    out[k] = { n: v.length, p50: v[v.length >> 1], p80: v[Math.floor(v.length * 0.8)], hit14: Math.round((v.filter((x) => x <= 14).length / v.length) * 100), hit30: Math.round((v.filter((x) => x <= 30).length / v.length) * 100) };
  }
  all.sort((a, c) => a - c);
  out.all = all.length ? { n: all.length, p50: all[all.length >> 1], p80: all[Math.floor(all.length * 0.8)], hit14: Math.round((all.filter((x) => x <= 14).length / all.length) * 100), hit30: Math.round((all.filter((x) => x <= 30).length / all.length) * 100) } : null;
  return out;
}

// 해마다 되풀이되는 사업 묶기: (기관 + 연도를 뗀 제목)이 같은 결과를 모으고, 75일 이내 재공고·개찰은 한 회차로 본다.
export function annualGroups(results) {
  const groups = new Map();
  for (const r of results) {
    const dt = (r.openedAt || r.deadline || '').slice(0, 10);
    const ms = parseKstDate(dt);
    if (!ms) continue;
    const norm = normTitle(r.title);
    if (norm.length < 4) continue;
    const name = coreText(r.title), key = `${r.org}||${name.length >= 5 ? name : norm}`;
    if (!groups.has(key)) groups.set(key, { org: r.org, norm, rows: [], cycles: [] });
    groups.get(key).rows.push({ r, ms, dt });
  }
  for (const g of groups.values()) {
    g.rows.sort((a, b) => a.ms - b.ms);
    for (const row of g.rows) {
      const prev = g.cycles.at(-1);
      if (prev && row.ms - prev.firstMs <= 75 * DAY) { prev.rows.push(row); prev.lastMs = row.ms; }
      else g.cycles.push({ firstMs: row.ms, lastMs: row.ms, rows: [row] });
    }
  }
  return linkRenamed([...groups.values()]);
}
// 몇 해짜리 계약인가. 두 해 계약은 이듬해에 다시 나온 것이 3%뿐이고 두 해 뒤가 56%다(한 해 계약은 45%·4%, 2026-12-23).
export function titleYears(title) {
  const t = String(title || '');
  if (/\d\s*년\s*차|\d\s*차\s*년/.test(t)) return 1; // '5개년 사업(3년차)'는 해마다 새로 낸다
  const m = t.match(/(?:20)?(2\d)\s*(?:년(?:도)?)?\s*[-~∼～]\s*['’`‘]?(?:20)?(2\d|\d)\s*(?:년|\)|\s|$)/);
  if (m) {
    const n = (m[2].length === 1 ? 20 + Number(m[2]) : Number(m[2])) - Number(m[1]) + 1;
    if (n >= 2 && n <= 5) return n;
  }
  return Number(t.match(/([2-5])\s*(?:개년|년\s*(?:간|장기|계속))/)?.[1] || 1);
}
// 제목에 없으면 계약의 올해분과 총액으로 안다. 올해분이 총액의 절반쯤이면 두 해 계약과 똑같이 움직였다(이듬해 7%, 두 해 뒤 54%).
export function contractYears(rows) {
  const last = rows.at(-1).r, byTitle = titleYears(last.title);
  if (byTitle > 1) return byTitle;
  const c = rows.map((x) => x.r.contract).filter((x) => x?.amount > 0 && x.thisYear > 0).at(-1);
  const part = c ? c.thisYear / c.amount : 1;
  return part < 0.6 ? Math.min(5, Math.max(2, Math.round(1 / part))) : 1;
}
// 회차의 규모. 추정가격은 부가세를 뺀 값이라 낙찰·계약 금액과 나란히 두려면 7.5%를 더한다(결과 1만여 건의 가운데 값 1.073~1.078).
const EST_TO_WON = 1.075;
export function cycleAmount(rows) {
  const won = [...rows].reverse().map((x) => x.r.contract?.amount || x.r.winner?.amount).find((v) => v > 0);
  const est = [...rows].reverse().map((x) => x.r.amount).find((v) => v > 0);
  return won || (est ? est * EST_TO_WON : null);
}
// 다음 규모가 지난번의 몇 배였나. 열에 여덟이 든 범위(10~90%)를 같은 처지의 사업끼리 센다.
const sizeKey = (years, cycles) => (years > 1 ? 'multi' : cycles > 1 ? 'again' : 'one');
export function sizeTable(groups) {
  const by = {};
  for (const g of groups) for (let i = 1; i < g.cycles.length; i++) {
    const a = cycleAmount(g.cycles[i - 1].rows), b = cycleAmount(g.cycles[i].rows);
    if (a && b) (by[sizeKey(contractYears(g.cycles[i - 1].rows), i)] ??= []).push(b / a);
  }
  return Object.fromEntries(Object.entries(by).map(([k, v]) => { v.sort((x, y) => x - y); return [k, { n: v.length, lo: v[Math.floor(v.length * 0.1)], hi: v[Math.floor(v.length * 0.9)], near: Math.round((v.filter((x) => x >= 0.9 && x <= 1.1).length / v.length) * 100) }]; }));
}
// 다음 규모는 지난번 그대로로 본다. 지난 회차들을 평균 내면 10% 안에 든 것이 62%에서 52%로 떨어졌다(2026-12-23).
export function sizeOf(table, cycles) {
  let i = cycles.length - 1;
  while (i >= 0 && !cycleAmount(cycles[i].rows)) i--;
  if (i < 0) return null;
  const v = cycleAmount(cycles[i].rows), t = table[sizeKey(contractYears(cycles[i].rows), cycles.length)];
  return { v: Math.round(v), ...(t?.n >= 30 ? { lo: Math.round(v * t.lo), hi: Math.round(v * t.hi), near: t.near } : {}) };
}
// 사전규격이 뜬 사업은 규격에 적힌 예산이 있다. 예산의 몇 배에 낙찰됐나(920건: 84~99%, 가운데 98%).
export function specSize(prespecs, results) {
  const byId = new Map(results.map((r) => [r.id, r]));
  const v = prespecs.flatMap((x) => (x.budget >= 5e6 ? (x.bidNos || []).map((n) => { const r = byId.get(n); return (r?.contract?.amount || r?.winner?.amount || 0) / x.budget; }) : [])).filter((q) => q > 0).sort((a, b) => a - b);
  const at = (p) => v[Math.floor(v.length * p)];
  return v.length >= 50 ? { n: v.length, lo: at(0.1), mid: at(0.5), hi: at(0.9) } : null;
}
// 이름을 조금 바꿔 이어 가는 사업 잇기('유지보수'→'유지관리', '유도선'→'유·도선').
// 이름이 똑같은 사업은 수행사가 76% 이어지고 다른 사업끼리는 3%다. 이어지는 비율로 되짚어, 열에 여덟아홉은 같은 사업인 조건만 쓴다(2026-12-23, 1,400쌍).
export function sameProject(sim, amountA, amountB, core = 0) {
  if (sim >= 0.8 || core >= 0.9) return true;
  const gap = amountA > 0 && amountB > 0 ? Math.max(amountA, amountB) / Math.min(amountA, amountB) : null;
  return gap != null && (((sim >= 0.65 || core >= 0.7) && gap < 2) || (sim >= 0.55 && gap < 1.2));
}
function linkRenamed(groups) {
  const byOrg = new Map();
  for (const g of groups) (byOrg.get(g.org) || byOrg.set(g.org, []).get(g.org)).push(g);
  const info = new Map(); // 회차마다 몇 해짜리인지와 한 해 치 금액
  const of = (c) => { let v = info.get(c); if (!v) { const years = contractYears(c.rows); info.set(c, v = { years, amount: (c.rows.map((x) => x.r.amount).filter((x) => x > 0).at(-1) || 0) / years }); } return v; };
  const pairs = [];
  for (const list of byOrg.values()) for (const a of list) for (const b of list) {
    const from = a.cycles.at(-1), to = b.cycles[0], d = (to.firstMs - from.firstMs) / DAY;
    if (a === b || d < 240 || d > 1950) continue;
    const wait = of(from).years * 365;
    if (d < wait - 125 || d > wait + 125) continue; // 계약이 끝난 다음 회차로 볼 만한 간격
    const names = [from.rows.at(-1).r.title, to.rows[0].r.title], sim = titleSim(...names), core = coreSim(...names);
    if (sameProject(sim, of(from).amount, of(to).amount, core)) pairs.push({ a, b, sim: Math.max(sim, core * 0.95) });
  }
  // 가장 비슷한 것끼리 하나씩만 잇는다
  pairs.sort((x, y) => y.sim - x.sim);
  const next = new Map(), prev = new Map();
  for (const { a, b } of pairs) if (!next.has(a) && !prev.has(b)) { next.set(a, b); prev.set(b, a); }
  return groups.filter((g) => !prev.has(g)).map((g) => {
    if (!next.has(g)) return g;
    const chain = [g];
    while (next.has(chain.at(-1))) chain.push(next.get(chain.at(-1)));
    return { org: g.org, norm: chain.at(-1).norm, rows: chain.flatMap((x) => x.rows), cycles: chain.flatMap((x) => x.cycles) };
  });
}

// ---------- 사전규격 ----------
// 규격이 공개되고 본 공고까지 보통 5~65일(2026-12-23, 778건: 가운데 22일, 80%가 6~57일). 더 지나면 무산됐거나 따로 나온 것으로 본다.
export const SPEC_DAYS = 65;
const specAt = (x) => Date.parse(String(x.openedAt || '').replace(' ', 'T') + '+09:00');
// 예산을 천 원 단위로 적은 곳이 있어 너무 작은 값은 버린다. 배정예산은 부가세가 들어 있어 추정가격으로 바꿀 때 1.1로 나눈다.
const SOLE_TITLE = /수의계약|수의시담|연장\s*$/; // 경쟁 없이 이어 가는 계약
const specAmount = (x) => (x.budget >= 5e6 ? Math.round(x.budget / 1.1) : null);
function specFits(title, amount, x) {
  const sim = titleSim(x.title, title), a = specAmount(x);
  const gap = a && amount ? Math.abs(Math.log(a / amount)) : null;
  // 이름을 조금 바꿔 내는 일도 있어, 규모가 거의 같으면 조금 덜 비슷해도 같은 사업으로 본다
  if (sim < 0.72 && !(sim >= 0.6 && gap != null && gap < Math.log(1.2))) return 0;
  if (!sameWork(x.title, title)) return 0; // 유지관리 규격을 고도화 사업에 붙이지 않는다
  // 이름이 똑같지 않은데 규모까지 크게 다르면 다른 사업이다(정보시스템 ↔ 사무기기 유지관리)
  if (sim < 0.95 && gap != null && gap > Math.log(2.5)) return 0;
  return sim;
}
// 규격 공개 → 본 공고. 규격이 뜬 지 며칠 된 것 중 몇 %에 공고 번호가 붙었는지로 센다(매일 70일치를 다시 받아 번호가 채워진다).
// 진행 중 공고와의 날짜 차이로 세면 안 된다. 빨리 공고된 것은 이미 마감돼 목록에 없어서 22일이 나왔는데, 실제 가운데값은 한 주쯤이다.
//  n: 센 규격 수, all: 끝내 공고된 비율(%), p10·p50·p90: 공고되기까지 날 수, by: [며칠까지, 그때까지 공고된 비율]
export function specLead(prespecs, nowMs = Date.now()) {
  const old = prespecs.map((x) => ({ d: (nowMs - specAt(x)) / DAY, hit: x.bidNos?.length ? 1 : 0, t: x.title })).filter((x) => x.d >= 0 && x.d < 120 && !SOLE_TITLE.test(x.t));
  const done = old.filter((x) => x.d >= 30);
  if (done.length < 200 || old.length - done.length < 200) return null;
  const all = done.reduce((s, x) => s + x.hit, 0) / done.length;
  // 이틀씩 묶고, 날이 갈수록 줄지 않게 이웃한 묶음을 합친다
  const bins = [];
  for (let d = 0; d < 30; d += 2) {
    const g = old.filter((x) => x.d >= d && x.d < d + 2);
    if (g.length) bins.push({ to: d + 2, n: g.length, hit: g.reduce((s, x) => s + x.hit, 0) });
    while (bins.length > 1 && bins.at(-1).hit / bins.at(-1).n < bins.at(-2).hit / bins.at(-2).n) { const z = bins.pop(), y = bins.pop(); bins.push({ to: z.to, n: y.n + z.n, hit: y.hit + z.hit }); }
  }
  const by = bins.map((x) => [x.to, Math.min(all, x.hit / x.n)]);
  // 묶음 사이는 고르게 늘어난다고 본다
  const when = (q) => {
    const i = by.findIndex(([, f]) => f >= all * q);
    if (i < 0) return 30;
    const [d0, f0] = by[i - 1] || [0, 0], [d1, f1] = by[i];
    return Math.round(d0 + ((d1 - d0) * (all * q - f0)) / (f1 - f0 || 1));
  };
  return { n: old.length, all: Math.round(all * 100), p10: when(0.1), p50: when(0.5), p90: when(0.9), by: by.map(([to, f]) => [to, Math.round(f * 1000) / 1000]) };
}
// 규격이 뜬 지 days 일이 지나도록 공고가 없을 때, 앞으로 공고될 확률(%)
export function specCome(lead, days) {
  if (!lead) return null;
  const all = lead.all / 100, f = days >= 30 ? all : lead.by.findLast(([to]) => to <= days)?.[1] ?? 0;
  return Math.round(Math.max(0, (all - f) / (1 - f)) * 100);
}
// 이력으로 예측하지 못한 사업의 규격: 아직 공고 번호가 없고, 최근 것이고, 정보화 사업인 것만.
export function newSpecs(prespecs, forecast, bids, nowMs = Date.now()) {
  const used = new Set(forecast.items.map((f) => f.prespec?.no).filter(Boolean));
  const open = new Map();
  for (const b of bids) (open.get(b.org) || open.set(b.org, []).get(b.org)).push(b.title);
  return prespecs.filter((x) => !x.bidNos?.length && !used.has(x.no) && nowMs - specAt(x) < SPEC_DAYS * DAY && (x.sw || kindOf(x) !== 'etc')
    && !SOLE_TITLE.test(x.title)
    && !(open.get(x.org) || []).some((t) => titleSim(t, x.title) >= 0.8))
    // 같은 규격을 고쳐서 다시 올린 것은 마지막 것만
    .sort((a, b) => specAt(b) - specAt(a))
    .filter(((seen) => (x) => { const k = `${x.org}|${x.title.replace(/20\d{2}\s*년?(?:도)?|[^가-힣A-Za-z0-9]/g, '')}`; return !seen.has(k) && seen.add(k); })(new Set()))
    .map((x) => ({ no: x.no, org: x.org, title: x.title, budget: x.budget >= 5e6 ? x.budget : null, amount: specAmount(x), openedAt: x.openedAt, closeAt: x.closeAt, kind: kindOf(x) }));
}

// ---------- 예측한 사업이 정말 공고로 나오는가 ----------
// 지난 두 해 남짓을 한 달씩 되돌아가 그때의 예측을 그대로 만들고, 예상일(이미 지났으면 그날)부터 두 달 안에 실제로 공고됐는지 센다.
// 예상일을 넘길수록 급히 떨어진다(2주 넘게 지난 것은 열에 하나꼴). 이름을 많이 바꿔 나온 것은 '안 나옴'으로 세어진다.
const COME_DAYS = 60;
const COME_MIN = 20; // 열에 둘도 안 나오면 '나올 사업'으로 권하지 않는다
// 예상일 전이면 나올 시기도 나눈다. 연말에 나오는 사업이 훨씬 잘 이어져서, 섞어 세면 다른 때 사업의 확률이 부풀려진다
// (2026-12-23 시험: 예상 51%·실제 43% → 46%·43%, 열 달 모두 오차가 줄었다).
// 10월에 보면 83%인 연말 사업도 12월 중순까지 안 나왔으면 44%라, 12월과 1월은 따로 센다(오차 0.239 → 0.217).
const comeSeason = (m) => (m === 12 ? '-12월' : m >= 10 ? '-가을' : m === 1 ? '-1월' : m <= 4 ? '-봄' : '-여름');
const comeStage = (d, m) => (d >= 0 ? (d >= 60 ? 'far' : d >= 30 ? 'd60' : 'd30') + comeSeason(m) : overStage(d));
const overStage = (d) => (d >= -7 ? 'over7' : d >= -14 ? 'over14' : d >= -30 ? 'over30' : 'over45');
const openMsOf = (r) => Date.parse(String(r.openedAt || r.deadline || '').replace(' ', 'T') + '+09:00');
export function comeSamples(results, times, endMs) {
  const rows = results.map((r) => ({ r, ms: openMsOf(r) })).filter((x) => Number.isFinite(x.ms));
  const out = [];
  for (const T of times) {
    const after = new Map();
    for (const x of rows) if (x.ms >= T) (after.get(x.r.org) || after.set(x.r.org, []).get(x.r.org)).push(x);
    for (const f of buildForecast([], rows.filter((x) => x.ms < T).map((x) => x.r), T).items) {
      const until = T + (Math.max(0, f.daysUntil) + COME_DAYS) * DAY;
      if (until + f.lead * DAY > endMs) continue; // 아직 결과를 다 모르는 것
      const hits = (after.get(f.org) || []).filter((x) => alike(x.r.title, f.baseTitle) >= 0.65).map((x) => x.ms - f.lead * DAY);
      if (hits.some((ms) => ms <= T)) continue; // 그때 이미 공고가 떠 있던 것
      out.push({ T, stage: comeStage(f.daysUntil, Number(f.expectedDate.slice(5, 7))), again: f.cycles > 1, hit: hits.some((ms) => ms <= until) });
    }
  }
  return out;
}
export function comeTable(samples) {
  const rate = (list, prior, k) => (list.filter((x) => x.hit).length + prior * k) / (list.length + k);
  const out = {};
  for (const stage of new Set(samples.map((x) => x.stage))) {
    const all = samples.filter((x) => x.stage === stage);
    if (all.length < 50) continue;
    const base = rate(all, 0, 0), of = (again) => Math.round(rate(all.filter((x) => x.again === again), base, 40) * 100);
    out[stage] = { n: all.length, one: of(false), again: of(true) };
  }
  return out;
}
export const comeOf = (table, daysUntil, cycles, month) => table?.[comeStage(daysUntil, month)]?.[cycles > 1 ? 'again' : 'one'] ?? null;
export const comeTimes = (nowMs) => Array.from({ length: 28 }, (_, i) => nowMs - (75 + i * 30) * DAY);

// 회차마다 한 줄(낙찰된 기록 우선)과, 그 이력에서 셈한 값. after(title, ms): 유찰된 회차를 그 뒤 수의계약으로 맡은 계약
function historyOf(cycles, after = null) {
  const last = cycles.at(-1).rows.at(-1).r;
  const history = cycles.map((c) => {
    const wonRow = [...c.rows].reverse().find((x) => leadOf(x.r)) || c.rows[c.rows.length - 1];
    const own = leadOf(wonRow.r), sole = own ? null : after?.(wonRow.r.title, c.lastMs);
    const lead = own || (sole && { bizno: sole.b, name: sole.w });
    const firstDate = fmtKstDate(c.firstMs);
    return {
      year: firstDate.slice(0, 4),
      id: wonRow.r.id,
      ...(coreText(wonRow.r.title) !== coreText(last.title) ? { title: wonRow.r.title } : {}), // 이름이 달랐던 해
      date: firstDate,
      ...((n) => (n > 1 ? { years: n } : {}))(contractYears(c.rows)), // 여러 해 계약
      amount: wonRow.r.contract?.amount || wonRow.r.winner?.amount || sole?.a || wonRow.r.amount || null,
      winner: lead?.name || '',
      bizno: lead?.bizno || '',
      ...(sole ? { sole: sole.d } : {}), // 유찰 뒤 수의계약을 맺은 날
      ...(!lead && wonRow.r.status === '유찰' ? { failed: 1 } : {}),
      participants: wonRow.r.participants ?? null,
      rate: winnerRateOf(wonRow.r),
    };
  }).reverse();
  const parts = history.map((h) => h.participants).filter((v) => Number.isFinite(v) && v > 0);
  const rates = history.map((h) => h.rate).filter((v) => Number.isFinite(v));
  // 직전 낙찰사와 이어서 딴 횟수. 낙찰사를 모르는 회차가 끼면 거기서 끊는다.
  const from = history.findIndex((h) => h.bizno);
  let incumbent = null;
  if (from >= 0) {
    let to = from;
    while (history[to]?.bizno === history[from].bizno) to++;
    incumbent = { bizno: history[from].bizno, name: history[from].winner, streak: to - from };
  }
  return {
    history, incumbent,
    trend: ((a, b) => (a && b ? Math.round((a / b - 1) * 100) : null))(...[history[0], history[1]].map((h) => (h?.amount ? h.amount / (h.years || 1) : null))), // 한 해 치끼리 견준다
    avgParticipants: parts.length ? round1(parts.reduce((s, v) => s + v, 0) / parts.length) : null,
    avgRate: rates.length ? round2(rates.reduce((s, v) => s + v, 0) / rates.length) : null,
  };
}

export function buildForecast(bids, results, nowMs = Date.now(), prespecs = [], takeoverOf = null) {
  const leads = postingLeads(bids);
  // 사전규격: 기관별로 묶어 두고, 아직 공고가 안 뜬 예측과 이름이 비슷하면 '곧 공고'로 표시한다.
  const specByOrg = new Map();
  for (const x of prespecs) {
    for (const o of new Set([x.org, x.orderOrg].filter(Boolean))) (specByOrg.get(o) || specByOrg.set(o, []).get(o)).push(x);
  }
  // 현재 진행 중(마감 전) 공고 목록 — 이미 뜬 사업은 예측에서 제외한다.
  const openByOrg = new Map();
  for (const b of bids) {
    const dl = b.deadline ? Date.parse(b.deadline.replace(' ', 'T') + '+09:00') : null;
    if (dl != null && dl < nowMs - 7 * DAY) continue;
    if (!openByOrg.has(b.org)) openByOrg.set(b.org, []);
    openByOrg.get(b.org).push(b);
  }

  const groups = annualGroups(results);

  // 묶음별 적중률(이력 → 다음 해 맞히기)을 먼저 구해 둔다
  const cycleLists = [];
  for (const g of groups) {
    const ms = g.rows.map((x) => x.ms);
    const firsts = [];
    for (const m of ms) if (!firsts.length || m - firsts.at(-1) > 75 * DAY) firsts.push(m);
    cycleLists.push(firsts);
  }
  const acc = backtestForecast(cycleLists);
  const sizes = sizeTable(groups), bySpec = specSize(prespecs, results);

  // 규격 하나는 가장 비슷한 사업 하나에만 붙인다(같은 기관의 '유지관리'와 '고도화'에 함께 붙지 않게).
  const lastOf = (g) => { const rows = g.cycles.at(-1).rows; return rows.at(-1).r; };
  const specOf = new Map();
  const pairs = groups.flatMap((g) => (specByOrg.get(g.org) || []).map((x) => ({ g, x, sim: specFits(lastOf(g).title, lastOf(g).amount, x) })))
    // 지난 회차의 규격이 아니라 그 뒤에 새로 나온 것만
    .filter((m) => m.sim && specAt(m.x) > m.g.cycles.at(-1).firstMs + 120 * DAY && !m.g.rows.some((row) => m.x.bidNos?.includes(row.r.id)))
    .sort((a, b) => b.sim - a.sim || specAt(b.x) - specAt(a.x));
  const usedSpec = new Set();
  for (const m of pairs) if (!specOf.has(m.g) && !usedSpec.has(m.x.no)) { specOf.set(m.g, m.x); usedSpec.add(m.x.no); }
  const openById = new Map(bids.map((b) => [b.id, b]));
  let issued = 0;
  const lead0 = specLead(prespecs, nowMs) || { p10: 5, p50: 9, p90: 21 };

  const items = [];
  for (const g of groups) {
    const { cycles } = g;
    const latestCycle = cycles[cycles.length - 1];
    const latestSample = latestCycle.rows[latestCycle.rows.length - 1].r;
    const isRecurringKeyword = RECURRING_RE.test(latestSample.title || '');

    // 2회 이상 반복되었거나, 작년에 낙찰된 연례 유지보수/운영 사업만 대상
    const hasWinnerEver = cycles.some((c) => c.rows.some((x) => leadOf(x.r)));
    if (cycles.length < 2 && !(isRecurringKeyword && hasWinnerEver)) continue;

    // 최근 90일 내에 이미 결과가 난 공고면 다음 주기는 내년으로 넘어가므로 자연스럽게 계산됨
    const doys = cycles.map((c) => dayOfYear(c.firstMs));
    const targetDoy = nextDoy(doys);
    const spread = circularDoySpread(doys);
    const bucket = spreadBucket(doys);
    const a = acc[bucket] || acc.all || { p50: 14, p80: 30, hit14: 50, hit30: 80, n: 0 };
    const lead = leads[awardHead(latestSample.award)] ?? leads['전체'];

    // 가장 최근 회차의 계약이 끝날 무렵(한 해 계약이면 240일 뒤부터)의 가장 가까운 targetDoy 날짜를 예측일로 잡는다.
    const years = contractYears(latestCycle.rows);
    const minNextMs = latestCycle.firstMs + (years * 365 - 125) * DAY;
    const minYear = new Date(minNextMs + 9 * 3600000).getUTCFullYear();
    let openMs = Date.UTC(minYear, 0, 1) + targetDoy * DAY;
    if (openMs < minNextMs - 30 * DAY) openMs = Date.UTC(minYear + 1, 0, 1) + targetDoy * DAY;
    // 이력은 개찰일이라, 공고는 그보다 낙찰 방법별 보통 날 수만큼 먼저 올라온다.
    const expectedMs = openMs - lead * DAY;
    const win = Math.max(7, Math.min(45, a.p80));

    const daysUntil = Math.round((expectedMs - nowMs) / DAY);
    // 앞으로 180일 이내 + 예상일이 지났어도 오차 범위(최대 45일) 안이면 남긴다(늦어지는 중).
    if (daysUntil < -Math.max(21, win) || daysUntil > 180) continue;

    // 이미 진행 중 공고에 떴으면 빼지 않고 그 공고를 이어 붙인다(예측이 맞았는지 보여 주려고).
    const activeSameOrg = openByOrg.get(g.org) || [];
    const linked = specOf.get(g);
    const postedBid = linked?.bidNos?.map((n) => openById.get(n)).find(Boolean) || activeSameOrg
      .map((b) => ({ b, sim: alike(b.title, latestSample.title) }))
      .filter((x) => x.sim >= 0.65 && sameWork(x.b.title, latestSample.title) && !g.rows.some((row) => row.r.id === x.b.id))
      .sort((a, c) => c.sim - a.sim)[0]?.b;
    // 규격에 공고 번호가 있는데 진행 중 목록에 없으면, 올해 공고는 이미 나왔다가 끝난 것이다. '나올 사업'이 아니다.
    if (!postedBid && linked?.bidNos?.length) { issued++; continue; }
    const spec = !postedBid && linked && nowMs - specAt(linked) < SPEC_DAYS * DAY ? linked : null;

    // 규격이 떴으면 예상 공고일은 작년 날짜가 아니라 규격 공개일에서 센다. 이미 지난 날은 오늘로 당긴다.
    const from = spec ? specAt(spec) : null;
    const when = spec ? { at: Math.max(nowMs, from + lead0.p50 * DAY), a: Math.max(nowMs, from + lead0.p10 * DAY), b: Math.max(nowMs, from + lead0.p90 * DAY) }
      : { at: expectedMs, a: expectedMs - win * DAY, b: expectedMs + win * DAY };

    const past = historyOf(cycles), { history, incumbent } = past;
    const amounts = history.map((h) => h.amount).filter((v) => Number.isFinite(v) && v > 0);

    // 근거 높음/보통은 '비슷한 이력의 사업을 시험해 보니 2주 안에 맞은 비율'로 정한다.
    // 경계 바로 옆 묶음이 자료가 조금 늘 때마다 오르내리지 않게, 2주·한 달 적중을 함께 본다(2026-12-22: 67/91, 57/93, 48/79, 37/56).
    const confidence = cycles.length < 2 ? 'low' : a.hit14 >= 52 && a.hit30 >= 85 ? 'high' : a.hit14 >= 42 && a.hit30 >= 68 ? 'medium' : 'low';

    // 예상 사업명: 연말(10~12월) 공고는 보통 다음 연도 사업이므로 사업연도를 자연스럽게 맞춘다.
    const expectedDate = fmtKstDate(when.at);
    const expYear = Number(expectedDate.slice(0, 4));
    const expMonth = Number(expectedDate.slice(5, 7));
    const origYearM = latestSample.title.match(/^\s*(20\d{2})\s*년/);
    const origDateYear = Number(history[0].year);
    const yearOffset = origYearM && origDateYear ? Math.max(0, Math.min(1, Number(origYearM[1]) - origDateYear)) : (expMonth >= 11 ? 1 : 0);
    const titleYear = expYear + yearOffset;
    const predictedTitle = predictTitle(latestSample.title, titleYear);
    const region = shortRegion((latestSample.regions || [])[0] || g.org);

    const takeover = takeoverOf?.(g) || null;

    items.push({
      id: history[0].id,
      org: g.org,
      title: spec?.title || predictedTitle, // 규격이 떴으면 올해 이름을 그대로 쓴다
      baseTitle: latestSample.title,
      kind: kindOf(latestSample),
      category: categoryOf(latestSample),
      method: latestSample.method || '',
      expectedDate,
      expectedMonth: expectedDate.slice(0, 7),
      expectedOpen: fmtKstDate(when.at + lead * DAY),
      rangeFrom: fmtKstDate(when.a),
      rangeTo: fmtKstDate(when.b),
      lead,
      daysUntil: Math.round((when.at - nowMs) / DAY),
      late: !postedBid && !spec && daysUntil < -win,
      ...(spec ? { prespec: { no: spec.no, title: spec.title, openedAt: spec.openedAt, closeAt: spec.closeAt, budget: spec.budget || null } } : {}),
      acc: { bucket, hit14: a.hit14, hit30: a.hit30, p50: a.p50, n: a.n },
      spreadDays: Math.round(spread),
      confidence,
      cycles: cycles.length,
      avgAmount: amounts.length ? Math.round(amounts.reduce((s, v) => s + v, 0) / amounts.length) : null,
      lastAmount: history[0]?.amount || null,
      size: spec?.budget >= 5e6 && bySpec ? { v: Math.round(spec.budget * bySpec.mid), lo: Math.round(spec.budget * bySpec.lo), hi: Math.round(spec.budget * bySpec.hi), spec: true } : sizeOf(sizes, cycles),
      ...(years > 1 ? { years } : {}),
      trend: past.trend,
      avgParticipants: past.avgParticipants,
      avgRate: past.avgRate,
      region,
      ...(incumbent ? { incumbent } : {}),
      ...(takeover ? { takeover } : {}),
      ...(postedBid ? { posted: { id: postedBid.id, title: postedBid.title, postedAt: String(postedBid.posted || '').slice(0, 10) || null, deadline: postedBid.deadline || null } } : {}),
      history: history.slice(0, 4),
    });
  }

  // 신뢰도 높은 + 임박한 순 정렬, 최대 1600건(여섯 달 치가 다 들어가게)
  const confRank = { high: 0, medium: 1, low: 2 };
  items.sort((a, b) => (Math.max(-5, a.daysUntil) - Math.max(-5, b.daysUntil)) || (confRank[a.confidence] - confRank[b.confidence]) || ((b.size?.v || 0) - (a.size?.v || 0)));

  return {
    updatedAt: new Date().toISOString(),
    asOf: fmtKstDate(nowMs),
    accuracy: acc,
    leads,
    issued,
    specLead: specLead(prespecs, nowMs),
    total: items.length,
    items: items.slice(0, 1600),
  };
}

// 이 공고가 나오기 전의 회차들. 유찰 뒤 재공고처럼 이번 회차가 이미 결과 기록에 들어 있어도, 넉 달 안의 것은 떼고 지난 해들만 본다.
const ROUND_DAYS = 120, ANNUAL_SIM = 0.75;
export function cyclesBefore(bid, groups) {
  const at = parseKstDate(String(bid.deadline || bid.posted || '').slice(0, 10));
  let best = null;
  for (const g of at ? groups : []) {
    const cycles = g.cycles.filter((c) => c.firstMs < at - ROUND_DAYS * DAY);
    if (!cycles.length) continue;
    const title = cycles.at(-1).rows.at(-1).r.title;
    if (!sameWork(bid.title, title)) continue;
    const near = alike(bid.title, title), sim = g.rows.some((x) => x.r.id === bid.id) ? 2 : near;
    if (sim >= ANNUAL_SIM && (!best || sim > best.sim || (sim === best.sim && cycles.at(-1).firstMs > best.g.cycles.at(-1).firstMs))) best = { sim, near, g: { ...g, cycles } };
  }
  return best && { ...best.g, sim: best.near };
}

// 진행 중 공고가 '해마다 나오는 사업'이면 지난 해들의 낙찰 기록을 공고 분석에 붙인다(발주 예측과 같은 묶음).
// 예측이 맞힌 공고에는 예상일까지, 나머지는 이력만 붙인다. takeoverOf(g, bid): 수행사 교체 가능성.
export function attachAnnual(strategy, forecast, bids = [], groups = [], growOf = null, takeoverOf = null, afterOf = null) {
  const byOrg = new Map();
  for (const g of groups) (byOrg.get(g.org) || byOrg.set(g.org, []).get(g.org)).push(g);
  for (const b of bids) {
    const g = cyclesBefore(b, byOrg.get(b.org) || []);
    if (!g) continue;
    // 유찰되고 몇 달 안에 다시 연 것은 같은 해의 한 번으로 센다
    g.cycles = g.cycles.filter((c, i) => !g.cycles[i + 1] || g.cycles[i + 1].firstMs - c.firstMs > 200 * DAY || c.rows.some((x) => leadOf(x.r)));
    const st = (strategy.byBid[b.id] ??= {}), { history, incumbent, ...past } = historyOf(g.cycles, afterOf && ((title, ms) => afterOf(b.org, title, ms)));
    if (g.sim < 0.9 && incumbent && st.incumbent?.bizno && st.incumbent.bizno !== incumbent.bizno) continue; // 이름이 조금 다른데 수행사까지 어긋나면 다른 사업이다
    const takeover = incumbent && (!st.incumbent || st.incumbent.bizno === incumbent.bizno) ? takeoverOf?.(g, b) : null; // 화면의 직전 수행사와 같은 업체일 때만
    const grow = growOf?.(g.cycles.at(-1), b); // 이번 규모 ÷ 지난번 규모
    st.annual = { cycles: g.cycles.length, ...past, ...(grow ? { grow: round2(grow) } : {}), incumbent, ...(takeover ? { takeover: { tier: takeover.tier, real: takeover.real } } : {}), history: history.slice(0, 4).map(({ title, years, ...h }) => h) };
  }
  for (const f of forecast.items || []) {
    if (!f.posted) continue;
    const st = (strategy.byBid[f.posted.id] ??= {});
    const { incumbent = null, history = [], cycles, avgParticipants, avgRate, trend } = f;
    st.annual ??= { cycles, avgParticipants, avgRate, trend, incumbent, history: history.map(({ title, years, ...h }) => h) };
    Object.assign(st.annual, { expectedDate: f.expectedDate, postedAt: f.posted.postedAt });
  }
  return strategy;
}

// ---------- 4. 경량 업체 색인 (내 회사 검색 + 컨소시엄 추천용) ----------
// 업종 이름 → 4자리 업종 코드. 공고의 참가 자격 업종이 "이름/코드" 로 오므로 거기서 짝을 모은다.
export function industryCodeMap(bids) {
  const m = new Map();
  for (const b of bids || []) for (const l of b.licenses || []) {
    const mm = String(l.name || '').match(/^(.*)\/\s*(\d{4})\s*$/);
    if (mm) m.set(mm[1].trim(), mm[2]);
  }
  return m;
}
// API 가 준 코드(있으면)와 이름으로 찾은 코드를 합친다. 앞에 0이 붙은 긴 코드는 4자리로 맞춘다.
const normCode = (v) => { const d = String(v || '').replace(/\D/g, ''); return d.length > 4 && /^0+/.test(d) ? d.slice(-4) : d; };
export function companyIndustryCodes(c, nameToCode) {
  const out = new Set();
  for (const i of c.industries || []) {
    const code = normCode(i.code) || nameToCode?.get(i.name) || '';
    if (/^\d{4}$/.test(code)) out.add(code);
  }
  return [...out];
}

export function buildCompanyIndex(companies, nameToCode = new Map(), openOrgs = new Set()) {
  const items = companies.map((c) => {
    // o·k 는 응찰만 해도 들어간다. '수주한 적 있음'은 실제로 딴 이력(wo·wk)으로만 말한다. wo 는 지금 공고가 있는 기관만 싣는다.
    const won = (c.history || []).filter((h) => h.won);
    const wonOrgs = [...new Set(won.map((h) => h.org).filter((o) => openOrgs.has(o)))];
    const wonKinds = [...new Set(won.map(kindOf))];
    const kindCounts = new Map();
    const orgCounts = new Map();
    let jointWins = 0;
    for (const h of c.history || []) {
      const k = kindOf(h);
      kindCounts.set(k, (kindCounts.get(k) || 0) + (h.won ? 2 : 1));
      if (h.org) {
        const prev = orgCounts.get(h.org) || 0;
        orgCounts.set(h.org, prev + (h.won ? 3 : 1));
      }
      if (h.won && h.share != null && h.share < 100) jointWins++;
    }
    const topKinds = [...kindCounts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k]) => k);
    const topOrgs = [...orgCounts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([o]) => o);
    const topPartners = (c.partners || []).slice(0, 20).map((p) => p.bizno);
    const emp = c.nps?.length ? c.nps[c.nps.length - 1].cnt : c.basic?.employees ?? null;
    return {
      b: c.bizno,
      n: c.name,
      r: shortRegion(c.basic?.region),
      w: c.stats?.wins || 0,
      t: c.stats?.bids || 0,
      a: awardTotal(c.stats),
      j: jointWins,
      ...(emp != null ? { e: emp } : {}),
      // 설립 연도와 대표 업종(공고 상세의 경쟁사 카드에 쓴다)
      ...(/^\d{4}/.test(c.basic?.opened || '') ? { y: Number(c.basic.opened.slice(0, 4)) } : {}),
      ...(c.industries?.length ? { i: c.industries.slice(0, 2).map((x) => x.name) } : {}),
      // 보유 업종 코드(쉼표로 이음). '내 회사' 를 고르면 참가 자격 비교에 바로 쓴다.
      ...((codes) => (codes.length ? { ic: codes.join(',') } : {}))(companyIndustryCodes(c, nameToCode)),
      // 마지막 입찰(개찰) 연월. 화면에서 '최근 1년 입찰 없음'을 가린다.
      ...(/^\d{4}-\d{2}/.test(c.stats?.lastAt || '') ? { l: c.stats.lastAt.slice(0, 7) } : {}),
      // 휴업(02)·폐업(03)만 싣는다. 폐업일은 xd.
      ...(['02', '03'].includes(c.status?.cd) ? { x: c.status.cd, ...(c.status.endDt ? { xd: c.status.endDt } : {}) } : {}),
      ...(topKinds.length ? { k: topKinds } : {}),
      ...(topPartners.length ? { p: topPartners } : {}),
      ...(topOrgs.length ? { o: topOrgs } : {}),
      ...(wonOrgs.length ? { wo: wonOrgs } : {}),
      ...(wonKinds.length ? { wk: wonKinds } : {}),
    };
  });
  return { updatedAt: new Date().toISOString(), items };
}

// ---------- 실행 ----------
async function main() {
  const read = async (name) => JSON.parse(await readFile(path.join(DATA, name), 'utf8'));
  const [bids, results, companies] = await Promise.all([
    read('bids.json'),
    read('results.json'),
    read('companies.json'),
  ]);

  // 개찰 기록에 없는 직전 수행사(공고 없이 맺은 수의계약 등)는 계약 기록에서 찾아 붙인다.
  const cm = await import('./contract-match.mjs');
  const contracts = await cm.loadContracts(), cIndex = cm.contractIndex(contracts);
  const at = (x) => Date.parse(String(x.openedAt || x.deadline || x.detail?.opening || x.posted || '').slice(0, 10)) || Date.now();
  const found = [bids, results].map((l) => cm.attachBefore(l.items || [], cIndex, at));
  console.log(`계약 기록 ${contracts.length}건: 앞선 계약을 찾은 진행 중 공고 ${found[0]}건 · 지난 개찰 ${found[1]}건`);

  const strategy = buildStrategy(bids.items || [], results.items || [], companies.items || []);
  // 유찰 가능성의 치우침을 지난 여섯 달 기록으로 고치고, 앞서 유찰될 때 몇 곳이 왔는지 붙인다(fail-bias.mjs)
  const { buildFailBias, applyFailBias } = await import('./fail-bias.mjs');
  const bias = buildFailBias(results.items || []);
  console.log(`유찰 가능성 보정: ${JSON.stringify(bias.check)}${bias.ok ? '' : ' → 나아지지 않아 고치지 않음'} · ${JSON.stringify(applyFailBias(strategy, bids.items || [], bias))}`);
  const prespec = await read('prespec.json').catch(() => ({ items: [] }));
  const specDocs = (await read('spec-docs.json').catch(() => null))?.items || {}; // 지난 수집에서 읽은 것
  // 수행사 교체 가능성: 과거 회차로 배우고, 시험에서 단계가 뚜렷이 갈릴 때만 싣는다(takeover.mjs).
  const { buildTakeoverModel, takeoverFor, growOf } = await import('./takeover.mjs');
  const swap = buildTakeoverModel(annualGroups(results.items || []));
  const forecast = buildForecast(bids.items || [], results.items || [], Date.now(), prespec.items || [], (g) => takeoverFor(swap, g));
  forecast.specs = newSpecs(prespec.items || [], forecast, bids.items || []);
  console.log(`사전규격: 예측에 붙음 ${forecast.items.filter((x) => x.prespec).length}건 · 이미 공고돼 뺀 예측 ${forecast.issued}건 · 새 사업 ${forecast.specs.length}건 · 공고까지 ${JSON.stringify(forecast.specLead)}`);
  forecast.come = comeTable(comeSamples(results.items || [], comeTimes(Date.now()), Date.now()));
  const specOdds = (x) => specCome(forecast.specLead, (Date.now() - specAt(x)) / DAY);
  for (const f of forecast.items) {
    if (f.posted) continue;
    if (f.prespec) f.prespec.award = specAward(specDocs[f.prespec.no]);
    f.come = f.prespec ? specOdds(f.prespec) : comeOf(forecast.come, f.daysUntil, f.cycles, Number(f.expectedDate.slice(5, 7)));
    if (f.come != null) f.late = (!!f.prespec || f.daysUntil < 0) && f.come < COME_MIN; // 추천·기관 분석·회사 분석에서 뺀다
  }
  const specAll = forecast.specs.length;
  forecast.specs = forecast.specs.map((x) => ({ ...x, come: specOdds(x), award: specAward(specDocs[x.no]) })).filter((x) => x.come == null || x.come >= COME_MIN);
  console.log(`공고로 나올 확률: ${JSON.stringify(forecast.come)} · 규격이 오래돼 뺀 새 사업 ${specAll - forecast.specs.length}건 · 안 나올 듯한 예측 ${forecast.items.filter((x) => x.late).length}건`);
  if (swap) {
    if (swap.ok) forecast.takeover = { n: swap.n, base: swap.base, check: swap.check };
    console.log(`수행사 교체 모델: ${swap.n}건으로 학습 · ${swap.check.n}건 시험 AUC ${swap.check.auc} · 실제 교체율 ${JSON.stringify(swap.check.tiers)}${swap.ok ? '' : ' → 기준 미달, 싣지 않음'}`);
  }
  const companyIndex = buildCompanyIndex(companies.items || [], industryCodeMap(bids.items || []), new Set([...(bids.items || []), ...forecast.items].map((b) => b.org)));
  // 교체 가능성은 첫 공고에만 붙인다. 재공고는 단계가 갈리지 않고(24·37·31%), 수의시담은 '그대로 맡을 확률'이 따로 있다(2026-12-24).
  attachAnnual(strategy, forecast, bids.items || [], annualGroups(results.items || []), growOf, (g, b) => (isRenotice(b) || contestType(b) === 'sole' ? null : takeoverFor(swap, g, Date.now(), true)), (org, title, ms) => cm.contractAfter(org, title, ms, cIndex));
  { const an = Object.values(strategy.byBid).map((x) => x.annual).filter(Boolean); console.log(`해마다 나오는 사업: 진행 중 ${an.length}건에 지난 이력(두 번 이상 ${an.filter((x) => x.history.length > 1).length}건) · 교체 가능성 ${an.filter((x) => x.takeover).length}건`); }

  // 함께할 업체: 공동수급이 되는 공고마다 비슷한 지난 사업의 업체들(mates.mjs)
  const { matesOf, mateCheck } = await import('./mates.mjs');
  const byOrg = new Map();
  for (const r of results.items || []) (byOrg.get(r.org) || byOrg.set(r.org, []).get(r.org)).push(r);
  for (const b of bids.items || []) {
    if (!b.detail?.joint || /불허|불가/.test(b.detail.joint)) continue;
    const m = matesOf(b, byOrg.get(b.org) || []);
    if (Object.keys(m).length) (strategy.byBid[b.id] ??= {}).mates = m;
  }
  strategy.mates = mateCheck(results.items || []);
  console.log(`함께할 업체 시험: ${JSON.stringify(strategy.mates)}`);

  // 수주 가능성: 과거 개찰로 배운 확률 모델(chance.mjs)
  const chance = await import('./chance.mjs');
  const { buildChanceModel, chanceFor } = chance;
  const model = buildChanceModel(results.items || []);
  if (model) {
    strategy.chance = model;
    // 회사마다 참여해 온 규모(로그 평균): 화면에서 수주 가능성을 낼 때 쓴다
    const sizes = new Map();
    for (const r of results.items || []) for (const b of new Set((r.bidders || []).map((x) => x.bizno).filter(Boolean))) chance.addSize(sizes.get(b) || sizes.set(b, {}).get(b), r.amount);
    for (const c of companyIndex.items) { const u = chance.usual(sizes.get(c.b)); if (u.ln) { c.lm = Math.round(u.lm * 100) / 100; c.ln = u.ln; } }
    const hist = new Map();
    for (const r of results.items || []) (hist.get(r.org) || hist.set(r.org, []).get(r.org)).push(r);
    for (const h of hist.values()) h.sort((a, b) => String(a.openedAt || a.deadline || '').localeCompare(String(b.openedAt || b.deadline || '')));
    for (const b of bids.items || []) (strategy.byBid[b.id] ??= {}).ch = chanceFor(b, hist.get(b.org) || []);
    // 수의시담은 낙찰 확률 대신 '직전 수행사가 그대로 맡을 확률'(sole-keep.mjs)
    const { buildSoleKeep, keepFor } = await import('./sole-keep.mjs');
    const keep = buildSoleKeep(results.items || []);
    if (keep?.ok) {
      strategy.keep = keep.check;
      for (const b of bids.items || []) { const st = strategy.byBid[b.id], k = keepFor(b, hist.get(b.org) || [], keep); if (k && st.incumbent?.bizno === k.b) st.keep = k; }
    }
    console.log(`수의시담 그대로: ${JSON.stringify(keep?.check)}${keep?.ok ? ` · 진행 중 ${(bids.items || []).filter((b) => strategy.byBid[b.id]?.keep).length}건에 표시` : ' → 기준 미달, 싣지 않음'}`);
    // 아직 공고 전인 예측에도 같은 식을 쓴다. 지난번이 수의시담이어도 다시 나올 때는 보통 경쟁부터 하므로 방식을 비워 둔다.
    const lastAward = new Map((results.items || []).map((r) => [r.id, r]));
    for (const f of forecast.items) {
      if (f.posted) continue;
      const prev = lastAward.get(f.id);
      const award = f.prespec?.award || (prev && contestType(prev) !== 'sole' ? prev.award : '');
      f.ch = chanceFor({ title: f.baseTitle, org: f.org, amount: f.lastAmount || f.avgAmount, award }, hist.get(f.org) || []);
    }
    cm.attachBefore(forecast.specs, cIndex, () => Date.now());
    for (const x of forecast.specs) x.ch = chanceFor({ title: x.title, org: x.org, amount: x.amount, award: x.award, before: x.before }, hist.get(x.org) || []);
    console.log(`수주 가능성 모델: 응찰 ${model.n}건으로 학습 · 최근 ${model.check.n}건 검증 AUC ${model.check.auc}`);
    const { outlookCheck, outlookOk } = await import('./outlook.mjs');
    const check = outlookCheck(results.items || [], chance);
    if (outlookOk(check)) forecast.outlook = check;
    console.log(`수주 전망 시험: ${JSON.stringify(check)}${outlookOk(check) ? '' : ' → 기준 미달, 싣지 않음'}`);
  }

  const { buildCompanyInsight } = await import('./company-insight.mjs');
  const insight = buildCompanyInsight(companies.items || [], results.items || [], forecast);
  console.log(`회사 분석: ${Object.keys(insight.items).length}곳`);
  // 업체 화면의 수의계약 실적
  const renewByOrg = {};
  if (contracts.length) {
    const { buildSoleWork, soleCheck, writeSoleWork } = await import('./sole-work.mjs');
    const check = soleCheck(contracts, Date.now()), sole = buildSoleWork(contracts, results.items || [], new Set(companyIndex.items.map((c) => c.b)));
    await writeSoleWork(path.join(DATA, 'sole'), sole, check);
    const { buildRenew, renewCheck } = await import('./renew.mjs');
    const renew = { updatedAt: new Date().toISOString(), check: renewCheck(contracts, Date.now()), ...buildRenew(contracts, bids.items || [], Date.now(), { cos: new Set(companyIndex.items.map((c) => c.b)), orgs: new Set((results.items || []).map((r) => r.org)) }) };
    for (const r of renew.rows) renewByOrg[renew.orgs[r[1]][0]] = (renewByOrg[renew.orgs[r[1]][0]] || 0) + 1;
    await writeFile(path.join(DATA, 'renew.json'), JSON.stringify(renew) + '\n');
    console.log(`다시 계약할 수의계약: ${renew.rows.length}건 · 시험 ${JSON.stringify(renew.check)}`);
    console.log(`수의계약 실적: 업체 ${Object.keys(sole).length}곳 · 이듬해 ${JSON.stringify(check)}`);
  }
  // 협상 계약의 가격: 싸게 쓰면 더 이기나 · 업체마다 보통 얼마에 써내나
  const { priceCheck, priceOk, priceHabits } = await import('./price-habit.mjs');
  const priced = priceCheck(results.items || []), habits = priceHabits(results.items || []);
  strategy.price = { ...(priceOk(priced) ? { check: priced } : {}), habits };
  for (const [b, h] of Object.entries(habits)) if (insight.items[b]) insight.items[b].price = h;
  console.log(`제안 가격: ${JSON.stringify(priced)}${priceOk(priced) ? '' : ' → 기준 미달, 싣지 않음'} · 습관을 아는 업체 ${Object.keys(habits).length}곳`);
  // 협상 계약의 기술평가 탈락: 업체·기관마다 이어지는 기록으로 낸 확률
  const { buildTechFail, techOk } = await import('./tech-fail.mjs');
  const tech = buildTechFail(results.items || []);
  if (techOk(tech)) {
    strategy.tech = tech;
    for (const [b, t] of Object.entries(tech.cos)) if (t[0] >= 10 && insight.items[b]) insight.items[b].tech = [t[0], t[1], t[3]];
  }
  console.log(`기술평가 탈락: ${JSON.stringify(tech && { base: tech.base, w: tech.w, ...tech.check })}${techOk(tech) ? '' : ' → 기준 미달, 싣지 않음'}`);
  // 유찰된 공고마다 그 뒤 누가 맡았나(aftermath.mjs → after.json)
  const { buildAftermath, takenAfterFail } = await import('./aftermath.mjs');
  const aftermath = buildAftermath(results.items || [], (org, title, ms) => cm.contractAfter(org, title, ms, cIndex), bids.items || []);
  console.log(`유찰 뒤: ${JSON.stringify(aftermath.count)}`);
  for (const [b, af] of Object.entries(takenAfterFail(results.items || [], aftermath.items))) (insight.items[b] ??= {}).af = af;
  const { buildFailed } = await import('./failed.mjs');
  const failed = buildFailed(results.items || [], bids.items || [], aftermath, { failOf: (id) => strategy.byBid[id]?.fail?.p ?? null, cos: new Set(companyIndex.items.map((c) => c.b)) });
  console.log(`유찰된 사업: ${JSON.stringify({ ...failed, odds: undefined, rows: failed.rows.reduce((n, x) => ({ ...n, [x.g]: (n[x.g] || 0) + 1 }), {}) })}`);
  const { buildAfterFail } = await import('./after-fail.mjs');
  const after = buildAfterFail(results.items || []);
  if (after.orgs || after.rounds) strategy.after = after;
  console.log(`유찰되면: ${JSON.stringify({ ...after, orgs: Object.keys(after.orgs || {}).length })}`);
  const { buildAgencyInsight } = await import('./agency-insight.mjs');
  const agencies = buildAgencyInsight(results.items || [], bids.items || [], forecast);
  for (const x of agencies.items) {
    if (after.orgs?.[x.o]) x.after = after.orgs[x.o];
    if (strategy.tech?.orgs[x.o]?.[0] >= 10) x.tech = [strategy.tech.orgs[x.o][0], strategy.tech.orgs[x.o][1], strategy.tech.orgs[x.o][3]];
    if (renewByOrg[x.o]) x.rn = renewByOrg[x.o]; // 다시 계약할 수의계약
    const fd = failed.rows.filter((r) => r.o === x.o).length;
    if (fd) x.fd = fd; // 최근 유찰돼 아직 주인이 없는 사업
  }
  console.log(`기관 분석: ${agencies.items.length}곳 (개방성 ${agencies.items.filter((x) => x.t).length}곳) · 시험 ${JSON.stringify(agencies.check)}`);

  // 내 회사가 노릴 사업: 회사별 '일하는 모습'과 다음 참여를 맞히는 식(match.mjs)
  const { buildMatchModel, buildShapes } = await import('./match.mjs');
  const regions = new Map(companyIndex.items.map((c) => [c.b, c.r]));
  const match = buildMatchModel(results.items || [], regions, chance);
  const shapes = { updatedAt: new Date().toISOString(), model: match, items: match ? buildShapes(results.items || [], regions) : {} };
  if (match) console.log(`노릴 사업: 회사 ${Object.keys(shapes.items).length}곳 · 시험 ${JSON.stringify(match.check)}`);

  if (match && forecast.outlook) {
    const { reachCheck, reachLow } = await import('./reach.mjs');
    const come = (f) => (comeOf(forecast.come, f.daysUntil, f.cycles, Number(f.expectedDate.slice(5, 7))) ?? 100) / 100;
    const reach = reachCheck(results.items || [], { chance, regions, w: match.w, come });
    forecast.outlook.reach = reachLow(reach);
    console.log(`전망 대비 실제: ${JSON.stringify(reach)}`);
  }

  const { buildTargetBrief } = await import('./target-brief.mjs');
  const brief = buildTargetBrief(strategy.byBid, forecast, results.items || [], companies.items || [], shapes.items, (s, list) => applyFailBias(s, list, bias));
  console.log(`참가 전략: 예측 ${Object.keys(brief.soon).length}건 · 맞대결 있는 회사 ${Object.keys(brief.vs).length}곳`);

  await Promise.all([
    writeFile(path.join(DATA, 'failed.json'), JSON.stringify({ updatedAt: new Date().toISOString(), ...failed }) + '\n'),
    writeFile(path.join(DATA, 'after.json'), JSON.stringify({ updatedAt: new Date().toISOString(), items: aftermath.items }) + '\n'),
    writeFile(path.join(DATA, 'target-brief.json'), JSON.stringify(brief) + '\n'),
    writeFile(path.join(DATA, 'company-shape.json'), JSON.stringify(shapes) + '\n'),
    writeFile(path.join(DATA, 'agencies.json'), JSON.stringify(agencies) + '\n'),
    writeFile(path.join(DATA, 'company-insight.json'), JSON.stringify(insight) + '\n'),
    writeFile(path.join(DATA, 'strategy.json'), JSON.stringify(strategy) + '\n'),
    writeFile(path.join(DATA, 'forecast.json'), JSON.stringify(forecast) + '\n'),
    writeFile(path.join(DATA, 'company-index.json'), JSON.stringify(companyIndex) + '\n'),
  ]);

  // 예측 장부: 마감 전 예측을 남기고, 결과가 나온 것은 채점한다(ledger.mjs). 앞의 파일을 다 쓴 뒤라 여기서 멈춰도 화면은 그대로다.
  const { keepLedger, publicLedger, ledgerText } = await import('./ledger.mjs');
  const LEDGER = path.join(DATA, '..', '..', 'cache', 'ledger.json');
  const ledger = keepLedger(await readFile(LEDGER, 'utf8').then(JSON.parse).catch((e) => { if (e.code === 'ENOENT') return null; throw e; }), bids.items || [], strategy.byBid, strategy.chance?.w, Date.now());
  const score = publicLedger(ledger, results.items || [], chance, Date.now());
  await writeFile(LEDGER, ledgerText(ledger));
  await writeFile(path.join(DATA, 'ledger.json'), JSON.stringify(score) + '\n');
  console.log(`예측 장부: ${Object.keys(ledger.items).length}건 남김 · 채점 ${score.n}건 ${JSON.stringify(score.sum)}`);

  const bidEntries = Object.values(strategy.byBid);
  const incCount = bidEntries.filter((x) => x.incumbent).length;
  const simCount = bidEntries.filter((x) => x.similar?.length).length;
  console.log(`전략 분석 완료: 공고 ${bidEntries.length}건 (안방경보 ${incCount}건, 유사전작 ${simCount}건)`);
  console.log(`연례 공고 예측: ${forecast.items.length}건 (높음 ${forecast.items.filter((x) => x.confidence === 'high').length}건)`);
  console.log(`경량 업체 색인: ${companyIndex.items.length}곳`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  // 여기서 await 하면 chance.mjs(이 파일을 다시 불러 씀)와 서로 기다리다 멈춘다.
  main().catch((e) => { console.error(e); process.exit(1); });
}
