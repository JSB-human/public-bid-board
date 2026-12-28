// 마감된 공고의 결과를 모은다: 참여 업체 순위·투찰금액, 낙찰자, 계약(컨소시엄 구성사·지분).
// 대상은 진행 중 목록과 같은 조건(키워드·업종·제외어·금액·지역)에 맞는 공고다.
//
//   DATA_GO_KR_KEY=… node scripts/results.mjs
//
// 처음에는 config.backfillDays 만큼 지난 개찰 결과를 거슬러 모으고, 그 뒤로는 새 개찰만 본다.
// 한 번에 부르는 API 수를 config.maxCallsPerRun 으로 제한하고, 못 끝낸 공고는 다음 실행에서 잇는다.

import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { fillAll } from './contract-amount.mjs';
import path from 'node:path';
import { ROOT, config, API, apiKey, kstStamp, parseKst, num, stats, callApi, wanted, regionOk, regionsOf, normalizeNotice, isDailyQuota, industryCodes } from './lib.mjs';
import { findGaps } from './gaps.mjs';

const OUT = path.join(ROOT, 'site', 'data', 'results.json');
const BIDS = path.join(ROOT, 'site', 'data', 'bids.json');
const STATE = path.join(ROOT, 'cache', 'results-state.json');
const DAY = 86400e3;
const BACKFILL_DAYS = config.backfillDays ?? 90;
const MAX_CALLS = config.maxCallsPerRun ?? 1500;
const FINAL_AFTER_DAYS = 120; // 개찰 뒤 이만큼 지나도 계약이 안 보이면 더 찾지 않는다
const RESULT_PAGE_SIZE = 200;
const BIDDER_RECHECK = DAY;
const CONC = Math.max(1, config.concurrency ?? 5);

const readJson = async (f, d) => { try { return JSON.parse(await readFile(f, 'utf8')); } catch { return d; } };
if (!apiKey) { console.warn('DATA_GO_KR_KEY 가 없어 결과 수집을 건너뜁니다.'); process.exit(0); }

const data = await readJson(OUT, { items: [] });
const results = new Map(data.items.map((x) => [x.id, x]));
const state = await readJson(STATE, { scannedTo: null, excluded: {} });
const bidderChecks = state.bidderChecks ??= {};
const now = Date.now();
// 배포가 이 단계에 묶이지 않게 시간도 제한한다. 못 한 것은 state 에 남아 다음 실행이 이어 간다(최근 공고부터 한다).
const MAX_MS = (config.resultsMaxMinutes ?? 12) * 60e3;
const BACKFILL_MS = (config.backfillMaxMinutes ?? 4) * 60e3;
const startedAt = Date.now();
const timeLeft = (ms) => Date.now() - startedAt < ms;
const budgetLeft = () => stats.calls < MAX_CALLS && timeLeft(MAX_MS);

const openingOf = (it) => ({
  ord: it.bidNtceOrd, classification: it.bidClsfcNo, round: it.rbidNo,
  status: it.progrsDivCdNm || '', openedAt: it.opengDt || null,
  participants: num(it.prtcptCnum), note: (it.opengRsltNtcCntnts || '').trim(),
});
const hasOpeningKey = (o) => [o?.ord, o?.classification, o?.round].every((v) => v != null && v !== '');
const openingKey = (o) => [o.ord, o.classification, o.round].map((v) => String(v).replace(/^0+(?=\d)/, '')).join('/');
const compareOpening = (a, b) => (parseKst(a.openedAt) || 0) - (parseKst(b.openedAt) || 0)
  || String(a.ord ?? '').localeCompare(String(b.ord ?? ''), undefined, { numeric: true })
  || String(a.round ?? '').localeCompare(String(b.round ?? ''), undefined, { numeric: true });

// 회사 목록 "[순번^역할^단독/공동^회사명^대표^국가^지분^…^^사업자번호],[…]" 을 나눈다.
function parseCorpList(s) {
  const out = [];
  for (const m of String(s || '').matchAll(/\[([^\]]*)\]/g)) {
    const f = m[1].split('^');
    if (f.length < 7) continue;
    out.push({ role: f[1] || '', type: f[2] || '', name: (f[3] || '').trim(), ceo: (f[4] || '').trim(), share: num(f[6]), bizno: (f[9] || '').replace(/\D/g, '') });
  }
  return out;
}

// ---------- 1. 후보 모으기 ----------
const candidates = new Map(); // id → { ord, title, org, keyword }
const add = (id, v) => {
  if (!id || state.excluded[id]) return;
  const prev = candidates.get(id);
  if (prev?.open && v.open && compareOpening(prev.open, v.open) > 0) v = { ...v, open: prev.open };
  candidates.set(id, { ...prev, ...v });
};
// 지난 실행에서 찾았지만 아직 못 채운 공고 (하루 호출 한도 때문에 여러 날에 걸쳐 채운다)
state.pending ||= {};
for (const [id, v] of Object.entries(state.pending)) add(id, v);
// 하루 호출 한도를 넘으면 이번 실행의 조회를 멈춘다
let quotaHit = false;
const isQuota = isDailyQuota; // 초당 제한(23)은 lib 에서 쉬었다 다시 부른다

async function fetchResultRows(operation, params) {
  const items = [];
  const pageStarts = new Set();
  let total = 0;
  for (let page = 1; ; page++) {
    if (!budgetLeft()) throw new Error('이번 실행의 API 호출 예산을 다 썼습니다.');
    const r = await callApi(API.scsbid, operation, {
      ...params, numOfRows: String(RESULT_PAGE_SIZE), pageNo: String(page),
    }, { allowNoData: true });
    total = Math.max(total, r.total);
    if (r.items.length) {
      const first = JSON.stringify(r.items[0]);
      if (pageStarts.has(first)) throw new Error('개찰 결과 페이지가 반복되었습니다.');
      pageStarts.add(first);
      items.push(...r.items);
    }
    if (total && items.length < total && !r.items.length) throw new Error(`개찰 결과 ${items.length}/${total}행만 받았습니다.`);
    if (total ? items.length >= total : r.items.length < RESULT_PAGE_SIZE) break;
  }
  return items;
}

async function fetchOpenings(id) {
  const rows = await fetchResultRows('getOpengResultListInfoServcPPSSrch', { inqryDiv: '3', bidNtceNo: id });
  return rows.filter((x) => x.bidNtceNo === id).map(openingOf);
}

async function fetchBidders(id, opening) {
  const { ord, classification, round } = opening;
  const items = await fetchResultRows('getOpengResultListInfoOpengCompt', {
    bidNtceNo: id, bidNtceOrd: ord, bidClsfcNo: classification, rbidNo: round,
  });
  const key = openingKey(opening);
  return items
    .filter((x) => x.bidNtceNo === id && openingKey(openingOf(x)) === key && String(x.prcbdrNm || '').trim())
    .map((x) => ({ rank: num(x.opengRank), name: (x.prcbdrNm || '').trim(), bizno: (x.prcbdrBizno || '').replace(/\D/g, ''), ceo: (x.prcbdrCeoNm || '').trim(), amount: num(x.bidprcAmt), rate: num(x.bidprcrt), note: (x.rmrk || '').trim() }))
    .sort((a, b) => (a.rank ?? 999) - (b.rank ?? 999));
}

const needsBidders = (r) => (r.status === '개찰완료' ? r.participants !== 0 : ['유찰', '재입찰'].includes(r.status) && r.participants > 0)
  && (!r.bidders?.length || r.bidders.length < r.participants);
const bidderCheckDue = (r) => needsBidders(r) && now - (bidderChecks[r.id]?.at || 0) >= BIDDER_RECHECK;

async function updateBidders(r, opening) {
  if (!hasOpeningKey(opening)) {
    // 정정공고 차수와 실제 개찰 차수가 다를 수 있으므로 개찰시각·상태·참여 수를 대조한다.
    const rows = await fetchOpenings(r.id);
    const matching = new Map(rows.filter((o) => hasOpeningKey(o) && o.status === r.status
      && parseKst(o.openedAt) === parseKst(r.openedAt) && (r.participants == null || o.participants === r.participants))
      .map((o) => [openingKey(o), o]));
    opening = matching.get(r.openingKey) || (matching.size === 1 ? matching.values().next().value : null);
  }
  if (!opening) {
    bidderChecks[r.id] = { at: now, outcome: 'opening-unconfirmed' };
    return 'opening-unconfirmed';
  }
  const bidders = await fetchBidders(r.id, opening);
  if (bidders.length > (r.bidders?.length || 0) && (r.participants == null || bidders.length <= r.participants)) {
    r.bidders = bidders;
    r.openingKey = openingKey(opening);
  }
  if (!needsBidders(r)) {
    delete bidderChecks[r.id];
    return 'restored';
  }
  const outcome = bidders.length > r.participants ? 'count-mismatch' : bidders.length ? 'partial' : 'empty';
  bidderChecks[r.id] = { at: now, outcome };
  return outcome;
}

// 결과 수집을 끝낸 공고도 명단이 비어 있으면 하루 뒤 다시 확인한다.
const bidderQueue = [...results.values()].filter(bidderCheckDue);
const bidderAudit = {};
await Promise.all(Array.from({ length: CONC }, async () => {
  while (bidderQueue.length && !quotaHit && budgetLeft()) {
    const r = bidderQueue.shift();
    const summary = bidderAudit[r.status] ??= {};
    try {
      const outcome = await updateBidders(r);
      summary[outcome] = (summary[outcome] || 0) + 1;
      if (outcome === 'restored') console.log(`참여 업체 재수집 ${r.id}: ${r.bidders.length}곳 (개찰 ${r.openingKey})`);
    } catch (e) {
      summary.error = (summary.error || 0) + 1;
      console.warn(`참여 업체 재수집 실패 ${r.id}: ${e.message}`);
      if (isQuota(e.message)) quotaHit = true;
    }
  }
}));
console.log(`참여 업체 원본 재조회: ${JSON.stringify(bidderAudit)} | 남은 후보 ${bidderQueue.length}건`);

// (가) 진행 중 목록에 있던 공고 중 마감이 지난 것
const bids = (await readJson(BIDS, { items: [] })).items;
for (const x of bids) {
  const dl = parseKst(x.deadline) ?? parseKst(x.detail?.opening);
  if (dl !== null && dl < now) add(x.id, { ord: x.ord, notice: x });
}

// (나) 개찰 결과를 키워드로 훑기. 조회 기간 한도(7일) 때문에 6일씩 끊는다.
//  - 최근: 지난번 훑은 때부터 지금까지
//  - 과거: config.backfillDays 까지 실행마다 조금씩 더 거슬러 간다(state.backfilledFrom).
//    오래된 기간에서 결과가 계속 0이면 API 에 데이터가 없는 것으로 보고 멈춘다(state.dataStart).
const BACKFILL_BUDGET = config.backfillCallsPerRun ?? 600;
let scanned = 0;
// 한 기간의 개찰 결과를 업종으로만 걸러 한 번에 받고, 키워드는 여기서 맞춘다(키워드마다 부르면 호출이 14배).
const kwMatch = (title) => config.keywords.find((k) => String(title || '').toLowerCase().includes(k.toLowerCase()));
const CODES = industryCodes();
async function scanWindow(b, e, codes = CODES) {
  let rows = 0;
  for (const code of codes.length ? codes : ['']) {
    const r = await scanWindowCode(b, e, code);
    if (r === null) return null;
    rows += r;
  }
  return rows;
}
async function scanWindowCode(b, e, code) {
  let rows = 0;
  for (let page = 1; ; page++) {
    if (!budgetLeft() || quotaHit) return null;
    const params = { inqryDiv: '1', inqryBgnDt: kstStamp(new Date(b)), inqryEndDt: kstStamp(new Date(e)), numOfRows: '100', pageNo: String(page) };
    if (code) params.indstrytyCd = code;
    let r;
    try { r = await callApi(API.scsbid, 'getOpengResultListInfoServcPPSSrch', params); } catch (err) { console.warn('개찰 목록 실패:', err.message); if (isQuota(err.message)) { quotaHit = true; return null; } return null; }
    rows += r.items.length;
    for (const it of r.items) {
      const keyword = kwMatch(it.bidNtceNm);
      if (!keyword || !wanted({ title: it.bidNtceNm, org: it.dminsttNm })) continue;
      add(it.bidNtceNo, { ord: it.bidNtceOrd || '000', keyword, open: openingOf(it) });
      scanned++;
    }
    if (page * 100 >= r.total || !r.items.length) break;
  }
  // 같은 기간의 낙찰자도 묶어서 받는다(공고마다 부르지 않으려고)
  for (let page = 1; ; page++) {
    if (!budgetLeft() || quotaHit) break;
    const params = { inqryDiv: '1', inqryBgnDt: kstStamp(new Date(b)), inqryEndDt: kstStamp(new Date(e)), numOfRows: '100', pageNo: String(page) };
    if (code) params.indstrytyCd = code;
    let r;
    try { r = await callApi(API.scsbid, 'getScsbidListSttusServcPPSSrch', params); } catch (err) { if (isQuota(err.message)) quotaHit = true; break; }
    for (const w of r.items) if (candidates.has(w.bidNtceNo) && w.bidwinnrNm) add(w.bidNtceNo, { win: { name: w.bidwinnrNm.trim(), bizno: (w.bidwinnrBizno || '').replace(/\D/g, ''), ceo: (w.bidwinnrCeoNm || '').trim(), amount: num(w.sucsfbidAmt), rate: num(w.sucsfbidRate), date: w.fnlSucsfDate || null } });
    if (page * 100 >= r.total || !r.items.length) break;
  }
  return rows;
}
// 최근
const recentFrom = state.scannedTo ? state.scannedTo - DAY : now - 6 * DAY;
let recentOk = true;
for (let t = now; t > recentFrom; t -= 6 * DAY) {
  if ((await scanWindow(Math.max(recentFrom, t - 6 * DAY), t)) === null) { recentOk = false; break; }
}
if (recentOk) state.scannedTo = now;
// 다시 훑기: 검색어·업종이 바뀌면 이미 훑은 기간에도 새로 걸리는 공고가 생긴다. 그 기간을 한 번 더 훑는다.
//  2026-11-20 첫 수집은 검색어 14개로 90일만 보았고 그 뒤 33개로 늘렸는데, 그 90일은 다시 보지 않아 8월 하순~11월 결과가 비어 있었다.
const scanKey = JSON.stringify([config.keywords, CODES]);
if (state.sweep?.key !== scanKey) {
  state.sweep = { key: scanKey, from: now, goal: state.sweep ? Math.max(now - BACKFILL_DAYS * DAY, state.dataStart || 0) : now - 130 * DAY };
}
// 검색어가 그대로여도 결과가 지난해보다 뚜렷이 적은 기간이 있으면 다시 훑는다(정말 적은 것일 수도 있어 한 달에 한 번만).
const gaps = findGaps([...results.values()], now);
const gapText = (g) => `${new Date(g.from).toISOString().slice(0, 10)}~${new Date(g.to).toISOString().slice(0, 10)} ${g.n}건(예년 ${g.usual}건)`;
if (gaps.length) console.log(`::warning::개찰 결과가 예년보다 크게 적은 기간: ${gaps.map(gapText).join(', ')}`);
if (gaps.length && state.sweep.from <= state.sweep.goal && now - (state.sweep.at || 0) > 30 * DAY) {
  Object.assign(state.sweep, { from: now, goal: now - 130 * DAY });
}
while (state.sweep.from > state.sweep.goal && budgetLeft() && timeLeft(BACKFILL_MS)) {
  const b = Math.max(state.sweep.goal, state.sweep.from - 6 * DAY);
  if ((await scanWindow(b, state.sweep.from)) === null) break;
  state.sweep.from = b;
  if (b <= state.sweep.goal) state.sweep.at = now;
}
console.log(`다시 훑기: ${new Date(state.sweep.from).toISOString().slice(0, 10)}까지 (목표 ${new Date(state.sweep.goal).toISOString().slice(0, 10)})`);
// 과거
state.backfilledFrom ??= state.scannedTo ? now - 90 * DAY : now; // 처음 수집이 90일을 훑었다
const target = Math.max(now - BACKFILL_DAYS * DAY, state.dataStart || 0);
const backfillLimit = stats.calls + BACKFILL_BUDGET;
let emptyRun = state.emptyRun || 0;
while (state.backfilledFrom > target && stats.calls < backfillLimit && budgetLeft() && timeLeft(BACKFILL_MS)) {
  const e = state.backfilledFrom, b = Math.max(target, e - 6 * DAY);
  const rows = await scanWindow(b, e);
  if (rows === null) break;
  state.backfilledFrom = b;
  emptyRun = rows ? 0 : emptyRun + 1;
  if (emptyRun >= 10) { state.dataStart = b; console.log('이보다 오래된 개찰 결과는 API 에 없어 보여 거슬러 가기를 멈춥니다:', new Date(b).toISOString().slice(0, 10)); break; }
}
state.emptyRun = emptyRun;
// 나중에 더한 업종은 따로 거슬러 간다(처음 업종은 이미 끝까지 훑었으니 같은 기간을 다시 부르지 않는다).
state.codeBackfill ??= {};
const firstCode = String(config.industryCode || CODES[0] || '');
for (const code of CODES.filter((c) => c !== firstCode)) {
  let from = state.codeBackfill[code] ?? state.scannedTo ?? now;
  const goal = Math.max(now - BACKFILL_DAYS * DAY, state.dataStart || 0);
  const limit = stats.calls + Math.floor(BACKFILL_BUDGET / 2);
  let windows = 0;
  while (from > goal && stats.calls < limit && budgetLeft() && timeLeft(BACKFILL_MS)) {
    const b = Math.max(goal, from - 6 * DAY);
    if ((await scanWindow(b, from, [code])) === null) break;
    from = b; windows++;
  }
  state.codeBackfill[code] = from;
  if (windows) console.log(`업종 ${code} 과거 훑기: ${new Date(from).toISOString().slice(0, 10)}까지`);
}
console.log(`과거 훑기: ${new Date(state.backfilledFrom).toISOString().slice(0, 10)}까지 (목표 ${new Date(target).toISOString().slice(0, 10)})`);
console.log(`개찰 목록 훑기: ${scanned}줄, 후보 ${candidates.size}건 (호출 ${stats.calls})`);

// ---------- 2. 공고별 결과 채우기 ----------
// 결과가 다 나온 공고는 다시 보지 않고, 계약만 기다리는 공고는 12시간에 한 번만 다시 본다.
const RECHECK = 12 * 3600e3;
const due = (r) => !r || (!r.final && (!r.checkedAt || now - Date.parse(r.checkedAt) > RECHECK || r.status === '개찰 전'));
for (const [id, r] of results) if (!r.final && !candidates.has(id)) candidates.set(id, { ord: r.ord });
const order = [...candidates.entries()]
  .filter(([id]) => due(results.get(id)))
  .sort((a, b) => (b[0] > a[0] ? 1 : -1)); // 공고번호가 클수록 최근

let done = 0, excludedNow = 0, failed = 0;
// 공고 여러 건을 동시에 조회한다(config.concurrency, 기본 5). 한도·인증 오류가 나면 모두 멈춘다.
let stop = false;
async function processOne(id, c) {
  const rec = results.get(id) || { id, ord: c.ord || '000' };
  try {
    // 공고 정보 (진행 중 목록에서 왔으면 그대로, 아니면 공고번호로 조회)
    if (!rec.title) {
      let n = c.notice;
      if (!n) {
        const r = await callApi(API.bid, 'getBidPblancListInfoServc02', { inqryDiv: '2', bidNtceNo: id, numOfRows: '10', pageNo: '1' });
        const it = r.items.sort((a, b) => (b.bidNtceOrd || '').localeCompare(a.bidNtceOrd || ''))[0];
        if (!it) { failed++; return; }
        n = normalizeNotice(it, c.keyword);
      }
      Object.assign(rec, {
        ord: n.ord, title: n.title, org: n.org, amount: n.amount, deadline: n.deadline, method: n.method,
        url: n.url, keywords: n.keywords, award: n.detail?.award || '', ...(n.detail?.floorRate ? { floor: n.detail.floorRate } : {}), category: n.detail?.category || [],
        reNotice: !!n.detail?.reNotice, regions: n.regions,
      });
    }
    if (!wanted(rec)) { state.excluded[id] = '조건'; excludedNow++; return; }
    // 지역제한
    if (!rec.regions) {
      const r = await callApi(API.bid, 'getBidPblancListInfoPrtcptPsblRgn02', { inqryDiv: '2', bidNtceNo: id, bidNtceOrd: rec.ord, numOfRows: '50', pageNo: '1' });
      rec.regions = regionsOf(r.items);
    }
    if (!regionOk(rec)) { state.excluded[id] = '지역'; excludedNow++; return; }

    // 개찰 상태: 기간 조회에서 받은 게 있으면 그대로 쓰고, 없을 때만 공고별로 묻는다.
    const opening = c.open?.status ? c.open : (await fetchOpenings(id)).sort(compareOpening).at(-1);
    if (opening) {
      const key = hasOpeningKey(opening) ? openingKey(opening) : null;
      if (rec.status && (rec.status !== opening.status || rec.openedAt !== opening.openedAt || (key && rec.openingKey && key !== rec.openingKey))) {
        delete rec.bidders;
        delete rec.openingKey;
        delete bidderChecks[id];
      }
      const { status, openedAt, participants, note } = opening;
      Object.assign(rec, { status, openedAt, participants, note });
      if (key) rec.openingKey = key;
    } else if (!rec.status) rec.status = '개찰 전';
    if (c.win && !rec.winner) rec.winner = c.win;

    // 참여 업체 순위
    if (bidderCheckDue(rec)) await updateBidders(rec, opening);
    // 낙찰자
    if (rec.status === '개찰완료' && !rec.winner) {
      const r = await callApi(API.scsbid, 'getScsbidListSttusServcPPSSrch', { inqryDiv: '3', bidNtceNo: id, numOfRows: '10', pageNo: '1' });
      const w = r.items[0];
      if (w && w.bidwinnrNm) rec.winner = { name: w.bidwinnrNm.trim(), bizno: (w.bidwinnrBizno || '').replace(/\D/g, ''), ceo: (w.bidwinnrCeoNm || '').trim(), amount: num(w.sucsfbidAmt), rate: num(w.sucsfbidRate), date: w.fnlSucsfDate || null };
    }
    // 계약 (컨소시엄 구성사·지분)
    if (rec.status === '개찰완료' && !rec.contract) {
      const r = await callApi(API.cntrct, 'getCntrctInfoListServcPPSSrch', { inqryDiv: '4', ntceNo: id, numOfRows: '10', pageNo: '1' });
      const k = r.items.sort((a, b) => (b.cntrctCnclsDate || '').localeCompare(a.cntrctCnclsDate || ''))[0];
      if (k) {
        rec.contract = {
          no: k.dcsnCntrctNo || k.untyCntrctNo, name: k.cntrctNm, date: k.cntrctCnclsDate || null,
          amount: num(k.totCntrctAmt), thisYear: num(k.thtmCntrctAmt), joint: k.cmmnCntrctYn === 'Y',
          method: k.cntrctCnclsMthdNm || '', reason: k.baseDtls || '', url: k.cntrctDtlInfoUrl || '',
          members: parseCorpList(k.corpList),
        };
      }
    }
    const opened = parseKst(rec.openedAt) ?? parseKst(rec.deadline);
    rec.final = !!rec.contract || rec.status === '유찰' || (opened !== null && now - opened > FINAL_AFTER_DAYS * DAY);
    rec.checkedAt = new Date().toISOString();
    results.set(id, rec);
    done++;
  } catch (e) {
    failed++;
    console.warn(`결과 조회 실패 ${id}: ${e.message}`);
    // 하루 한도를 넘겼으면 남은 공고도 모두 실패하니 여기서 멈추고 다음 실행에 잇는다
    if (isQuota(e.message)) { quotaHit = true; stop = true; return; }
    if (/등록되지 않은|게이트웨이/.test(e.message) && !/초당|오류 23/.test(e.message)) stop = true;
  }
}
const queue = [...order];
await Promise.all(Array.from({ length: CONC }, async () => {
  while (queue.length && !stop && !quotaHit && budgetLeft()) {
    const [id, c] = queue.shift();
    await processOne(id, c);
  }
}));

// 조건에서 빠진 공고는 결과 목록에서도 뺀다(규칙이 바뀐 경우)
for (const [id, r] of results) if (!wanted(r) || !regionOk(r)) results.delete(id);

const items = [...results.values()].sort((a, b) => String(b.openedAt || b.deadline || '').localeCompare(String(a.openedAt || a.deadline || '')));
console.log(`빈 총계약금액 채움: ${JSON.stringify(fillAll(items))}`);
await mkdir(path.dirname(OUT), { recursive: true });
await mkdir(path.dirname(STATE), { recursive: true });
// 갱신 시각은 실제로 결과를 확인했을 때만 바꾼다(포털이 막혀 하나도 못 본 실행은 예전 시각 유지).
const checkedSomething = done > 0 || excludedNow > 0 || (recentOk && failed === 0);
const updatedAt = checkedSomething || !data.updatedAt ? new Date().toISOString() : data.updatedAt;
if (!checkedSomething) console.warn('결과를 하나도 확인하지 못해 갱신 시각을 그대로 둡니다.');
await writeFile(OUT, JSON.stringify({ updatedAt, lastTriedAt: new Date().toISOString(), source: '조달청 나라장터 낙찰정보·계약정보서비스', items }) + '\n'); // 한 줄로 써서 파일을 줄인다
// 아직 공고 정보도 못 채운 후보는 다음 실행으로 넘긴다
state.pending = {};
for (const [id, c] of candidates) if (!state.excluded[id] && !results.get(id)?.title) state.pending[id] = { ord: c.ord || '000', keyword: c.keyword, open: c.open, win: c.win };
if (!timeLeft(MAX_MS)) console.warn('시간 상한이 되어 나머지는 다음 실행에서 이어 갑니다.');
if (quotaHit) console.warn('오늘 낙찰정보 API 호출 한도를 다 써서 나머지는 다음 실행에서 이어 갑니다.');
console.log(`다음 실행으로 넘긴 후보 ${Object.keys(state.pending).length}건`);
await writeFile(STATE, JSON.stringify(state, null, 1) + '\n');
const pending = order.length - done - excludedNow - failed;
console.log(`결과: 이번에 ${done}건 채움, ${excludedNow}건 조건 밖, ${failed}건 실패, 남은 ${Math.max(0, pending)}건 | 저장 ${items.length}건 | API 호출 ${stats.calls}회`);
