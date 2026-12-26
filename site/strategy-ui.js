// 과거 입찰 분석, 제안요청서, 회사별 조건 대조, 관심 공고·내보내기, 연례 공고 예측.
// 기존 index.html / insights.js 와 공용 전역 함수(esc, won, eokS, kindOf, KINDS, countText, parseDeadline, dueLabel, shortDate 등)를 사용한다.

import { flatTitle, matchVector, targetRank, newPicks, markPicks, cannotJoin, licenseCodesOf, sizeGap } from './match.js?v=20261223-size';
import { outlook, reachTier } from './outlook.js?v=20261223-reach';
import { recordOf, isBehind, rivalBoard, BEHIND } from './rival.js?v=20261223-rival';
import { when, sheetHtml, sheetText } from './sheet.js?v=20261223-sheet';
import { mateTier, MATE_LABEL, MATE_MIN } from './mates.js?v=20261223-mates';
import { doorRows, doorWhy, doorFact, DOOR } from './door.js?v=20261227-door';
import { techRisk } from './tech-fail.js?v=20261224-tech';
const PROFILE_KEY = 'bidBoardProfile:v1';
const SAVED_KEY = 'bidBoardSaved:v1';
const TARGETS_KEY = 'bidBoardTargets:v1'; // 회사별로 어디까지 봤는지

const REGIONS = ['서울', '경기', '인천', '부산', '대구', '광주', '대전', '울산', '세종', '강원', '충북', '충남', '전북', '전남', '경북', '경남', '제주'];

const INDUSTRIES = [
  ['1468', '컴퓨터관련서비스사업'],
  ['0036', '정보통신공사업'],
  ['1426', '패키지SW개발·공급사업'],
  ['1469', '디지털콘텐츠개발서비스사업'],
  ['1470', '데이터베이스제작·검색서비스사업'],
  ['1169', '학술·연구용역'],
];

const DIRECT_PRODUCTS = [
  ['8111159901', '정보시스템개발'],
  ['8111189901', '정보시스템유지관리'],
  ['8111200202', '빅데이터분석'],
  ['8115169901', '공간정보DB구축'],
  ['8111229901', 'SW유지및지원'],
  ['8111159801', '패키지SW개발·도입'],
  ['8111219901', '인터넷지원개발'],
  ['8111181101', '운영위탁'],
  ['8111179901', '정보인프라구축'],
  ['8111200201', '데이터처리'],
];

const COMPANY_SIZES = { small: '소기업·소상공인', medium: '중기업', midsize: '중견기업', large: '대기업' };

const STAGES = {
  review: { label: '검토 중', cls: 'st-review' },
  writing: { label: '제안 작성', cls: 'st-writing' },
  submitted: { label: '투찰 완료', cls: 'st-submitted' },
  hold: { label: '보류', cls: 'st-hold' },
};

const REQ_LABELS = {
  SFR: '기능', FNR: '기능', DAR: '데이터', PER: '성능', INR: '인터페이스', SIR: '인터페이스',
  TER: '테스트', TSR: '테스트', SER: '보안', QUR: '품질', COR: '제약', PMR: '프로젝트관리',
  PSR: '프로젝트지원', MPR: '유지관리수행', MAR: '유지관리활동', MHR: '유지관리인력',
  OMR: '운영관리', OHR: '운영인력', SLR: '서비스수준', ECR: '장비구성', UIR: 'UI/UX',
  STR: '시스템·표준', OSR: '운영지원', BPR: '업무프로세스', AIR: 'AI', GSR: '공간정보',
};

const ICON_STAR = '<path d="M12 2.8l2.9 5.9 6.5.9-4.7 4.6 1.1 6.5L12 17.6 6.2 20.7l1.1-6.5-4.7-4.6 6.5-.9z"/>';
const ICON_CAL = '<rect x="3" y="4" width="18" height="18" rx="3"/><path d="M16 2v4M8 2v4M3 10h18"/>';
const ICON_BLDG = '<path d="M3 21h18M6 21V5a1 1 0 0 1 1-1h7a1 1 0 0 1 1 1v16M15 9h3a1 1 0 0 1 1 1v11M9 8h2M9 12h2M9 16h2"/>';
const SEARCH_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>';

const $ = (id) => document.getElementById(id);
const escH = (s) => (window.esc ? window.esc(s) : String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])));
const shortCo = (name) => String(name || '').replace(/주식회사|\(주\)|㈜/g, '').trim();
const iga = (s) => { const c = s.charCodeAt(s.length - 1) - 0xac00; return `${s}${c >= 0 && c < 11172 && c % 28 ? '이' : '가'}`; };
const pct1 = (v) => (v == null ? '-' : `${Number(v).toFixed(1).replace(/\.0$/, '')}%`);
const pct2 = (v) => (v == null ? '-' : `${Number(v).toFixed(2).replace(/\.?0+$/, '')}%`);
// 낙찰하한율: 87.745%처럼 셋째 자리까지 쓴다
const pctF = (v) => `${Number(v.toFixed(3))}%`;
// 협상 계약의 제안 가격(scripts/price-habit.mjs). 비율은 모두 배정예산 대비다.
const habitOf = (b) => (b && store.strategy?.price?.habits?.[b]) || null;
const habitText = (b) => ((h) => (h ? `보통 예산의 ${h[0]}%로 제안` : ''))(habitOf(b));
function priceHtml(bid, st) {
  if (st.ch?.type !== 'nego') return '';
  const c = store.strategy.price?.check, rate = bid.detail?.priceRate, me = habitOf(store.profile.bizno);
  const lines = [
    c && `기존 업체를 뺀 도전 업체 가운데 예산의 93%보다 낮게 쓴 곳은 <b>${c.low.win}%</b>, 97% 이상 쓴 곳은 <b>${c.high.win}%</b>가 수주했어요. 참여한 업체 수로 따진 평균은 ${c.low.even}%와 ${c.high.even}%라, 싸게 써서 더 이긴 흔적은 없어요.`,
    rate > 0 && rate <= 30 && `가격 점수는 ${rate}점이에요. 가장 싼 곳이 예산의 90%, 우리가 100%를 쓰면 보통 <b>${rate / 10}점</b> 차이예요.`,
    me && `우리 회사는 보통 예산의 <b>${me[0]}%</b>로 써냈어요(최근 ${me[3]}번${me[2] > me[1] ? ` 중 대개 ${me[1]}~${me[2]}%` : ''}).`,
  ].filter(Boolean);
  if (!lines.length) return '';
  return `<div class="strat-sub">얼마나 깎을까 <small>배정예산 대비${c ? ` · 지난 제안 ${window.countText(c.low.n + c.high.n)}건` : ''}</small></div><ul class="after-list">${lines.map((l) => `<li>${l}</li>`).join('')}</ul>${c ? '<p class="note">잘하는 업체가 값을 덜 깎는 영향도 있어서, 높게 쓰면 이긴다는 뜻은 아니에요.</p>' : ''}`;
}
// 협상 계약의 기술평가 탈락(tech-fail.js). isInc: 우리가 직전 수행사인가
const riskOf = (org, isInc) => techRisk(store.strategy?.tech, org, store.profile.bizno, isInc);
const failedText = (b) => ((t) => (t && t[0] >= 5 && t[1] >= 2 && t[2] >= 0.3 ? `기술평가 탈락 ${t[0]}번 중 ${t[1]}번` : ''))(store.strategy?.tech?.cos?.[b]);
function techHtml(bid, st) {
  if (st.ch?.type !== 'nego') return '';
  const mine = !!store.profile.bizno && st.ch.inc === store.profile.bizno, r = riskOf(bid.org, mine), cut = bid.doc?.eval?.cutoff;
  if (!r) return '';
  const lines = [
    r.p != null && `우리 회사가 떨어질 가능성은 <b>${r.p}%</b>예요(요즘 협상 계약 평균 ${r.base}%).${mine ? ' 맡고 있던 업체는 거의 떨어지지 않아요.' : ''}`,
    r.org ? `이 기관은 지난 제안 ${window.countText(r.org[0])}건 중 ${r.org[1] ? `<b>${window.countText(r.org[1])}건</b>을 기술평가에서 떨어뜨렸어요.` : '기술평가에서 떨어뜨린 기록이 없어요.'}` : '이 기관은 지난 협상 기록이 적어 평균으로 봤어요.',
    r.p != null && (r.me ? `우리 회사는 지난 협상 입찰 ${window.countText(r.me[0])}번 중 ${r.me[1] ? `<b>${window.countText(r.me[1])}번</b> 떨어졌어요.` : '떨어진 적이 없어요.'}` : '우리 회사는 지난 협상 기록이 없어 처음 보는 업체로 계산했어요.'),
    cut && `공고문에 적힌 통과 기준은 기술 점수의 <b>${cut}%</b> 이상이에요.`,
  ].filter(Boolean);
  return `<div class="strat-sub">기술평가에서 떨어질 가능성 <small>${r.p == null ? `요즘 평균 ${r.base}% · ` : ''}점수가 기준에 못 미쳐 협상에서 빠지는 경우</small></div><ul class="after-list">${lines.map((l) => `<li>${l}</li>`).join('')}</ul>`;
}
const floorText = (f) => `이보다 낮게 쓰면 탈락해요. 같은 방식의 지난 입찰에서 업체 100곳 중 <b>${f.miss}곳</b>이 하한 미달로 떨어졌고, 여러 곳이 겨룬 ${f.n}건의 낙찰은 대개 하한 바로 위 <b>${pct2(f.p25)}~${pct2(f.p75)}</b>에서 나왔어요. 예정가격은 개찰할 때 정해져 미리 알 수 없어요.`;
// 앞서 유찰될 때 몇 곳이 왔나(scripts/fail-bias.mjs)
function wasText({ was: w, re }) {
  if (!w) return re ? '한 번 유찰돼 다시 나온 공고예요.' : '';
  const day = `${Number(w.d.slice(5, 7))}월 ${Number(w.d.slice(8, 10))}일에`;
  return w.n == null ? `${day} 유찰된 뒤 다시 나온 공고예요.` : w.n > 1 ? `${day} ${w.n}곳이 들어왔지만 유찰된 뒤 다시 나온 공고예요.`
    : `${day} ${w.n ? '한 곳만 응찰해' : '응찰한 업체가 없어'} 유찰된 뒤 다시 나온 공고예요.`;
}
const wasShort = (f) => (f.was?.n != null ? `앞서 ${f.was.n > 1 ? `${f.was.n}곳 참여` : f.was.n ? '한 곳만 응찰' : '응찰 없음'}` : f.was || f.re ? '한 번 유찰된 공고' : '');
// 유찰 가능성과 그 까닭
const failText = (f) => [
  f.past ? (f.past[0] === 1 ? (f.past[1] ? '이 기관의 비슷한 지난 공고도 유찰됐어요.' : '이 기관의 비슷한 지난 공고는 유찰되지 않았어요.') : f.past[0] === f.past[1] ? `이 기관의 비슷한 지난 공고 ${f.past[0]}건이 모두 유찰됐어요.` : f.past[1] ? `이 기관의 비슷한 지난 공고 ${f.past[0]}건 중 ${f.past[1]}건이 유찰됐어요.` : `이 기관의 비슷한 지난 공고 ${f.past[0]}건은 유찰된 적이 없어요.`) : '',
  wasText(f),
  !f.past && f.org ? `이 기관은 같은 방식의 공고 ${f.org[0]}건 중 ${f.org[1]}건이 유찰됐어요.` : '',
].filter(Boolean).join(' ');
// 유찰되면 어떻게 되나(scripts/after-fail.mjs). 유찰 가능성이 낮거나 값만 써내는 입찰이면 적지 않는다
const isReBid = (b) => !!b?.detail?.reNotice || /재공고/.test(b?.title || '');
// 재공고에 들어간 업체가 실제로 딴 비율을 처음 공고와 견준다(scripts/chance.mjs reRates)
function reWinText(inc) {
  const v = store.strategy?.chance?.re;
  if (!v || (inc && inc === store.profile.bizno)) return '';
  const k = inc ? 'inc' : 'none';
  return `직전 수행사가 ${inc ? '따로 있는' : '확인되지 않는'} 재공고에서는 참여한 업체의 ${v.again[k][1]}%가 땄어요(처음 공고는 ${v.first[k][1]}%). 유찰된 입찰은 빼고 셌어요.`;
}
// { head: 제목, lines: [한 줄씩] } 또는 null
function afterFail(org, fail, type, re, inc) {
  const a = store.strategy?.after, g = a?.orgs?.[org], r = a?.rounds;
  if (!a || !(fail?.p >= 20) || !['nego', 'ref'].includes(type)) return null;
  const lines = !r ? [] : re
    ? [`올해 재공고까지 유찰된 ${window.countText(r.again.n)}건 중 ${r.again.re}%만 다시 경쟁에 부쳤고, ${r.again.sole}%는 보통 ${r.again.soleDays}일 뒤 한 곳과 수의로 계약했어요.`, reWinText(inc)]
    : [`올해 처음 유찰된 ${window.countText(r.first.n)}건 중 ${r.first.re}%는 보통 ${r.first.reDays}일 뒤 재공고로 다시 개찰했어요. 재공고까지 유찰되면 다시 경쟁하는 일은 드물어요.`];
  if (g) {
    const [n, sole, comp, p] = g;
    lines.push(p < 20 ? `이 기관은 지난 유찰 사업 ${n}건 중 ${n - sole - comp}건의 최종 결과가 나라장터에 보이지 않아요. 기관에 직접 확인하는 편이 좋아요.`
      : sole ? `이 기관은 지난 유찰 사업 ${n}건 중 ${sole}건을 결국 한 곳과 수의로 계약했어요. 전체로 보면 상대의 ${a.same}%가 직전 수행사였어요.`
        : `이 기관은 지난 유찰 사업 ${n}건 중 수의계약으로 끝난 기록이 없어요.`);
  }
  const list = lines.filter(Boolean);
  return list.length ? { head: r && re ? '이번이 마지막 경쟁일 수 있어요' : '유찰되면 어떻게 되나요', lines: list } : null;
}
const sizeAmt = (x) => x.size?.v || x.lastAmount || x.avgAmount || 0; // 다음 규모(예상)
const eokF = (n) => (window.eokS ? window.eokS(n) : (n == null ? '-' : n >= 1e8 ? (n / 1e8).toFixed(1).replace('.0', '') + '억' : Math.round(n / 1e4).toLocaleString('ko-KR') + '만'));

function emptyProfile() {
  return { bizno: '', name: '', region: '', size: '', industries: [], directCodes: [], minAmount: 0, maxAmount: 0, kinds: [] };
}

const store = {
  strategy: null,
  companyIndex: null,
  coByBiz: new Map(),
  forecast: null,
  pending: {},
  errors: new Set(),
  profile: loadJson(PROFILE_KEY, emptyProfile()),
  saved: loadJson(SAVED_KEY, {}),
};
// 기존 버전에서 대기업 체크를 하지 않은 경우 실제 기업 규모는 알 수 없다.
if (store.profile.isLarge) store.profile.size = 'large';

function loadJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? { ...fallback, ...JSON.parse(raw) } : fallback;
  } catch {
    return fallback;
  }
}

function saveStorage(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

function notify(reason = 'change') {
  updateHeaderProfileBtn();
  window.dispatchEvent(new CustomEvent('bidstrategy:update', { detail: { reason } }));
}

// 같은 브라우저에서 다른 공고를 새 탭으로 열어도 저장 상태를 일치시킨다.
const refreshSaved = () => notify('saved');
window.addEventListener('storage', event => {
  if (event.key === PROFILE_KEY || event.key === null) {
    store.profile = loadJson(PROFILE_KEY, emptyProfile());
    if (store.profile.isLarge) store.profile.size = 'large';
    notify('profile');
  }
  if (event.key === SAVED_KEY || event.key === null) {
    store.saved = loadJson(SAVED_KEY, {});
    const memo = document.activeElement;
    if (memo?.matches('[data-save-memo]')) {
      memo.addEventListener('blur', refreshSaved, { once: true });
    } else notify('saved');
  }
});

// ---------- 데이터 지연 로드 ----------
async function fetchJson(key, path) {
  if (store[key]) return store[key];
  store.errors.delete(key);
  store.pending[key] ??= fetch(path, { cache: 'no-cache' })
    .then((r) => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
    .then((data) => {
      store[key] = data;
      if (key === 'companyIndex') {
        store.coByBiz = new Map((data.items || []).map((c) => [c.b, c]));
      }
      notify(key);
      return data;
    })
    .catch(() => {
      store.errors.add(key);
      notify(key);
      return null;
    })
    .finally(() => {
      delete store.pending[key];
      if (key === 'companyIndex' && profileModal?.classList.contains('show')) renderCompanySuggest($('pmCoSearch').value);
    });
  return store.pending[key];
}

function ensureOpenData() {
  const bids = window.state?.items;
  if (bids?.length) {
    let changed = false;
    for (const bid of bids) {
      const entry = store.saved[bid.id];
      if (!entry) continue;
      // 예전에 저장한 공고는 비교할 기준이 없으니 지금 모습을 기준으로 삼는다.
      if (!entry.seen) { entry.seen = seenSnapshot(bid); changed = true; }
      if (entry.title) continue;
      Object.assign(entry, bidSnapshot(bid));
      changed = true;
    }
    if (changed) saveStorage(SAVED_KEY, store.saved);
  }
  fetchJson('strategy', 'data/strategy.json');
  // 업체 색인(1.8MB)은 회사 정보 칩·추천·검색에만 쓰여서, 내 회사를 고른 게 아니면 화면이 한가할 때 받는다.
  const loadIndex = () => fetchJson('companyIndex', 'data/company-index.json');
  if (store.companyIndex || store.pending.companyIndex) return;
  if (store.profile.bizno) loadIndex();
  else if (window.requestIdleCallback) requestIdleCallback(loadIndex, { timeout: 2500 });
  else setTimeout(loadIndex, 1200);
}

// ---------- 우리 회사 프로필 · 적합도 판정 ----------
function profileConfiguredByUser(p = store.profile) {
  return !!(p.bizno || p.name || p.region || p.size || p.industries.length || p.directCodes.length || p.minAmount || p.maxAmount || p.kinds.length);
}

// 보유 업종: 직접 고른 것이 있으면 그것, 없으면 고른 회사의 조달청 등록 업종(업체 색인 ic).
function companyIndustryCodes(bizno) {
  const ic = bizno && store.coByBiz?.get(bizno)?.ic;
  return ic ? ic.split(',') : [];
}
function ownedIndustries(p = store.profile) {
  if (p.industries.length) return { codes: p.industries, auto: false };
  const codes = companyIndustryCodes(p.bizno);
  return { codes, auto: codes.length > 0 };
}

function evaluateFit(bid, now = Date.now()) {
  const p = store.profile;
  if (!profileConfiguredByUser()) return { active: false, status: 'neutral', reasons: [], missingRegions: [], missingDirect: [] };

  const reasons = [];
  const add = (tone, label, text) => reasons.push({ tone, label, text });
  const end = bid._bidDeadline ?? window.parseDeadline(bid.deadline);
  const registration = bid._regDeadline ?? window.parseDeadline(bid.detail?.regDeadline);
  if (end != null && end < now) add('bad', '입찰 마감', '입찰서 제출 기한이 지났어요.');
  else if (end == null) add('warn', '입찰 마감', '입찰서 제출 기한을 원문에서 확인');
  if (registration != null && registration < now) add('warn', '등록 마감', '신규 참가등록 종료 · 기존 등록 여부 확인');
  else if (registration == null) add('warn', '참가등록', '등록 기한을 원문에서 확인');

  const reqRegions = [...new Set([...(bid.regions || []), ...(bid.doc?.regionReq || [])])];
  const missingRegions = [];
  if (reqRegions.length) {
    const allowed = reqRegions.join('·');
    if (!p.region) add('warn', '지역', allowed + ' 제한 · 본점 소재지 미입력');
    else if (!reqRegions.includes(p.region)) {
      missingRegions.push(...reqRegions);
      const joint = bid.detail?.joint || '';
      const definite = /불허|불가/.test(joint) && bid.regions?.length;
      add(definite ? 'bad' : 'warn', '지역', allowed + ' 제한 · 본점 ' + p.region + (definite ? ' · 공동수급 불허' : ' · 공동수급 조건 확인'));
    } else if ([bid.regions, bid.doc?.regionReq].some(regions => regions?.length && !regions.includes(p.region))) {
      add('warn', '지역', '지역 정보가 달라요. 공고문에서 본점 소재지 조건 확인');
    } else add('ok', '지역', p.region + ' 소재');
  } else if (!bid.regions) add('warn', '지역', '지역 제한 정보 미수집');
  if (bid.doc?.regionDuty) add('warn', '공동수급', '지역 업체 의무 참여 범위 확인');

  // 제한 그룹에는 선택 가능한 업종도 있다. 일부 코드가 없을 때는 미충족으로 단정하지 않는다.
  const licenses = bid.licenses || [];
  const required = [...new Set(licenses.map(l => l.name.match(/\/\s*(\d{4})\s*$/)?.[1]))];
  const owned = ownedIndustries(p);
  const unlisted = required.filter(code => !owned.codes.includes(code));
  const src = owned.auto ? ' (조달청 등록 업종 기준)' : '';
  if (!licenses.length) add('warn', '등록 업종', '업종 코드 원문 확인');
  // 공고문이 '또는'이면 하나만 있어도 되고, '모두'면 둘 다 있어야 한다(과거 참여 480건이 모두 둘 다 보유).
  else if (unlisted.length && bid.doc?.lic === 'any' && required.length === 2 && unlisted.length < 2) {
    add('ok', '등록 업종', required.filter(code => owned.codes.includes(code)).join(' · ') + ' 일치 · 둘 중 하나면 됨' + src);
  } else if (unlisted.length && bid.doc?.lic === 'all' && required.length === 2 && owned.codes.length) {
    const alone = /불허|불가/.test(bid.detail?.joint || '');
    add(alone ? 'bad' : 'warn', '등록 업종', unlisted.join(' · ') + ' 없음 · ' + required.join('과 ') + ' 모두 필요' + (alone ? ' · 공동수급 불허' : ' · 공동수급 조건 확인') + src);
  } else if (unlisted.length) {
    const codes = unlisted.filter(Boolean).join(' · ');
    add('warn', '등록 업종', (codes ? codes + ' ' : '') + (owned.codes.length ? '보유 업종에 없음 · 공고문 확인' + src : '보유 정보 미입력'));
  } else add('ok', '등록 업종', required.join(' · ') + ' 일치' + src);

  const directReqs = bid.doc?.direct || [];
  const missingDirect = directReqs.filter(d => !d.code || !p.directCodes.includes(d.code));
  if (missingDirect.length) {
    const excerpt = missingDirect.map(d => d.code ? d.name || d.code : '품목 번호 원문 확인').join(', ');
    add('warn', '직접생산', excerpt + (missingDirect.some(d => d.code) ? ' · 보유 여부 확인' : ''));
  } else if (directReqs.length) {
    add('ok', '직접생산', directReqs.map(d => d.name || d.code).join(', ') + ' 일치');
  }
  if (!bid.doc) add('warn', '첨부 문서', '자격 조건을 추출하지 못했어요. 공고문 확인');
  else if (bid.doc.skipped?.some(name => /공고|제안요청|참가자격/.test(name))) add('warn', '첨부 문서', '분석하지 못한 공고문 또는 첨부 조건 확인');

  const { smeOnly, noLarge, noMid } = bid.doc?.checks || {};
  if (smeOnly || noLarge) {
    const restriction = smeOnly || (noMid ? '대기업·중견기업 참여 제한' : '대기업 참여 제한');
    if (!p.size) add('warn', '기업 규모', restriction + ' · 규모 미입력');
    else {
      const size = COMPANY_SIZES[p.size];
      const mismatch = p.size === 'large' || (noMid && p.size === 'midsize') || (smeOnly && (p.size === 'midsize' || (p.size === 'medium' && smeOnly.startsWith('소기업'))));
      if (mismatch) add('bad', '기업 규모', restriction + ' · 우리 회사 ' + size);
      else if (p.size === 'midsize') add('warn', '기업 규모', '중견기업 참여 조건 원문 확인');
      else add('ok', '기업 규모', size + ' 일치');
    }
  }
  if (bid.doc?.eval?.briefingMandatory) add('warn', '설명회', '참석 의무와 일시 확인');

  if (bid.amount == null && (p.minAmount || p.maxAmount)) add('info', '관심 금액', '추정가격 미확인');
  else if (p.minAmount && bid.amount < p.minAmount) add('info', '관심 금액', '최소 ' + eokF(p.minAmount) + ' 미만');
  else if (p.maxAmount && bid.amount > p.maxAmount) add('info', '관심 금액', '최대 ' + eokF(p.maxAmount) + ' 초과');
  const kind = window.kindOf(bid);
  if (p.kinds.length && !p.kinds.includes(kind)) add('info', '관심 분야', window.KINDS[kind] + ' · 설정한 분야 외');

  const issue = reasons.find(r => r.tone === 'bad') || reasons.find(r => r.tone === 'warn') || reasons.find(r => r.tone === 'info');
  const status = !issue ? 'fit' : issue.tone === 'bad' ? 'no' : 'check';
  return { active: true, status, reasons, missingRegions, missingDirect, issue };
}

// ---------- 공동수급 후보 ----------
function recommendPartners(bid) {
  const jointStr = bid.detail?.joint || '';
  if (!jointStr || /불허|불가/.test(jointStr)) return { allowed: false, items: [] };
  const idx = store.companyIndex?.items;
  if (!idx?.length) return { allowed: true, loading: true, items: [] };

  const p = store.profile;
  const myBiz = p.bizno || '';
  const myCo = myBiz ? store.coByBiz.get(myBiz) : null;
  const myPartners = new Set(myCo?.p || []);
  const reqRegions = [...new Set([...(bid.regions || []), ...(bid.doc?.regionReq || [])])];
  const needRegions = reqRegions.includes(p.region) ? [] : reqRegions;
  const found = store.strategy?.byBid?.[bid.id]?.mates || {}, check = store.strategy?.mates;
  if (!check) return { allowed: true, items: [] };
  const mates = [];
  // 근거마다 '실제로 함께한 비율'이 뚜렷한 곳만 추천한다. 이 기관에 참여한 적만 있는 곳은 2%라 넣지 않는다.
  for (const b of new Set([...(found.m || []), ...(found.w || []), ...(found.j || []), ...myPartners])) {
    const c = store.coByBiz.get(b);
    if (!c || b === myBiz || c.x || idleMonths(c) >= 24) continue;
    if (needRegions.length && !needRegions.includes(c.r)) continue;
    const tier = mateTier({ partner: myPartners.has(b), member: found.m?.includes(b), lead: found.w?.includes(b), joined: found.j?.includes(b), org: (c.o || []).includes(bid.org) });
    const real = check.tiers[tier]?.real;
    if (!MATE_LABEL[tier] || !(real >= MATE_MIN)) continue;
    mates.push({ bizno: b, name: c.n, wins: c.w, real, tags: [...(idleMonths(c) >= IDLE_MONTHS ? ['최근 1년 입찰 없음'] : []), MATE_LABEL[tier], c.r ? `${c.r} 소재` : ''].filter(Boolean) });
  }
  mates.sort((a, b) => b.real - a.real || b.wins - a.wins);
  return { allowed: true, needRegions, items: mates.slice(0, 5) };
}

// ---------- 관심 공고 ----------
function getSaved(id) {
  return store.saved[id] || null;
}

function savedCount() {
  return Object.keys(store.saved).length;
}

// 저장할 때(또는 '확인' 누를 때) 본 공고 모습. 지금 공고와 비교해 무엇이 바뀌었는지 알려 준다.
function seenSnapshot(bid) {
  return { ord: bid.ord || '', title: bid.title || '', deadline: bid.deadline || '', regDeadline: bid.detail?.regDeadline || '', amount: bid.amount || 0, files: (bid.detail?.files || []).length, at: new Date().toISOString() };
}
const mdhm = (s) => { const m = String(s || '').match(/^\d{4}-(\d{2})-(\d{2})(?:[ T](\d{2}:\d{2}))?/); return m ? `${Number(m[1])}.${Number(m[2])}${m[3] ? ' ' + m[3] : ''}` : '없음'; };
const eokShort = (n) => (!n ? '-' : n >= 1e8 ? `${(n / 1e8).toFixed(n >= 1e10 ? 0 : 1).replace('.0', '')}억` : `${Math.round(n / 1e4).toLocaleString('ko-KR')}만`);
function savedChanges(id) {
  const seen = store.saved[id]?.seen;
  const bid = window.state?.items?.find((x) => x.id === id);
  if (!seen || !bid) return [];
  const now = seenSnapshot(bid), out = [];
  if (now.ord && seen.ord && now.ord !== seen.ord) out.push(`정정·재공고 (${Number(now.ord)}차)`);
  if (now.deadline !== seen.deadline) out.push(`입찰 마감 ${mdhm(seen.deadline)} → ${mdhm(now.deadline)}`);
  if (now.regDeadline !== seen.regDeadline && seen.regDeadline) out.push(`참가등록 마감 ${mdhm(seen.regDeadline)} → ${mdhm(now.regDeadline)}`);
  if (now.amount !== seen.amount && seen.amount) out.push(`추정가격 ${eokShort(seen.amount)} → ${eokShort(now.amount)}`);
  if (now.files > seen.files) out.push(`첨부 ${now.files - seen.files}개 추가`);
  if (now.title !== seen.title && seen.title) out.push('공고명 바뀜');
  return out;
}
function ackSaved(id) {
  const bid = window.state?.items?.find((x) => x.id === id);
  if (!bid || !store.saved[id]) return;
  writeSaved(id, { seen: seenSnapshot(bid) });
  notify('saved');
}

function bidSnapshot(bid) {
  return { title: bid.title, org: bid.org, deadline: bid.deadline, regDeadline: bid.detail?.regDeadline, amount: bid.amount };
}

// 다른 탭에서 쓴 메모와 진행 단계를 보존하고, 최신 목록에서 사라져도 공고를 식별할 수 있게 한다.
function writeSaved(id, changes) {
  const latest = loadJson(SAVED_KEY, {});
  const previous = latest[id];
  if (changes) {
    const bid = window.state?.items.find(x => x.id === id);
    latest[id] = {
      stage: 'review', memo: '', savedAt: new Date().toISOString(),
      ...(!previous?.seen && bid ? { seen: seenSnapshot(bid) } : {}),
      ...previous, ...(bid ? bidSnapshot(bid) : {}), ...changes,
    };
  } else {
    if (previous?.memo?.trim() && !window.confirm('관심 공고에서 해제하면 작성한 메모도 지워져요. 해제할까요?')) return false;
    delete latest[id];
  }
  if (!saveStorage(SAVED_KEY, latest)) {
    if (!store.errors.has('saved')) window.alert('관심 공고를 저장하지 못했어요. 브라우저 저장 공간과 권한을 확인해 주세요.');
    store.errors.add('saved');
    return false;
  }
  store.errors.delete('saved');
  store.saved = latest;
  return true;
}

function toggleSave(id, stage = 'review') {
  return setSaveStage(id, getSaved(id) ? '' : stage);
}

function setSaveStage(id, stage) {
  if (stage && !Object.hasOwn(STAGES, stage)) return false;
  if (!writeSaved(id, stage ? { stage } : null)) return false;
  notify('saved');
  return true;
}

function setSaveMemo(id, memo) {
  const text = String(memo ?? '').slice(0, 200);
  if (!writeSaved(id, { memo: text })) return false;
  window.dispatchEvent(new CustomEvent('bidmemo:update', { detail: { id, memo: text } }));
  return true;
}

// ---------- CSV / ICS 내보내기 ----------
function downloadBlob(filename, content, mime) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function exportCsv(rows, filename = 'public-bids.csv') {
  const headers = ['공고번호', '사업명', '발주기관', '분야', '추정가격(원)', '참가등록마감', '입찰마감', '계약방법', '낙찰방법', '지역제한', '관심상태', '메모', '과거 수주사', '과거 낙찰자 투찰률 중앙값', '투찰률 집계 범위', '투찰률 표본 수', '나라장터URL'];
  const escCsv = (v) => {
    const s = String(v ?? '').replace(/[\r\n]+/g, ' ').replace(/^([\s]*[=+@-])/, "'$1");
    return /[",]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines = [headers.map(escCsv).join(',')];
  for (const x of rows) {
    const sv = getSaved(x.id);
    const st = store.strategy?.byBid?.[x.id];
    const kind = window.KINDS?.[window.kindOf?.(x)] || '';
    const regions = [...new Set([...(x.regions || []), ...(x.doc?.regionReq || [])])].join('/');
    lines.push([
      x.id, x.title, x.org, kind, x.amount ?? '',
      x.detail?.regDeadline || '', x.deadline || '', x.method || '',
      x.detail?.award || '', regions || (x.regions ? '제한 정보 없음' : '미수집'),
      sv ? (STAGES[sv.stage]?.label || sv.stage) : '', sv?.memo || '',
      st?.incumbent ? `${st.incumbent.name} (${st.incumbent.type !== 'regular' ? '유사 사업' : '동일 기관'})` : '',
      st?.pricing?.median != null ? `${st.pricing.median}%` : '',
      st?.pricing?.scope || '', st?.pricing?.n ?? '',
      x.url || '',
    ].map(escCsv).join(','));
  }
  downloadBlob(filename, '\uFEFF' + lines.join('\r\n'), 'text/csv;charset=utf-8');
}

function fmtIcsUtc(ms) {
  const d = new Date(ms);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}${p(d.getUTCMonth() + 1)}${p(d.getUTCDate())}T${p(d.getUTCHours())}${p(d.getUTCMinutes())}00Z`;
}

function escIcs(s) {
  return String(s ?? '').replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/,/g, '\\,').replace(/;/g, '\\;');
}

function exportIcs(rows, filename = 'public-bids-deadlines.ics') {
  const nowStamp = fmtIcsUtc(Date.now());
  const events = [];
  for (const x of rows) {
    const pushEv = (uid, title, ms, desc, url) => {
      if (!ms || Number.isNaN(ms)) return;
      events.push([
        'BEGIN:VEVENT',
        `UID:${uid}@public-bid-board`,
        `DTSTAMP:${nowStamp}`,
        `DTSTART:${fmtIcsUtc(ms - 3600000)}`,
        `DTEND:${fmtIcsUtc(ms)}`,
        `SUMMARY:${escIcs(title)}`,
        `DESCRIPTION:${escIcs(desc)}`,
        url ? `URL:${url}` : '',
        'BEGIN:VALARM', 'ACTION:DISPLAY', 'TRIGGER:-P1D', 'DESCRIPTION:마감 하루 전 알림', 'END:VALARM',
        'END:VEVENT',
      ].filter(Boolean).join('\r\n'));
    };
    const portalMs = x._portal ?? window.parseDeadline?.(x.deadline), preMs = window.BidSubmit?.dueMs(x.doc?.pre);
    const regMs = x._regDeadline ?? window.parseDeadline?.(x.detail?.regDeadline);
    const desc = `${x.org} · 추정가격 ${window.won ? window.won(x.amount) : ''} · ${x.url || ''}`;
    if (portalMs) pushEv(`${x.id}-bid`, `[입찰마감] ${x.title}`, portalMs, desc, x.url);
    if (x._due) pushEv(`${x.id}-visit`, `[제안서 방문제출] ${x.title}`, x._due, desc, x.url);
    if (preMs) pushEv(`${x.id}-pre`, `[자격서류 제출] ${x.title}`, preMs, desc, x.url);
    if (regMs) {
      pushEv(`${x.id}-reg`, `[참가등록마감] ${x.title}`, regMs, desc, x.url);
    }
  }
  if (!events.length) {
    window.alert('선택한 공고에 확인된 입찰·참가등록 마감 시각이 없어요.');
    return;
  }
  const ics = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//public-bid-board//KO', 'CALSCALE:GREGORIAN', ...events, 'END:VCALENDAR'].join('\r\n');
  downloadBlob(filename, ics, 'text/calendar;charset=utf-8');
}

// 예상 발주일은 과거 개찰 시기로 짐작한 날짜라 시각이 없다: 종일 일정으로 넣고, 아직 지나지 않은 알림만 단다.
function exportForecastIcs(item) {
  const day = String(item.expectedDate || '').replace(/-/g, '');
  if (!/^\d{8}$/.test(day)) return;
  const next = new Date(Date.UTC(+day.slice(0, 4), +day.slice(4, 6) - 1, +day.slice(6, 8) + 1));
  const nextDay = next.toISOString().slice(0, 10).replace(/-/g, '');
  const month = `${Number(day.slice(4, 6))}월`;
  const desc = [
    `${item.org} · 예상 규모 ${eokF(sizeAmt(item) || null)}${item.incumbent ? ` · 최근 수주사 ${item.incumbent.name}` : ''}`,
    `과거 ${item.cycles}회 발주 시기로 짐작한 날짜예요.${item.rangeFrom ? ` 공고될 만한 범위는 ${fmtMd(item.rangeFrom)}~${fmtMd(item.rangeTo)}이고,` : ''}${item.acc ? ` 비슷한 사업은 10건 중 ${Math.round(item.acc.hit14 / 10)}건이 ±2주 안에 공고됐어요.` : ''} 나라장터에서 확인하세요.`,
  ].join('\n');
  const alarms = [];
  if (item.daysUntil > 14) alarms.push('BEGIN:VALARM', 'ACTION:DISPLAY', 'TRIGGER:-P13DT15H', 'DESCRIPTION:예상 발주 2주 전 · 제안 준비 시작', 'END:VALARM');
  alarms.push('BEGIN:VALARM', 'ACTION:DISPLAY', 'TRIGGER:PT9H', 'DESCRIPTION:오늘쯤 공고 예상 · 나라장터 확인', 'END:VALARM');
  const ics = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//public-bid-board//KO', 'CALSCALE:GREGORIAN', 'BEGIN:VEVENT',
    `UID:fc-${item.id}@public-bid-board`,
    `DTSTAMP:${fmtIcsUtc(Date.now())}`,
    `DTSTART;VALUE=DATE:${day}`,
    `DTEND;VALUE=DATE:${nextDay}`,
    'TRANSP:TRANSPARENT',
    `SUMMARY:${escIcs(`[${month} 예상 공고] ${item.title}`)}`,
    `DESCRIPTION:${escIcs(desc)}`,
    ...alarms,
    'END:VEVENT', 'END:VCALENDAR',
  ].join('\r\n');
  downloadBlob(`forecast-${item.id}.ics`, ics, 'text/calendar;charset=utf-8');
}

// ---------- UI 렌더링: 목록 행 뱃지 ----------
function renderRowBadges(bid) {
  const out = [];
  const sv = getSaved(bid.id);
  if (sv) {
    const st = STAGES[sv.stage] || STAGES.review;
    out.push(`<span class="flag saved ${st.cls}">★ ${st.label}</span>`);
  }
  const fit = evaluateFit(bid);
  if (fit.status === 'fit') out.push('<span class="flag fit-ok">입력 조건 일치</span>');
  else if (fit.issue && !['등록 마감', '입찰 마감'].includes(fit.issue.label)) {
    const message = fit.issue.tone === 'info' ? '관심 조건 외' : fit.issue.label + ' 확인';
    out.push(`<span class="flag ${fit.status === 'no' ? 'bad' : 'fit-check'}">${escH(message)}</span>`);
  }
  const inc = store.strategy?.byBid?.[bid.id]?.incumbent;
  if (inc && inc.type !== 'regular') out.push(`<span class="flag inc" title="지난번 비슷한 사업을 맡은 업체 ${escH(inc.name)}">지난번 ${escH(shortCo(inc.name))}</span>`);
  if (bid.doc?.eval?.briefingMandatory && fit.issue?.label !== '설명회') out.push('<span class="flag bad">설명회 확인</span>');
  return out.join('');
}

// 여러 번 왔던 업체가 바로 앞 비슷한 사업에도 왔는지
const lastText = (r) => (r.last == null ? '' : r.last === 2 ? ' · 지난번엔 공동으로 참여' : r.last ? ' · 지난번에도 참여' : ' · 지난번엔 안 옴');
// 목록 오른쪽, 금액 아래: 회사를 골랐으면 낙찰 확률, 아니면 예상 참여 업체 수
function rowOdds(bid) {
  const w = winChance(bid);
  if (w?.mine && w.score != null) return `<small class="rodds ${w.blocked ? '' : w.tone}" title="우리 회사가 참여하면 낙찰될 확률">${w.blocked ? '참가 어려움' : `낙찰 확률 ${w.score}%`}</small>`;
  const keep = w?.sole && store.strategy?.byBid?.[bid.id]?.keep;
  if (keep) return `<small class="rodds" title="수의시담: 직전 수행사가 그대로 맡을 확률">${keep.b === store.profile.bizno ? '우리가 유지' : '기존 업체'} ${keep.p}%</small>`;
  const c = w?.sole ? null : store.strategy?.byBid?.[bid.id]?.pricing?.come;
  return c ? `<small class="rodds" title="예상 참여 업체 수: 대개 ${c.lo === c.hi ? c.lo : `${c.lo}~${c.hi}`}곳">${c.mid}곳 예상</small>` : '';
}

// ---------- 상세 맨 위 '한눈에': 이 사이트가 계산한 숫자를 먼저 보여 준다. 누르면 근거로 간다 ----------
const ringSvg = (v) => `<svg class="ring" viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="27"/><circle class="on" cx="32" cy="32" r="27" pathLength="100" stroke-dasharray="${v} 100"/></svg>`;
function renderGlance(bid) {
  if (!store.strategy) return store.errors.has('strategy') ? '' : '<section class="glance wait" aria-hidden="true"></section>';
  const st = store.strategy.byBid?.[bid.id];
  if (!st) return '';
  const w = winChance(bid), pr = st.pricing || {}, sole = !!w?.sole || st.ch?.type === 'sole', me = store.profile.bizno;
  const cell = (k, v, sub = '') => `<button type="button" data-jump="evidence"><small>${k}</small><b>${v}</b>${sub ? `<span>${sub}</span>` : ''}</button>`;
  const cells = sole ? [] : [
    pr.come && cell('예상 참여', `${pr.come.mid}곳`, pr.come.hi > pr.come.lo ? `대개 ${pr.come.lo}~${pr.come.hi}곳` : ''),
    st.fail && cell('유찰 가능성', `${st.fail.p}%`, wasShort(st.fail)),
    pr.floor ? cell('낙찰하한율', pctF(pr.floor.rate), '예정가격 대비')
      : ((r) => (r ? (r.p != null ? cell('기술평가 탈락', `${r.p}%`, `평균 ${r.base}%`) : cell('기술평가 탈락', `${r.base}%`, '요즘 평균')) : pr.n > 0 && pr.median != null ? cell('과거 낙찰률', pct2(pr.median), `${pr.n}건의 가운데값`) : ''))(st.ch?.type === 'nego' ? riskOf(bid.org, !!me && st.ch.inc === me) : null),
  ].filter(Boolean);
  const inc = st.incumbent && st.incumbent.type !== 'regular' ? st.incumbent : null;
  const mine = inc && inc.bizno === me;
  const who = inc ? `<p class="gl-inc"><span>직전 수행사</span>${store.coByBiz && !store.coByBiz.has(inc.bizno) ? `<b>${escH(shortCo(inc.name))}</b>` : `<a class="co" href="#company/${escH(inc.bizno)}">${escH(shortCo(inc.name))}</a>`}<em>${mine ? '우리 회사' : [st.annual?.incumbent?.bizno === inc.bizno && st.annual.history[0].bizno && st.annual.incumbent.streak >= 2 ? `${st.annual.incumbent.streak}번 연속 수주` : '', !sole && st.annual?.takeover ? `수행사가 바뀔 확률 ${st.annual.takeover.real}%` : '', inc.prevParticipants ? `지난번 ${inc.prevParticipants}곳 참여` : ''].filter(Boolean).join(' · ')}</em></p>`
    : !sole && st.ch && !st.ch.inc ? '<p class="gl-inc"><span>직전 수행사</span><em>기록에서 찾지 못했어요</em></p>' : '';
  const keep = sole ? st.keep : null;
  const main = keep ? `<div class="gl-main sole ${keep.b === me ? 'good' : ''}"><button type="button" class="gl-ring" data-jump="evidence" aria-label="${keep.b === me ? '우리 회사' : '직전 수행사'}가 그대로 맡을 확률 ${keep.p}% · 근거 보기">${ringSvg(keep.p)}<b>${keep.p}<i>%</i></b></button>
      <div><b>수의시담</b><small>한 곳을 정해 협의하는 공고예요. ${keep.b === me ? '우리 회사' : '직전 수행사'}가 그대로 맡을 확률이에요.</small></div></div>`
    : sole ? '<div class="gl-main sole"><div><b>수의시담</b><small>한 곳을 정해 협의하는 공고예요</small></div></div>'
    : w?.score != null ? `<div class="gl-main ${w.tone}"><button type="button" class="gl-ring" data-jump="evidence" aria-label="낙찰 확률 ${w.score}% · 근거 보기">${ringSvg(w.score)}<b>${w.score}<i>%</i></b></button>
      <div><b>${escH(w.label)}</b><small>${w.mine ? '우리 회사가 참여하면' : '보통 업체가 참여하면'} 낙찰될 확률</small>${w.mine ? '' : '<button type="button" class="linkish" data-open-profile>우리 회사로 계산</button>'}</div></div>` : '';
  if (!main && !cells.length && !who) return '';
  return `<section class="glance" aria-label="입찰노트가 계산한 숫자">${main}${cells.length ? `<div class="gl-cells">${cells.join('')}</div>` : ''}${who}</section>`;
}

// ---------- 수주 가능성 ----------
// scripts/chance.mjs 가 과거 개찰로 배운 확률 모델을 그대로 계산한다. 점수(score)는 '참여했을 때 낙찰될 확률(%)'.
// 회사를 고르지 않으면 직전 수행사가 아닌 '보통 참여 업체'로 계산한다.
const sigmoid = (z) => 1 / (1 + Math.exp(-z));
// ch 를 따로 주면(공고 전 예측) 그 조건으로 계산한다.
function winChance(bid, ch = store.strategy?.byBid?.[bid.id]?.ch) {
  const model = store.strategy?.chance;
  if (!model || !ch) return null;
  const end = bid._dl ?? window.parseDeadline?.(bid.deadline || bid.detail?.opening); // 입찰 마감일이 없으면 개찰일
  if (end != null && end < Date.now()) return null; // 마감된 공고는 어림하지 않는다
  if (ch.type === 'sole') return { score: null, tone: 'none', label: '수의시담', factors: [], sole: true };
  const p = store.profile;
  const me = p.bizno ? store.coByBiz?.get(p.bizno) : null;
  const F = model.features, at = (k) => F.indexOf(k);
  const x = [...ch.x, ...model.typical.slice(ch.x.length)];
  const isInc = !!me && ch.inc === me.b;
  if (me) {
    const kind = window.kindOf?.(bid);
    x[at('meInc')] = +isInc;
    x[at('meIncSim')] = isInc ? ch.sim - 0.8 : 0;
    const w = me.w || 0;
    x[at('meRate')] = Math.log((w + 1) / (Math.max(me.t || 0, w) - w + 3)); // chance.mjs 의 vector 와 같은 식
    x[at('meOrg')] = +!!me.wo?.includes(bid.org);
    x[at('meKind')] = +!!(kind && me.wk?.includes(kind));
    x[at('meSize')] = isInc ? 0 : sizeGap(bid.amount, me.lm, me.ln);
    if (isInc) x[at('otherInc')] = x[at('otherIncCrowd')] = x[at('otherIncSim')] = 0;
  }
  const prob = (v) => sigmoid(v.reduce((a, n, i) => a + n * model.w[i], 0));
  const pr = prob(x);
  // 요인별 효과: 그 조건만 '보통'으로 바꿨을 때와의 차이(%p)
  const f = [];
  const effect = (keys, text, neutral = {}) => {
    const v = x.slice();
    for (const k of keys) v[at(k)] = neutral[k] ?? 0;
    const d = Math.round((pr - prob(v)) * 100);
    if (d) f.push({ pts: d, text });
  };
  const typ = Object.fromEntries(F.map((k, i) => [k, model.typical[i]]));
  if (isInc) effect(['meInc', 'meIncSim'], '직전 유사 사업을 우리 회사가 수행');
  else if (ch.inc) effect(['otherInc', 'otherIncCrowd', 'otherIncSim'], `직전 수행사 ${shortCo(ch.incName)} 있음${ch.prevN ? ` · 지난번 ${ch.prevN}곳 참여` : ''}`);
  if (ch.type === 'price') effect(['price'], '적격심사·최저가라 참여 업체가 많음');
  if (ch.type === 'small') effect(['small'], '소액 견적이라 참여 업체가 많음');
  if (x[at('re')]) effect(['re'], '재공고 · 앞선 입찰에서 낙찰자가 없었음');
  if (me) {
    effect(['meRate'], me.t ? `우리 회사 ${me.t}번 참여해 ${me.w || 0}번 수주` : '우리 회사 입찰 이력 없음', typ);
    const times = me.lm && bid.amount ? bid.amount / Math.exp(me.lm) : 1; // 평소 규모의 몇 배
    if (times >= 1.5) effect(['meSize'], `평소 참여하던 규모의 ${times < 10 ? times.toFixed(1) : Math.round(times)}배`);
    else if (times <= 0.67) effect(['meSize'], '평소 참여하던 규모보다 작은 사업');
    if (x[at('meOrg')]) effect(['meOrg'], '이 기관에서 수주한 적 있음');
    if (x[at('meKind')]) effect(['meKind'], '같은 분야 수주 실적 있음');
  }
  const fit = evaluateFit(bid);
  const blocked = fit.active && fit.status === 'no';
  const score = Math.max(1, Math.min(99, Math.round(pr * 100)));
  if (blocked) f.unshift({ pts: 0, text: `참가 자격 문제: ${fit.issue?.text || ''}` });
  const tone = blocked ? 'low' : score >= 40 ? 'good' : score >= 15 ? 'mid' : 'low';
  const label = blocked ? '참가 어려움' : tone === 'good' ? '해볼 만함' : tone === 'mid' ? '가능성 보통' : ch.inc && !isInc && !((store.strategy?.byBid?.[bid.id]?.pricing?.come?.mid ?? 1) > 2) ? '기존 업체가 유리' : '가능성 낮음';
  return { score, sort: blocked ? 0 : pr * 100, tone, label, factors: f, mine: !!me, blocked };
}

// 수의시담: 떼어 둔 최근 1년에서 조건이 비슷한 수의시담이 실제로 직전 수행사와 계약한 비율(scripts/sole-keep.mjs)
function keepHtml(bid, st) {
  const k = st.keep, base = store.strategy.keep?.base;
  const why = [k.sim >= 0.9 ? '지난 사업과 이름이 거의 같아요' : k.sim >= 0.7 ? '지난 사업과 이름이 비슷해요' : '지난 사업과 이름이 조금 달라요',
    k.won ? `이 업체가 ${k.won >= 3 ? '세 번 넘게' : '두 번'} 맡았어요` : '', k.other ? '다른 업체가 맡은 적도 있어요' : ''].filter(Boolean).join(' · ');
  return `<div class="winc none"><div class="winc-h"><div><strong>${k.b === store.profile.bizno ? '우리 회사가' : escH(iga(shortCo(st.incumbent.name)))} 그대로 맡을 확률 ${k.p}%</strong><span>한 곳을 정해 협의하는 수의시담이라 낙찰 확률 대신 보여 줘요. ${why}.</span></div></div>
    <p class="note">최근 1년의 비슷한 수의시담 ${k.n}건 가운데 실제로 직전 수행사와 계약한 비율이에요.${base ? ` 수의시담 전체로는 ${base}%예요.` : ''}</p></div>`;
}

function winChanceHtml(bid) {
  const w = winChance(bid);
  if (!w) return '';
  if (w.sole && store.strategy.byBid[bid.id].keep) return keepHtml(bid, store.strategy.byBid[bid.id]);
  if (w.sole) return `<div class="winc none"><div class="winc-h"><div><strong>수의시담 공고</strong><span>한 곳을 정해 협의하는 절차라 낙찰 확률을 내지 않아요.</span></div></div></div>`;
  const c = store.strategy.chance.check;
  const bin = c.bins.find((b) => w.score >= b.from && w.score < b.to) || c.bins.at(-1);
  const top = Math.max(1, ...w.factors.map((x) => Math.abs(x.pts)));
  const fx = w.factors.slice().sort((a, b) => (a.pts === 0 ? -1 : b.pts === 0 ? 1 : Math.abs(b.pts) - Math.abs(a.pts)))
    .map((x) => `<li class="${x.pts > 0 ? 'up' : x.pts < 0 ? 'down' : 'stop'}"><span>${escH(x.text)}</span><i aria-hidden="true">${x.pts ? `<s style="width:${Math.max(4, (Math.abs(x.pts) / top) * 50)}%"></s>` : ''}</i><b>${x.pts ? `${x.pts > 0 ? '+' : '−'}${Math.abs(x.pts)}%p` : '!'}</b></li>`).join('');

  return `<div class="winc ${w.tone}">
    <div class="winc-h"><strong>낙찰 확률 ${w.score}%</strong><span>${w.mine ? '우리 회사가 참여할 때' : '보통 업체가 참여할 때'} · ${escH(w.label)}</span>${w.mine ? '' : '<button type="button" class="winc-set" data-open-profile>우리 회사로 계산</button>'}</div>
    ${fx ? `<ul class="winc-f">${fx}</ul>` : ''}
    <p class="winc-note">과거 응찰 ${window.countText(store.strategy.chance.n)}건으로 계산했어요.${bin.n >= 50 ? ` 최근 6개월에 ${bin.from}~${bin.to}%로 계산된 응찰은 실제로 ${bin.real}%가 낙찰됐어요.` : ''} 제안서 품질과 투찰 가격은 반영하지 않아요.</p>
  </div>`;
}

// ---------- 공고별 관심 저장과 검토 단계 ----------
function renderSaveBar(bid) {
  const sv = getSaved(bid.id);
  const stageOpts = Object.entries(STAGES).map(([k, v]) => `<option value="${k}" ${sv?.stage === k ? 'selected' : ''}>${v.label}</option>`).join('');
  return `<div class="save-bar" data-save-bid="${escH(bid.id)}">
    <button type="button" class="save-btn ${sv ? 'on' : ''}" data-toggle-save="${escH(bid.id)}" aria-pressed="${!!sv}">
      <svg viewBox="0 0 24 24" fill="${sv ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="2" aria-hidden="true">${ICON_STAR}</svg>
      <span>${sv ? '저장됨' : '관심 저장'}</span>
    </button>
    <button type="button" class="save-ics" data-export-one-ics="${escH(bid.id)}" title="입찰·등록 마감일 캘린더 파일(.ics) 저장" ${bid.deadline || bid.detail?.regDeadline || bid._due ? '' : 'disabled'}>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">${ICON_CAL}</svg>
      <span>일정 저장</span>
    </button>
    <button type="button" class="save-ics" data-sheet="${escH(bid.id)}" title="참가할지 정할 때 볼 내용을 한 장으로 모아요">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 3h9l4 4v14H6zM9 12h7M9 16h5"/></svg>
      <span>판단 한 장</span>
    </button>
  </div>
  ${sv ? `<div class="save-memo-wrap"><select class="save-stage" data-save-stage="${escH(bid.id)}" aria-label="진행 단계">${stageOpts}</select><input type="text" class="save-memo" maxlength="200" data-save-memo="${escH(bid.id)}" value="${escH(sv.memo || '')}" placeholder="검토 메모 · 이 브라우저에 자동 저장" aria-label="공고 메모"></div>` : ''}`;
}

// ---------- UI 렌더링: 공고 상세 — 내 회사 적합도 요약 ----------
function renderFitBanner(bid) {
  const fit = evaluateFit(bid);
  if (!fit.active) {
    return `<div class="fit-prompt"><span>우리 회사의 참가 조건을 비교해 보세요.</span><button type="button" data-open-profile>내 회사 설정</button></div>`;
  }
  const count = fit.reasons.filter(r => r.tone === 'warn' || r.tone === 'bad').length;
  const title = count ? `확인할 조건 ${count}개` : fit.status === 'fit' ? '입력한 조건과 일치' : '관심 조건 외';
  const rows = fit.reasons.map((r) => `<li class="fit-r ${r.tone}"><span>${escH(r.label)}</span><b>${escH(r.text)}</b></li>`).join('');
  return `<div class="fit-box ${fit.status}">
    <div class="fit-head"><b>${title}</b><button type="button" data-open-profile>보유 자격 수정</button></div>
    ${rows ? `<ul class="fit-reasons">${rows}</ul>` : ''}
  </div>`;
}

// 마지막 입찰 후 지난 달 수(색인의 l = 'YYYY-MM'). 모르면 null.
function idleMonths(c, now = new Date()) {
  if (!c?.l) return null;
  const [y, m] = c.l.split('-').map(Number);
  return (now.getFullYear() - y) * 12 + (now.getMonth() + 1 - m);
}
const IDLE_MONTHS = 12;

// ---------- 회사 한 줄 요약(경쟁사 카드용): 휴폐업·직원·업력·누적 수주액·업종 ----------
// 수주 건수는 카드 윗줄(이 기관 참여·수주, 수주율)에 이미 있어 금액만 보탠다.
function coFacts(bizno) {
  const c = bizno && store.coByBiz?.get(bizno);
  if (!c) return null;
  const year = new Date().getFullYear();
  const closed = c.x === '03' ? `폐업${c.xd ? ` ${c.xd.slice(0, 4)}.${c.xd.slice(4, 6)}.${c.xd.slice(6, 8)}` : ''}` : c.x === '02' ? '휴업 중' : '';
  const facts = [
    c.e != null && c.e > 0 ? `직원 ${window.countText ? window.countText(c.e) : c.e}명` : '',
    c.y ? (year - c.y >= 1 ? `업력 ${year - c.y}년` : '올해 설립') : '',
    c.a ? `누적 수주 ${eokF(c.a)}` : '',
  ].filter(Boolean);
  const idle = !closed && idleMonths(c) >= IDLE_MONTHS ? `최근 1년 입찰 없음 · 마지막 ${c.l.replace('-', '.')}` : '';
  return { facts, kinds: c.i || [], closed, idle };
}
function coFactsHtml(bizno) {
  const f = coFacts(bizno);
  if (!f || (!f.facts.length && !f.kinds.length && !f.closed && !f.idle)) return '';
  return `<div class="co-facts">${f.closed ? `<strong class="co-closed" title="국세청 사업자 상태조회 기준">${escH(f.closed)}</strong>` : ''}${f.idle ? `<strong class="co-idle" title="입찰노트가 모은 개찰 기록(2023년 11월~) 기준. 쉬고 있을 뿐 영업 중일 수 있어요">${escH(f.idle)}</strong>` : ''}${f.facts.map((x) => `<span>${escH(x)}</span>`).join('')}${f.kinds.map((k) => `<em title="${escH(k)}">${escH(window.shortIndustry ? window.shortIndustry(k) : k)}</em>`).join('')}</div>`;
}

// ---------- 같은 기관과 유사 사업의 과거 결과 ----------
function renderStrategySection(bid) {
  if (!store.strategy) {
    const message = store.errors.has('strategy')
      ? '과거 입찰 자료를 불러오지 못했어요. <button class="chip" type="button" data-retry-analysis>다시 시도</button>'
      : '과거 입찰 자료를 불러오고 있어요.';
    return `<h3 class="psec">과거 입찰 분석</h3><div class="note">${message}</div>`;
  }
  const st = store.strategy.byBid?.[bid.id];
  if (!st) return '<h3 class="psec">과거 입찰 분석</h3><div class="note">이 공고의 분석 자료가 아직 없어요.</div>';

  const blocks = [];
  const wcHtml = winChanceHtml(bid);
  if (wcHtml) blocks.push(wcHtml);

  // 해마다 나오는 사업이면 지난 해들의 낙찰 흐름을 맨 위에 한눈에 보여 준다.
  if (st.annual?.history?.length >= 2) {
    const an = st.annual;
    const winners = new Set(an.history.map((h) => h.bizno).filter(Boolean));
    const lastWon = an.history.find((h) => h.bizno);
    const story = lastWon && !an.history[0].bizno ? `마지막으로 확인된 수주 ${lastWon.year}년 ${escH(shortCo(lastWon.winner))}`
      : an.incumbent?.streak >= 2 ? `${escH(shortCo(an.incumbent.name))} ${an.incumbent.streak}번 연속 수주`
      : winners.size > 1 ? `수주사가 바뀌어 왔어요(${winners.size}곳)` : an.incumbent ? `지난번 수주 ${escH(shortCo(an.incumbent.name))}` : '';
    const gap = an.postedAt && an.expectedDate ? Math.round((Date.parse(an.postedAt) - Date.parse(an.expectedDate)) / 86400e3) : null;
    blocks.push(`<div class="annual">
      <div class="annual-h"><b>되풀이되는 사업 · 이번이 ${an.cycles + 1}번째</b>${story ? `<span>${story}</span>` : ''}</div>
      <div class="annual-years">${an.history.slice(0, 4).reverse().map((h) => `<a href="#results" data-goto="${escH(h.id)}" class="annual-y">
        <small>${escH(h.date ? h.date.slice(0, 7).replace('-', '.') : h.year)}</small><b>${eokF(h.amount)}</b><span>${escH(shortCo(h.winner) || (h.failed ? '유찰' : '낙찰자 미확인'))}</span><em>${h.sole ? '유찰 뒤 수의계약' : [h.participants ? `${h.participants}곳 참여` : '', h.rate != null ? pct2(h.rate) : ''].filter(Boolean).join(' · ')}</em>
      </a>`).join('')}</div>
      <div class="annual-meta">${[an.takeover?.real != null ? `수행사 교체 가능성 ${SWAP_LABEL[an.takeover.tier]}(비슷한 공고 100건 중 ${an.takeover.real}건에서 바뀜)` : '', an.grow ? (an.grow >= 2 ? `이번 규모는 지난번의 ${an.grow >= 10 ? Math.round(an.grow) : Math.round(an.grow * 10) / 10}배` : Math.abs(an.grow - 1) < 0.03 ? '규모는 지난번과 비슷' : `지난번보다 규모 ${an.grow > 1 ? '+' : '−'}${Math.round(Math.abs(an.grow - 1) * 100)}%`) : '', an.avgParticipants != null ? `평균 ${an.avgParticipants}곳 참여` : '', gap != null && Math.abs(gap) <= 30 ? `발주 예측보다 ${gap === 0 ? '딱 맞게' : `${Math.abs(gap)}일 ${gap < 0 ? '일찍' : '늦게'}`} 공고` : ''].filter(Boolean).join(' · ')}</div>
    </div>`);
  }

  // 유사도 순위가 가장 높은 사업은 시간상 직전 사업과 다를 수 있다.
  if (st.incumbent) {
    const inc = st.incumbent;
    const byContract = inc.type === 'contract', isPrev = inc.type === 'prev' || byContract; // contract: 개찰 기록에 없어 나라장터 계약 기록에서 찾은 업체
    const [cNo, cOrd, cDiv] = String(inc.k || '').split('/');
    const meta = [
      inc.prevDate && `${escH(inc.prevDate.replaceAll('-', '.'))} ${byContract ? '계약' : '개찰'}`,
      inc.method, inc.amount && eokF(inc.amount),
      inc.prevParticipants && `${inc.prevParticipants}곳 참여`,
      inc.prevRate != null && `투찰률 ${pct2(inc.prevRate)}`,
      inc.orgTotal ? `이 기관 ${inc.orgTotal}건 중 ${inc.orgWins}건 수주` : '',
    ].filter(Boolean).join(' · ');
    blocks.push(`<div class="strat-alert ${isPrev ? 'warn' : 'info'}">
      <div class="strat-alert-k">${byContract ? '지난번에 이 사업을 맡은 업체 · 계약 기록' : isPrev ? '같은 기관의 유사 사업 수주사' : '이 기관에서 여러 번 수주한 업체'}</div>
      <div class="strat-alert-v">
        ${byContract && store.coByBiz && !store.coByBiz.has(inc.bizno) ? `<b>${escH(inc.name)}</b>` : `<a class="co" href="#company/${escH(inc.bizno)}">${escH(inc.name)}</a>`}
        ${inc.prevId ? `<a class="strat-link" href="#results" data-goto="${escH(inc.prevId)}">개찰 결과 보기 →</a>` : ''}
        ${cDiv ? `<a class="strat-link" href="https://www.g2b.go.kr/link/FIUA027_01/single/?ctrtNo=${escH(cNo)}&ctrtChgOrd=${escH(cOrd)}&prcmBsneSeCd=${encodeURIComponent('조')}${escH(cDiv)}&srchName=ctrtCrst&openUrl=Y" target="_blank" rel="noopener">나라장터 계약 보기 →</a>` : ''}
      </div>
      ${inc.prevTitle ? `<div class="strat-alert-sub">${escH(inc.prevTitle)}</div>` : ''}
      ${meta ? `<div class="strat-alert-meta">${escH(meta)}</div>` : ''}
      ${coFactsHtml(inc.bizno)}
    </div>`);
  }

  // 투찰률과 참여·유찰 집계가 서로 다른 표본을 쓸 수 있으므로 두 범위를 따로 표시한다.
  if (st.pricing) {
    const pr = st.pricing;
    const hasRates = !pr.floor && pr.n > 0 && pr.median != null;
    const low = Math.min(75, Math.floor(pr.min ?? pr.p25));
    const high = Math.max(100, Math.ceil(pr.max ?? pr.p75));
    const pos = (v) => Math.max(0, Math.min(100, ((v - low) / (high - low)) * 100));
    const bandBar = hasRates ? `<div class="rate-band">
      <div class="rate-band-head">
        <span>과거 낙찰자 투찰률 <small>(${escH(pr.scope)} · ${pr.n}건${pr.simN ? ` · 비슷한 사업 ${pr.simN}건을 더 무겁게` : ''})</small></span>
        <b>중앙값 ${pct2(pr.median)}</b>
      </div>
      <div class="rate-track" role="img" aria-label="투찰률 사분위 ${pct2(pr.p25)}에서 ${pct2(pr.p75)}, 중앙값 ${pct2(pr.median)}">
        <span class="rate-iqr" style="left:${pos(pr.p25)}%;width:${pos(pr.p75) - pos(pr.p25)}%"></span>
        <i class="rate-med" style="left:${pos(pr.median)}%"></i>
      </div>
      <div class="rate-scale">
        <span>${low}%</span>
        <span>가운데 50% 구간 <b>${pct2(pr.p25)} ~ ${pct2(pr.p75)}</b></span>
        <span>${high}%</span>
      </div>
    </div>` : '';

    // 하한율을 아는 공고는 기관·금액으로 묶은 투찰률 대신 하한을 기준으로 보여 준다.
    const floorBox = pr.floor ? `<div class="rate-band">
      <div class="rate-band-head"><span>낙찰하한율 <small>예정가격 대비</small></span><b>${pctF(pr.floor.rate)}</b></div>
      <p class="floor-note">${floorText(pr.floor)}</p>
    </div>` : '';
    const kpis = pr.compN ? `<div class="strat-sub">참여·유찰 예상 <small>참여 수는 ${escH(pr.compScope)} · ${window.countText(pr.compN)}건</small></div>
      <div class="checks strat-kpis">
        ${pr.come ? `<div class="check"><small>예상 참여 업체</small><b>${pr.come.mid}곳</b>${pr.come.hi > pr.come.lo ? `<small>10건 중 8건은 ${pr.come.lo}~${pr.come.hi}곳</small>` : ''}</div>` : ''}
        <div class="check"><small>유찰되지 않으면 참여 업체</small><b>${pr.parts ? `${pr.parts.mid}곳` : '미확인'}</b>${pr.parts && pr.parts.hi > pr.parts.lo ? `<small>10건 중 8건은 ${pr.parts.lo}~${pr.parts.hi}곳</small>` : ''}</div>
        <div class="check"><small>유찰 가능성</small><b>${st.fail ? `${st.fail.p}%` : '미확인'}</b></div>
      </div>${st.fail && failText(st.fail) ? `<p class="note">${failText(st.fail)}</p>` : ''}${((t) => (t ? `<div class="strat-sub">${t.head}</div><ul class="after-list">${t.lines.map((l) => `<li>${escH(l)}</li>`).join('')}</ul>` : ''))(afterFail(bid.org, st.fail, st.ch?.type, isReBid(bid), st.ch?.inc))}` : '';
    blocks.push(floorBox + bandBar + techHtml(bid, st) + priceHtml(bid, st) + kpis);
  }

  // 유사 사업 목록
  if (st.similar?.length) {
    const simRows = st.similar.map((r) => {
      const cls = r.status === '낙찰' ? 'ok' : r.status === '유찰' ? 'bad' : '';
      const who = r.lead ? `${shortCo(r.lead.name)}${r.lead.others ? ` 외 ${r.lead.others}곳` : ''}` : r.status;
      return `<a href="#results" data-goto="${escH(r.id)}">
        <span class="hs ${cls}">${escH(r.status)}</span>
        <span class="ht"><b>${escH(r.title)}</b><small>${escH(String(r.date).replaceAll('-', '.'))} · ${escH(who)}${r.participants ? ` · ${r.participants}곳 참여` : ''}${r.rate != null ? ` · ${pct2(r.rate)}` : ''}</small></span>
        <span class="ha">${eokF(r.amount)}</span>
      </a>`;
    }).join('');
    blocks.push(`<div class="strat-sub">같은 기관의 유사 공고 <small>계약액 · 미확인 시 낙찰액 또는 추정가격</small></div><div class="orghist">${simRows}</div>`);
  }

  // 현재 회사는 과거 참여 업체 후보에서 제외한다.
  const rivals = (st.rivals || []).filter(r => r.bizno !== store.profile.bizno);
  if (rivals.length) {
    const rivalRows = rivals.map((r) => {
      const detail = [
        r.p != null ? `비슷한 사업 ${r.times}번 참여${r.won ? ` · ${r.won}번 수주` : ''}${lastText(r)}` : r.orgBids ? `이 기관 참여 ${r.orgBids}건 · 수주 ${r.orgWins}건` : '',
        r.winRate != null ? `전체 수주율 ${r.winRate}%` : '',
        st.ch?.type === 'nego' ? failedText(r.bizno) : '',
        st.ch?.type === 'nego' ? habitText(r.bizno) : '',
        r.region || '',
      ].filter(Boolean).join(' · ');
      return `<a class="strat-co" href="#company/${escH(r.bizno)}">
        <span class="strat-co-n"><b>${escH(r.name)}</b><small>${escH(detail)}</small>${coFactsHtml(r.bizno)}</span>
        ${r.p != null ? `<span class="rv-p${r.p >= 40 ? ' hi' : ''}" title="수주 경험, 지난번 참여, 최근 입찰 활동을 넣어 계산한 다시 참여할 확률"><small>참여 확률</small><b>${r.p}%</b></span>` : '<span class="strat-co-go">상세 →</span>'}
      </a>`;
    }).join('');
    blocks.push(`<div class="strat-sub">경쟁사 후보 <small>비슷한 사업에 참여했던 업체 · 확률은 최근 1년의 실제 재참여로 계산</small></div><div class="strat-cos">${rivalRows}</div>`);
  }

  const partners = recommendPartners(bid);
  if (partners.allowed && partners.items?.length) {
    const pNote = partners.needRegions?.length
      ? `${partners.needRegions.join('·')} 소재 · 업종과 보유 자격은 별도 확인`
      : '비율은 지난 공동계약에서 같은 조건의 업체가 실제로 함께한 정도 · 자격은 별도 확인';
    const pRows = partners.items.map((c) => `<a class="strat-co" href="#company/${escH(c.bizno)}">
      <span class="strat-co-n">
        <b>${escH(c.name)}</b>
        <span class="strat-ptags">${c.tags.map((t) => `<em${t.startsWith('최근 1년') ? ' class="idle"' : ''}>${escH(t)}</em>`).join('')}</span>
      </span>
      <span class="rv-p${c.real >= 40 ? ' hi' : ''}" title="지난 공동계약에서 같은 조건의 업체가 실제로 함께한 비율"><small>함께한 비율</small><b>${c.real}%</b></span>
    </a>`).join('');
    blocks.push(`<div class="strat-sub">공동수급 후보 <small>${escH(pNote)}</small></div><div class="strat-cos">${pRows}</div>`);
  } else if (partners.allowed && !partners.loading && store.strategy.mates) {
    blocks.push('<div class="strat-sub">공동수급 후보</div><p class="note">지난 자료에서 근거가 뚜렷한 후보를 찾지 못했어요.</p>');
  } else if (partners.allowed && store.errors.has('companyIndex')) {
    blocks.push('<div class="note">공동수급 후보를 불러오지 못했어요. <button class="chip" type="button" data-retry-analysis>다시 시도</button></div>');
  }

  if (!blocks.length) return '';
  return `<h3 class="psec">과거 입찰 분석</h3><div class="strat-wrap">${blocks.join('')}</div>`;
}

// ---------- 제안요청서 분석 ----------
function renderRfpDeepSection(bid) {
  const doc = bid.doc;
  if (!doc) return '';
  const ev = doc.eval || {};
  const ch = doc.checks || {};
  const reqs = doc.reqs;
  const tech = doc.tech || [];

  const pills = [];
  if (ev.briefingMandatory) pills.push({ cls: 'bad', text: '설명회 참석 의무 확인' });
  if (ev.absent) pills.push({ out: { cls: 'bad', text: '발표 불참 시 평가 제외' }, zero: { cls: 'bad', text: '발표 불참 시 정성평가 0점' }, paper: { cls: 'info', text: '발표 불참 시 서면 평가' } }[ev.absent]);
  if (ev.quant != null && ev.qual != null) pills.push({ cls: 'blue', text: `기술 세부: 정량 ${ev.quant}점 · 정성 ${ev.qual}점` });
  else if (ev.quant != null) pills.push({ cls: 'blue', text: `정량평가 ${ev.quant}점` });
  if (ev.cutoff != null) pills.push({ cls: 'info', text: `협상적격 기술 ${ev.cutoff}% 이상` });
  if (ev.priceFloor80) pills.push({ cls: 'blue', text: '가격평가 80% 기준 확인' });
  if (ch.smeOnly) pills.push({ cls: 'warn', text: `${ch.smeOnly} 제한` });
  if (ch.noLarge) pills.push({ cls: 'warn', text: ch.noMid ? '대기업·중견기업 참여 제한' : '대기업 참여 제한' });
  if (ch.subcontract) pills.push({ cls: ch.subcontract === '불가' ? 'bad' : 'info', text: `하도급 ${ch.subcontract}` });
  if (ch.onsite) pills.push({ cls: 'warn', text: '상주 인력 요구 언급' });
  if (ch.warranty) pills.push({ cls: 'info', text: `하자보수 ${ch.warranty}` });
  // 나라장터에 등록된 공동수급 여부가 먼저다. 문서와 다르면 단정하지 않는다.
  const portal = bid.detail?.joint ? (/불허|불가/.test(bid.detail.joint) ? '불가' : '허용') : '';
  if (portal === '불가' || (ch.jointLimit === '불가' && !portal)) pills.push({ cls: 'bad', text: '공동수급 불가' });
  else if (ch.jointLimit === '불가') pills.push({ cls: 'warn', text: '공동수급 여부 원문 확인' });
  else if (ch.jointLimit) pills.push({ cls: 'info', text: `공동수급 ${ch.jointLimit}` });

  // 제안 준비에 바로 쓰는 숫자(문서에서 찾은 것만)
  const pr = doc.prep || {};
  const prep = [
    pr.onsiteN != null && ['상주 인력', `${pr.onsiteN}명`],
    (pr.pmGrade || pr.pmYears) && ['사업책임자(PM)', [pr.pmGrade && `${pr.pmGrade} 이상`, pr.pmYears && `경력 ${pr.pmYears}년+`].filter(Boolean).join(' · ')],
    pr.pages != null && ['제안서 분량', `${pr.pages}쪽 이내`],
    pr.presentMin != null && ['발표 시간', `${pr.presentMin}분`],
  ].filter(Boolean);
  const prepHtml = prep.length
    ? `<div class="rfp-prep" aria-label="제안 준비">${prep.map(([k, v]) => `<div><small>${escH(k)}</small><b>${escH(v)}</b></div>`).join('')}</div>`
    : '';

  if (!pills.length && !reqs && !tech.length && !prepHtml) return '';

  const pillsHtml = pills.length
    ? `<div class="rfp-pills">${pills.map((p) => `<span class="rfp-pill ${p.cls}">${escH(p.text)}</span>`).join('')}</div>`
    : '';

  let reqHtml = '';
  if (reqs?.total) {
    const maxCnt = Math.max(1, ...reqs.groups.map(([, c]) => c));
    const bars = reqs.groups.map(([code, cnt]) => {
      const label = REQ_LABELS[code] ? `${REQ_LABELS[code]}(${code})` : code;
      return `<div class="req-row"><span class="req-k">${escH(label)}</span><span class="req-bar"><i style="width:${(cnt / maxCnt) * 100}%"></i></span><b>${cnt}</b></div>`;
    }).join('');
    reqHtml = `<div class="rfp-box"><div class="rfp-box-h"><b>요구사항 구성</b><span>총 ${reqs.total}건</span></div><div class="req-list">${bars}</div></div>`;
  }

  const techHtml = tech.length
    ? `<div class="rfp-box"><div class="rfp-box-h"><b>감지된 기술 키워드</b><span>${tech.length}개</span></div><div class="tech-tags">${tech.map((t) => `<span class="tech-tag">${escH(t)}</span>`).join('')}</div></div>`
    : '';

  return `<h3 class="psec">제안요청서 분석</h3><div class="rfp-deep">${prepHtml}${pillsHtml}<div class="rfp-grid">${reqHtml}${techHtml}</div></div>`;
}

// ---------- UI: 헤더 내 회사 버튼 & 프로필 모달 ----------
let profileModal = null;
let priorFocus = null;
let priorOverflow = '';

function updateHeaderProfileBtn() {
  const btn = $('profileBtn');
  if (!btn) return;
  const active = profileConfiguredByUser();
  const label = shortCo(store.profile.name) || '내 회사';
  btn.classList.toggle('is-set', active);
  btn.title = store.profile.name || '우리 회사 조건 설정';
  btn.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON_BLDG}</svg><span>${escH(label)}</span>`;
}

function openProfileModal() {
  priorFocus = document.activeElement;
  priorOverflow = document.documentElement.style.overflow;
  ensureOpenData();
  if (!profileModal) {
    profileModal = document.createElement('div');
    profileModal.className = 'pmodal';
    profileModal.setAttribute('role', 'dialog');
    profileModal.setAttribute('aria-modal', 'true');
    profileModal.setAttribute('aria-label', '우리 회사 조건 설정');
    document.body.appendChild(profileModal);
    profileModal.addEventListener('click', (e) => {
      if (e.target.closest('[data-pm-close]')) closeProfileModal();
      const pick = e.target.closest('[data-pick-co]');
      if (pick) pickCompanyInModal(pick.dataset.pickCo);
      if (e.target.closest('#pmClearCo')) clearPickedCompany();
      if (e.target.closest('#pmReset')) {
        if (profileConfiguredByUser() && !window.confirm('이 브라우저에 저장한 회사 설정을 지울까요?')) return;
        try { localStorage.removeItem(PROFILE_KEY); } catch {
          $('pmError').textContent = '회사 설정을 지우지 못했어요. 브라우저 저장 권한을 확인해 주세요.';
          return;
        }
        store.profile = emptyProfile();
        closeProfileModal();
        notify('profile');
      }
      if (e.target.closest('#pmSave')) saveProfileFromModal();
    });
    profileModal.addEventListener('input', (e) => {
      if (e.target.id === 'pmCoSearch') renderCompanySuggest(e.target.value);
    });
    profileModal.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        closeProfileModal();
      }
      if (e.key !== 'Tab') return;
      const first = profileModal.querySelector('.pm-head button');
      const last = $('pmSave');
      if (e.shiftKey && e.target === first || !e.shiftKey && e.target === last) {
        e.preventDefault();
        (e.shiftKey ? last : first).focus();
      }
    });
  }

  const p = store.profile;
  function codeOptions(name, choices, selected, length) {
    const codes = choices.map(([code, label]) =>
      `<label class="pm-chk"><input type="checkbox" name="${name}" value="${code}" ${selected.includes(code) ? 'checked' : ''}><span>${escH(label)} <small>${code}</small></span></label>`).join('');
    const other = selected.filter(code => !choices.some(([key]) => key === code));
    const desc = name === 'pmIndustry' ? '기타 업종 코드' : '기타 세부품명번호';
    return `<div class="pm-grid">${codes}</div>
      <input class="pm-other" type="text" id="${name}Extra" value="${escH(other.join(', '))}" aria-label="${desc}" placeholder="${desc} ${length}자리 · 여러 개는 쉼표로 구분">`;
  }
  const kindHtml = Object.entries(window.KINDS || { ai: 'AI', map: '공간정보', data: '데이터', city: '스마트도시', it: '정보시스템·SW' })
    .filter(([k]) => k !== 'etc')
    .map(([k, label]) => `<label class="pm-chk"><input type="checkbox" name="pmKind" value="${k}" ${(p.kinds || []).includes(k) ? 'checked' : ''}><span>${escH(label)}</span></label>`).join('');

  profileModal.innerHTML = `<div class="pm-back" data-pm-close></div>
    <div class="pm-sheet">
      <div class="pm-head">
        <h2>우리 회사 조건 설정</h2>
        <button type="button" class="v-icon" data-pm-close aria-label="닫기"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg></button>
      </div>
      <div class="pm-body">
        <p class="pm-desc">이 브라우저에 저장한 자격을 공고와 비교해요. 입력하지 않은 자격은 확인이 필요한 항목으로 표시해요.</p>
        <div class="pm-field">
          <label for="pmCoSearch">우리 회사 찾기 <small>고르면 소재지와 업종을 채워요</small></label>
          <div class="pm-picked" id="pmPicked" ${p.bizno ? '' : 'hidden'}>
            <span><b id="pmPickedName">${escH(p.name)}</b> <small id="pmPickedBiz">${escH(p.bizno)}</small></span>
            <button type="button" id="pmClearCo">해제</button>
          </div>
          <div class="search pm-search">${SEARCH_SVG}<input type="search" id="pmCoSearch" placeholder="우리 회사 이름 또는 사업자번호 검색" autocomplete="off"></div>
          <div class="pm-suggest" id="pmSuggest" aria-live="polite" hidden></div>
        </div>
        <div class="pm-row2">
          <div class="pm-field">
            <label for="pmRegion">본점 소재지</label>
            <select id="pmRegion"><option value="">선택 안 함</option>${REGIONS.map((r) => `<option value="${r}" ${p.region === r ? 'selected' : ''}>${r}</option>`).join('')}</select>
          </div>
          <div class="pm-field">
            <label for="pmSize">기업 규모</label>
            <select id="pmSize"><option value="">선택 안 함</option>${Object.entries(COMPANY_SIZES).map(([size, label]) => `<option value="${size}" ${size === p.size ? 'selected' : ''}>${label}</option>`).join('')}</select>
          </div>
        </div>
        <div class="pm-field" role="group" aria-label="보유 업종">
          <label>등록 업종 <small>나라장터에 등록한 업종 선택 · 회사를 고르면 자동으로 채워요</small></label>
          ${codeOptions('pmIndustry', INDUSTRIES, p.industries, 4)}
          <p class="pm-auto" id="pmIndustryAuto" aria-live="polite" ${!p.industries.length && companyIndustryCodes(p.bizno).length ? '' : 'hidden'}>${!p.industries.length && companyIndustryCodes(p.bizno).length ? `직접 고르지 않으면 조달청 등록 업종 ${companyIndustryCodes(p.bizno).length}개로 비교해요.` : ''}</p>
        </div>
        <div class="pm-field" role="group" aria-label="직접생산확인 품목">
          <label>직접생산확인 품목 <small>유효한 증명서를 보유한 품목 선택</small></label>
          ${codeOptions('pmDirect', DIRECT_PRODUCTS, p.directCodes, 10)}
        </div>
        <div class="pm-row2">
          <div class="pm-field">
            <label for="pmMin">목표 최소 추정가격</label>
            <select id="pmMin">
              <option value="0" ${!p.minAmount ? 'selected' : ''}>제한 없음</option>
              <option value="50000000" ${p.minAmount === 50000000 ? 'selected' : ''}>5천만 이상</option>
              <option value="100000000" ${p.minAmount === 100000000 ? 'selected' : ''}>1억 이상</option>
              <option value="300000000" ${p.minAmount === 300000000 ? 'selected' : ''}>3억 이상</option>
              <option value="500000000" ${p.minAmount === 500000000 ? 'selected' : ''}>5억 이상</option>
            </select>
          </div>
          <div class="pm-field">
            <label for="pmMax">목표 최대 추정가격</label>
            <select id="pmMax">
              <option value="0" ${!p.maxAmount ? 'selected' : ''}>제한 없음</option>
              <option value="300000000" ${p.maxAmount === 300000000 ? 'selected' : ''}>3억 이하</option>
              <option value="500000000" ${p.maxAmount === 500000000 ? 'selected' : ''}>5억 이하</option>
              <option value="1000000000" ${p.maxAmount === 1000000000 ? 'selected' : ''}>10억 이하</option>
              <option value="2000000000" ${p.maxAmount === 2000000000 ? 'selected' : ''}>20억 이하</option>
            </select>
          </div>
        </div>
        <div class="pm-field">
          <label>주력 관심 분야 <small>(비워두면 전체)</small></label>
          <div class="pm-grid compact">${kindHtml}</div>
        </div>
      </div>
      <div class="pm-foot">
        <span role="alert" id="pmError"></span>
        <button type="button" class="pm-btn ghost" id="pmReset">초기화</button>
        <button type="button" class="pm-btn primary" id="pmSave">저장하고 적용</button>
      </div>
    </div>`;
  profileModal.dataset.bizno = p.bizno || '';
  profileModal.dataset.name = p.name || '';
  profileModal.classList.add('show');
  document.documentElement.style.overflow = 'hidden';
  // 회사를 아직 안 골랐으면 바로 이름을 칠 수 있게 한다. 폰에서는 자판이 창을 가려 누를 때까지 둔다.
  (!p.bizno && window.matchMedia?.('(pointer: fine)').matches ? $('pmCoSearch') : profileModal.querySelector('.pm-head button')).focus({ preventScroll: true });
}

function closeProfileModal() {
  if (!profileModal) return;
  profileModal.classList.remove('show');
  document.documentElement.style.overflow = priorOverflow;
  priorFocus?.focus({ preventScroll: true });
}

function renderCompanySuggest(q) {
  const box = $('pmSuggest');
  if (!box) return;
  const html = suggestHtml(q, '아래에서 조건만 직접 골라도 돼요.');
  box.hidden = !html;
  box.innerHTML = html;
}

// 회사 찾기 결과. 설정 창과 '노릴 사업'의 회사 찾기가 같이 쓴다. 두 글자부터 찾는다.
const compactCo = (s) => String(s || '').toLowerCase().replace(/[-\s]/g, '');
function suggestHtml(q, none) {
  const term = compactCo(q);
  if (term.length < 2) return '';
  const items = store.companyIndex?.items || [];
  if (!items.length) return store.errors.has('companyIndex')
    ? '<div class="pm-sug-empty">업체 목록을 불러오지 못했어요. <button type="button" class="chip" data-retry-analysis>다시 시도</button></div>'
    : '<div class="pm-sug-empty">업체 목록을 불러오는 중이에요.</div>';
  // 이름이 그 말로 시작하는 곳부터, 그다음은 수주가 많은 곳부터
  const first = (c) => +compactCo(shortCo(c.n)).startsWith(compactCo(shortCo(q)) || term);
  const hits = items.filter((c) => compactCo(c.n).includes(term) || c.b.includes(term)).sort((a, b) => first(b) - first(a) || b.w - a.w).slice(0, 8);
  return hits.length
    ? hits.map((c) => `<button type="button" class="pm-sug-row" data-pick-co="${escH(c.b)}"><b>${escH(c.n)}</b><small>${escH([c.r, `수주 ${c.w}건`, c.b].filter(Boolean).join(' · '))}</small></button>`).join('')
    : `<div class="pm-sug-empty">일치하는 조달 업체가 없어요. ${none}</div>`;
}

function pickCompanyInModal(bizno) {
  const co = store.coByBiz.get(bizno);
  if (!co || !profileModal) return;
  profileModal.dataset.bizno = co.b;
  profileModal.dataset.name = co.n;
  $('pmPicked').hidden = false;
  $('pmPickedName').textContent = co.n;
  $('pmPickedBiz').textContent = co.b;
  $('pmRegion').value = co.r || '';
  fillIndustriesFromCompany(co);
  $('pmCoSearch').value = '';
  $('pmSuggest').hidden = true;
  $('pmRegion').focus({ preventScroll: true });
}

// 고른 회사의 조달청 등록 업종을 체크 칸과 '기타 업종 코드' 칸에 채운다(이미 고른 것은 그대로 둔다).
function fillIndustriesFromCompany(co) {
  const note = $('pmIndustryAuto');
  const codes = co?.ic ? co.ic.split(',') : [];
  if (!codes.length) {
    if (note) { note.hidden = false; note.textContent = '이 회사의 등록 업종은 아직 수집 중이에요. 직접 골라 주세요.'; }
    return;
  }
  const boxes = [...profileModal.querySelectorAll('input[name="pmIndustry"]')];
  for (const b of boxes) if (codes.includes(b.value)) b.checked = true;
  const known = new Set(boxes.map((b) => b.value));
  const extraEl = $('pmIndustryExtra');
  const extra = new Set(extraEl.value.split(/[,\s]+/).filter(Boolean));
  for (const c of codes) if (!known.has(c)) extra.add(c);
  extraEl.value = [...extra].join(', ');
  if (note) { note.hidden = false; note.textContent = `조달청에 등록된 업종 ${codes.length}개를 채웠어요. 빼거나 더할 수 있어요.`; }
}

function clearPickedCompany() {
  if (!profileModal) return;
  profileModal.dataset.bizno = '';
  profileModal.dataset.name = '';
  $('pmPicked').hidden = true;
  $('pmCoSearch').focus();
}

function saveProfileFromModal() {
  const checked = (name) => [...profileModal.querySelectorAll(`input[name="${name}"]:checked`)].map(el => el.value);
  const extra = (name) => $(name + 'Extra').value.split(/[,\s]+/).filter(Boolean);
  function invalid(id, message) {
    $('pmError').textContent = message;
    $(id).focus();
  }
  if ($('pmCoSearch').value.trim()) return invalid('pmCoSearch', '검색한 회사를 선택하거나 검색어를 지워 주세요.');
  if (extra('pmIndustry').some(code => !/^\d{4}$/.test(code))) return invalid('pmIndustryExtra', '업종 코드는 4자리 숫자로 입력하세요.');
  if (extra('pmDirect').some(code => !/^\d{10}$/.test(code))) return invalid('pmDirectExtra', '세부품명번호는 10자리 숫자로 입력하세요.');
  const profile = {
    bizno: profileModal.dataset.bizno || '',
    name: profileModal.dataset.name || '',
    region: $('pmRegion').value || '',
    industries: [...new Set([...checked('pmIndustry'), ...extra('pmIndustry')])],
    directCodes: [...new Set([...checked('pmDirect'), ...extra('pmDirect')])],
    minAmount: Number($('pmMin').value) || 0,
    maxAmount: Number($('pmMax').value) || 0,
    kinds: checked('pmKind'),
    size: $('pmSize').value,
  };
  if (profile.maxAmount && profile.minAmount > profile.maxAmount) return invalid('pmMax', '최대 금액이 최소 금액보다 작아요.');
  if (!profileConfiguredByUser(profile)) return invalid('pmRegion', '비교할 회사 조건을 한 가지 이상 선택하세요.');
  if (!saveStorage(PROFILE_KEY, profile)) return invalid('pmSave', '저장 공간과 권한을 확인해 주세요.');
  store.profile = profile;
  closeProfileModal();
  notify('profile');
}

// ---------- 반복 발주 이력 기반 예측 (#forecast) ----------
const fsState = { sel: null, open: new Set(), rows: [], shown: 0 };
const FC_BATCH = 80;

async function renderForecastView() {
  const root = $('view-forecast');
  if (!root) return;
  if (!root.dataset.ready) {
    root.dataset.ready = '1';
    root.innerHTML = `
      <div class="board-workspace">
        <div class="split board-split" id="fcSplit">
          <section class="col-list" aria-labelledby="fcListTitle">
            <div class="board-page-head">
              <h1>발주 예측</h1><nav class="dir-tabs" aria-label="입찰·유찰·수의계약 전환"><a href="#forecast" aria-current="page">입찰</a><a href="#failed">유찰</a><a href="#renew">수의계약</a></nav>
              <p>과거 개찰 시기를 기준으로 다음 발주 시점을 추정해요.</p>
            </div>
            <details class="overview board-overview" id="fcOverview">
              <summary>예측 요약</summary>
              <div class="board-overview-content">
                <section class="stats" id="fcStats" aria-label="예측 공고 통계"></section>
              </div>
              <footer id="fcFoot">과거 발주 주기 기반 통계 예측이에요. 실제 발주 일정·예산은 발주기관 사정에 따라 달라질 수 있어요.</footer>
            </details>
            <div class="toolbar board-toolbar">
              <div class="board-filters">
                <div class="search">${SEARCH_SVG}<input type="search" id="fcQ" placeholder="사업명·발주기관·최근 수주사 검색" aria-label="예측 공고 검색"><kbd aria-hidden="true">/</kbd></div>
                <div class="filter-fields board-primary-filters">
                  <label>예상 시기 <select id="fcWindow">
                    <option value="">전체 시기</option>
                    <option value="spec">사전규격 뜬 것 · 곧 공고</option>
                    <option value="posted">공고 뜬 것</option>
                    <option value="past">예상일 지남 · 아직 공고 전</option>
                    <option value="30">30일 이내</option>
                    <option value="60" selected>60일 이내</option>
                    <option value="90">90일 이내</option>
                  </select></label>
                  <label>수행사 교체 <select id="fcSwap">
                    <option value="">교체 전체</option>
                    <option value="high">교체 높은 편</option>
                    <option value="mid">교체 보통 이상</option>
                    <option value="quote">견적 경쟁</option>
                  </select></label>
                  <label>분야 <select id="fcKind"><option value="">전체 분야</option></select></label>
                </div>
              </div>
              <div class="filter-foot board-options">
                <details class="filter-more" id="fcMore"><summary>상세 조건</summary><div class="filter-fields">
                  <label>반복 근거 <select id="fcConf"><option value="">전체</option><option value="high">높음</option><option value="med">2회 이상</option></select></label>
                  <label>예상 규모 <select id="fcMin"><option value="">전체 금액</option><option value="100000000">1억 이상</option><option value="300000000">3억 이상</option><option value="500000000">5억 이상</option></select></label>
                  <label>정렬 <select id="fcSort"><option value="soon">예상 시기 빠른 순</option><option value="amount">예상 규모 큰 순</option><option value="cycles">반복 횟수 많은 순</option></select></label>
                </div></details>
                <label class="toggle">반복 근거 높음 <input type="checkbox" id="fcHighOnly"></label>
              </div>
            </div>
            <div class="list-card">
              <div class="board-list-head"><h2 id="fcListTitle">예상 공고</h2><span id="fcListCount" aria-live="polite"></span><div class="list-overview" id="fcSummary"></div></div>
              <div class="count" id="fcCount" hidden></div>
              <div id="fcList" class="rows" tabindex="0" role="region" aria-label="예상 공고 목록"></div>
            </div>
          </section>
          <aside class="pane board-detail" id="fcPane" aria-label="고른 예상 공고"></aside>
        </div>
      </div>`;

    const kindSel = $('fcKind');
    for (const [k, label] of Object.entries(window.KINDS || {})) kindSel.add(new Option(label, k));
    ['fcQ', 'fcHighOnly'].forEach((id) => $(id).addEventListener('input', drawForecast));
    ['fcWindow', 'fcSwap', 'fcKind', 'fcConf', 'fcMin', 'fcSort'].forEach((id) => $(id).addEventListener('change', drawForecast));
    $('fcCount').addEventListener('click', (e) => {
      if (e.target.id !== 'fcReset') return;
      $('fcQ').value = '';
      $('fcWindow').value = '';
      $('fcSwap').value = '';
      $('fcKind').selectedIndex = 0;
      $('fcConf').selectedIndex = 0;
      $('fcMin').selectedIndex = 0;
      $('fcSort').selectedIndex = 0;
      $('fcHighOnly').checked = false;
      drawForecast();
    });
    $('fcSplit').addEventListener('click', (e) => {
      if (e.target.closest('#fcMoreRows')) { appendForecast(); return; }
      if (e.target.closest('[data-retry-forecast]')) { renderForecastView(); return; }
      const icsBtn = e.target.closest('[data-fc-ics]');
      if (icsBtn) {
        const it = store.forecast?.items?.find((x) => x.id === icsBtn.dataset.fcIcs);
        if (it) exportForecastIcs(it);
        return;
      }
      const b = e.target.closest('button.row');
      if (!b) return;
      const id = b.dataset.id;
      if (window.wide?.()) selectForecast(id);
      else {
        if (fsState.open.has(id)) fsState.open.delete(id); else fsState.open.add(id);
        b.parentElement.classList.toggle('open', fsState.open.has(id));
        b.setAttribute('aria-expanded', String(fsState.open.has(id)));
        if (fsState.open.has(id)) b.insertAdjacentHTML('afterend', forecastDetailHtml(fsState.rows.find(x => x.id === id)));
        else b.nextElementSibling?.remove();
      }
    });
    window.addEventListener('layoutchange', () => { if (!root.hidden) drawForecast(); });
  }

  const data = await fetchJson('forecast', 'data/forecast.json');
  if (!data) {
    $('fcList').innerHTML = '<div class="empty"><b>예측 데이터를 불러오지 못했어요.</b><button class="chip" type="button" data-retry-forecast>다시 시도</button></div>';
    return;
  }
  const scope = data.total > data.items.length ? ` · 후보 ${window.countText(data.total)}건 중 ${window.countText(data.items.length)}건 제공` : '';
  // 업체 화면에서 넘어온 사업(#forecast?q=사업명)은 시기와 상관없이 바로 찾아 보여 준다.
  const jump = new URLSearchParams(location.hash.split('?')[1] || '').get('q');
  if (jump) {
    for (const id of ['fcWindow', 'fcSwap', 'fcKind', 'fcConf', 'fcMin', 'fcSort']) $(id).selectedIndex = 0;
    $('fcHighOnly').checked = false;
    $('fcQ').value = jump;
  }
  const A = data.accuracy?.all;
  const T = data.takeover;
  $('fcFoot').textContent = `${data.asOf || ''} 기준${scope}. 해마다 반복된 개찰일(작년에 무게)에서 낙찰 방법별 공고~개찰 기간(협상 ${data.leads?.['협상에의한계약'] ?? 13}일, 수의 ${data.leads?.['수의시담'] ?? 2}일 등)을 빼 공고일을 잡아요.`
    + (A ? ` 지난 이력으로 시험해 보니 ${window.countText(A.n)}번 중 ${A.hit14}%가 ±2주, ${A.hit30}%가 ±한 달 안에 맞았어요.` : '')
    + (T ? ` 수행사 교체 가능성은 이듬해 결과가 확인된 ${window.countText(T.n)}건으로 배웠고, 뒤 시기 ${window.countText(T.check.n)}건을 맞혀 보니 높은 편 ${T.check.tiers.high.real}%, 보통 ${T.check.tiers.mid.real}%, 낮은 편 ${T.check.tiers.low.real}%가 실제로 바뀌었어요.` : '');
  drawForecast();
}

function drawForecast() {
  const all = store.forecast?.items || [];
  const q = String($('fcQ')?.value || '').trim().toLowerCase();
  const win = $('fcWindow').value;
  const swap = $('fcSwap')?.value || '';
  const kind = $('fcKind')?.value || '';
  const conf = $('fcConf')?.value || '';
  const minAmt = Number($('fcMin')?.value || 0);
  const sort = $('fcSort')?.value || 'soon';
  const highOnly = $('fcHighOnly')?.checked;

  // 상단 전체 통계
  const highN = all.filter((x) => x.confidence === 'high').length;
  const gaps = all.map(postedGap).filter((g) => g != null);
  const avgGap = medianAbs(gaps);
  $('fcStats').innerHTML = [
    ['예측 공고', `${window.countText(all.length)}<small>건</small>`],
    ['예측대로 공고 뜸', `${window.countText(gaps.length)}<small>건${avgGap != null ? ` · 보통 ±${avgGap}일` : ''}</small>`],
    ['반복 근거 높음', `${window.countText(highN)}<small>건</small>`],
    ['사전규격 공개', `${window.countText(all.filter((x) => x.prespec && !x.posted).length)}<small>건</small>`],
    ['올해 안 나올 수도', `${window.countText(all.filter((x) => x.late).length)}<small>건</small>`],
  ].map(([k, v, cls = '']) => `<div class="stat ${cls}" role="presentation"><div class="label">${k}</div><div class="value">${v}</div></div>`).join('') + monthStripHtml(all);

  const rows = all.filter((x) => {
    if (win === 'posted' && !x.posted) return false;
    if (win === 'spec' && !x.prespec) return false;
    if (win === 'past' && (x.daysUntil >= 0 || x.posted)) return false;
    // 시기 필터는 '아직 안 뜬 것'을 고르는 용도라 이미 공고된 것은 '공고 뜬 것'에서만 보여 준다.
    if (Number(win) && (x.posted || (!x.prespec && (x.daysUntil < 0 || x.daysUntil > Number(win))))) return false;
    if (swap && x.takeover?.tier !== swap && !(swap === 'mid' && x.takeover?.tier === 'high')) return false;
    if (kind && x.kind !== kind) return false;
    if (highOnly && x.confidence !== 'high') return false;
    if (conf === 'high' && x.confidence !== 'high') return false;
    if (conf === 'med' && x.confidence === 'low') return false;
    if (minAmt && sizeAmt(x) < minAmt) return false;
    if (q) {
      const hay = [x.title, x.org, x.incumbent?.name, x.category].join(' ').toLowerCase();
      if (!q.split(/\s+/).every((t) => (window.sameWords?.(t) || [t]).some((w) => hay.includes(w)))) return false;
    }
    return true;
  });

  if (sort === 'amount') rows.sort((a, b) => sizeAmt(b) - sizeAmt(a));
  else if (sort === 'cycles') rows.sort((a, b) => (b.cycles - a.cycles) || (a.daysUntil - b.daysUntil));
  else rows.sort((a, b) => (a.daysUntil - b.daysUntil) || (sizeAmt(b) - sizeAmt(a)));

  fsState.rows = rows;
  const moreN = [conf, minAmt, sort !== 'soon'].filter(Boolean).length;
  $('fcMore').querySelector('summary').textContent = moreN ? `상세 조건 (${moreN})` : '상세 조건';
  $('fcListCount').textContent = `${window.countText(rows.length)}건`;
  $('fcSummary').innerHTML = window.listOverview('', [
    // 필터('반복 근거 높음')와 겹치지 않는, 고른 목록 안에서 바로 쓸 수 있는 숫자만 보여 준다.
    win === 'posted'
      ? ['예상일과 차이', (() => { const m = medianAbs(rows.map(postedGap).filter((v) => v != null)); return m != null ? `보통 ±${m}일` : '-'; })()]
      : ['이번 달 예상', `${window.countText(rows.filter((x) => !x.posted && x.daysUntil >= 0 && forecastWhen(x).rel === '이번 달').length)}건`],
    ['3억 이상', `${window.countText(rows.filter((x) => sizeAmt(x) >= 3e8).length)}건`],
    ['수행사 교체 높은 편', `${window.countText(rows.filter((x) => x.takeover?.tier === 'high').length)}건`],
  ]);

  const active = !!(q || win || swap || kind || moreN || highOnly);
  $('fcCount').hidden = !active;
  const swapText = { high: '수행사가 바뀔 가능성 높은 편', mid: '수행사가 바뀔 가능성 보통 이상', quote: '여러 곳이 값을 써내는 견적 경쟁' }[swap];
  const period = win === 'spec' ? '사전규격이 공개된 예측' : win === 'posted' ? '실제 공고가 뜬 예측' : win === 'past' ? '예상일 지남 · 아직 공고 전' : win ? `${win}일 이내 예상` : '';
  $('fcCount').innerHTML = `<span>${[period, swapText].filter(Boolean).join(' · ')}</span>${active ? '<button class="chip" id="fcReset">조건 초기화</button>' : ''}`;

  const W = !!window.wide?.();
  if (!rows.length) {
    $('fcList').innerHTML = '<div class="empty"><b>조건에 맞는 예상 공고가 없어요.</b>시기나 반복 근거 필터를 넓혀 보세요.</div>';
    $('fcPane').innerHTML = '';
    $('fcPane').dataset.id = '';
    return;
  }
  if (W && !rows.slice(0, FC_BATCH).some((x) => x.id === fsState.sel)) fsState.sel = rows[0].id;
  $('fcList').replaceChildren();
  $('fcList').scrollTop = 0;
  fsState.shown = 0;
  appendForecast();
  showForecastPane(W ? rows.find((x) => x.id === fsState.sel) : null);
}

function appendForecast() {
  const list = $('fcList');
  const chunk = fsState.rows.slice(fsState.shown, fsState.shown + FC_BATCH);
  const wide = window.wide();
  $('fcMoreRows')?.remove();
  const box = list.querySelector('.day-rows') || (list.insertAdjacentHTML('beforeend', '<section class="day-g"><div class="day-rows"></div></section>'), list.querySelector('.day-rows'));
  box.insertAdjacentHTML('beforeend', chunk.map(row => forecastRowHtml(row, wide)).join(''));
  fsState.shown += chunk.length;
  const remaining = fsState.rows.length - fsState.shown;
  if (remaining) list.insertAdjacentHTML('beforeend', `<button type="button" class="more-btn" id="fcMoreRows">다음 ${Math.min(remaining, FC_BATCH)}건 보기 · ${window.countText(remaining)}건 남음</button>`);
}

// 앞으로 여섯 달 동안 달마다 몇 건이 나올지(아직 안 뜬 것만) 막대로 보여 준다.
function monthStripHtml(all) {
  const now = new Date(Date.now() + 9 * 3600000);
  const months = Array.from({ length: 6 }, (_, i) => { const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + i, 1)); return d.toISOString().slice(0, 7); });
  const cnt = months.map((m) => all.filter((x) => !x.posted && x.expectedMonth === m));
  const max = Math.max(1, ...cnt.map((c) => c.length));
  return `<div class="fc-months" role="img" aria-label="달별 예상 공고 수">${months.map((m, i) => {
    const amt = cnt[i].reduce((s, x) => s + sizeAmt(x), 0);
    return `<div class="fc-m"><span class="fc-m-bar"><i style="height:${Math.round((cnt[i].length / max) * 100)}%"></i></span><b>${cnt[i].length}</b><small>${Number(m.slice(5))}월</small><small class="fc-m-amt">${amt ? Math.round(amt / 1e8).toLocaleString('ko-KR') + '억' : ''}</small></div>`;
  }).join('')}</div>`;
}

// 실제 게시일 − 예상일(일). 앞당겨졌으면 음수.
function postedGap(x) {
  if (!x.posted?.postedAt || !x.expectedDate) return null;
  const a = Date.parse(x.posted.postedAt), b = Date.parse(x.expectedDate);
  return Number.isFinite(a) && Number.isFinite(b) ? Math.round((a - b) / 86400e3) : null;
}
const medianAbs = (v) => { if (!v.length) return null; const a = v.map(Math.abs).sort((x, y) => x - y); return a[a.length >> 1]; };
const fmtMd = (d) => `${Number(d.slice(5, 7))}.${Number(d.slice(8, 10))}`;
const mdKo = (d) => `${Number(d.slice(5, 7))}월 ${Number(d.slice(8, 10))}일`;
const ACC_TEXT = {
  tight: '해마다 거의 같은 때(±1주) 나왔어요.',
  steady: '해마다 비슷한 때(±2주) 나왔어요.',
  loose: '해마다 날짜가 조금씩(±한 달) 달랐어요.',
  wild: '해마다 날짜가 크게 달랐어요.',
  one: '작년 한 번만 확인된 연례 사업이에요.',
};

const CONF_LABEL = { high: ['높음', 'good'], medium: ['보통', 'warn'], low: ['참고', ''] };

// 예측은 '몇 월쯤'까지만 믿을 만하므로 날짜(오늘·D-n) 대신 달 단위로 말한다.
// 사전규격이 뜬 사업의 예상 공고 달: 공개일 + 보통 걸리는 날(가운데값). 이미 지났으면 이번 달.
const specDue = (openedAt) => Date.parse(`${String(openedAt || '').slice(0, 10)}T00:00:00+09:00`) + (store.forecast?.specLead?.p50 ?? 9) * 86400e3;
// 'YYYY-MM'. 이미 지난 날이면 이번 달로 본다
const ymFrom = (ms) => new Date(Math.max(ms || 0, Date.now()) + 9 * 3600e3).toISOString().slice(0, 7);
const specMonth = (openedAt) => `${Number(ymFrom(specDue(openedAt)).slice(5))}월`;
function forecastWhen(x) {
  const now = new Date(Date.now() + 9 * 3600000);
  const nowIdx = now.getUTCFullYear() * 12 + now.getUTCMonth();
  const y = Number(x.expectedDate.slice(0, 4)), m = Number(x.expectedDate.slice(5, 7));
  const diff = y * 12 + (m - 1) - nowIdx;
  const month = `${m}월`;
  if (x.posted) return { month, rel: '공고 떴어요', long: `공고 떴어요${x.posted.postedAt ? ` · ${fmtMd(x.posted.postedAt)} 게시` : ''}` };
  if (x.prespec && !x.late) return { month: specMonth(x.prespec.openedAt), rel: '사전규격 공개', long: `사전규격이 ${x.prespec.openedAt ? fmtMd(x.prespec.openedAt) + '에 ' : ''}공개됐어요 · 곧 공고` };
  if (x.late) return { month, rel: '안 나올 수도', long: '예상일이 꽤 지나 올해는 안 나올 수 있어요' };
  if (x.daysUntil < 0) return { month, rel: '곧 나올 듯', long: '예상일이 지났지만 아직 오차 범위 안이에요' };
  if (diff <= 0) return { month, rel: '이번 달', long: '이번 달 중 공고 예상' };
  if (diff === 1) return { month, rel: '다음 달', long: '다음 달 중 공고 예상' };
  return { month, rel: `${diff}개월 뒤`, long: `${diff}개월 뒤 공고 예상` };
}

function forecastRowHtml(x, W) {
  const on = W ? fsState.sel === x.id : fsState.open.has(x.id);
  const fw = forecastWhen(x);
  const when = x.prespec && !x.posted && !x.late ? `<b>${fw.month}</b><small class="fc-spec">곧 공고</small>` : x.posted ? `<b>${fw.month}</b><small class="fc-posted">공고 뜸</small>` : `<b>${fw.month}</b><small>${fw.rel}</small>`;
  const whenCls = ''; // 예측은 마감이 아니므로 급함(빨강·주황) 색을 쓰지 않는다
  const [cLbl, cCls] = CONF_LABEL[x.confidence] || ['참고', ''];
  const flags = [
    `<span class="flag ${cCls === 'good' ? 'fit-ok' : cCls === 'warn' ? 'warn' : ''}" title="이력이 비슷한 사업을 지난 자료로 시험해 2주 안에 맞힌 비율">${x.cycles}회 반복 · 적중 ${x.acc?.hit14 ?? '-'}%</span>`,
    x.takeover?.tier === 'high' ? '<span class="flag" title="조건이 비슷한 과거 사업에서 수행사가 바뀐 비율">교체 가능성 높은 편</span>' : '',
    x.late ? '<span class="flag">올해 안 나올 수도</span>' : '',
    x.prespec ? '<span class="flag fit-ok">사전규격 공개</span>' : '',
    x.years ? `<span class="flag" title="지난번이 여러 해 계약이라 끝나는 때에 맞춰 예측했어요">지난번 ${x.years}년 계약</span>` : '',
    x.trend != null && Math.abs(x.trend) >= 5 ? `<span class="flag">규모 ${x.trend > 0 ? '+' : '−'}${Math.abs(x.trend)}%</span>` : '',
    x.incumbent ? `<span class="flag inc">${escH(shortCo(x.incumbent.name))}${x.incumbent.streak >= 2 ? ` ${x.incumbent.streak}회 수주` : ''}</span>` : '',
  ].filter(Boolean).join('');
  return `<article class="item ${on ? (W ? 'sel' : 'open') : ''}">
    <button class="row" data-id="${escH(x.id)}" ${W ? `aria-current="${on}"` : `aria-expanded="${on}"`}>
      <span class="when ${whenCls}">${when}</span>
      <span class="rbody">
        <span class="rtitle">${escH(x.title)}</span>
        <span class="rline"><span class="rmeta"><span>${escH(x.org)}</span><span class="rkind"><i class="kd k-${x.kind}"></i>${window.KINDS?.[x.kind] || '기타'}</span></span>
        <span class="rflags">${flags}</span></span>
      </span>
      <span class="rside"><b>${eokF(sizeAmt(x) || null)}</b><small>${x.years && !x.size?.spec ? `${x.years}년 치` : '예상 규모'}</small></span>
    </button>
    ${!W && on ? forecastDetailHtml(x) : ''}
  </article>`;
}

function selectForecast(id) {
  const next = fsState.rows.find((x) => x.id === id);
  if (!next) return;
  fsState.sel = id;
  for (const b of $('fcList').querySelectorAll('button.row')) {
    const on = b.dataset.id === id;
    b.parentElement.classList.toggle('sel', on);
    b.setAttribute('aria-current', on);
  }
  showForecastPane(next);
}

function showForecastPane(cur) {
  const pane = $('fcPane');
  if (!pane) return;
  if (pane.dataset.id === (cur ? cur.id : '')) return;
  pane.dataset.id = cur ? cur.id : '';
  pane.innerHTML = cur ? `<div class="pane-h">
      <div class="pane-tags">
        <span class="badge"><i class="kd k-${cur.kind}"></i>${window.KINDS?.[cur.kind] || '기타'}</span>
        <span class="badge ${cur.confidence === 'high' ? 'st-ok' : 're'}">발주 이력 ${cur.cycles}회</span>
      </div>
      <h2>${escH(cur.title)}</h2>
      <div class="pane-org">${escH(cur.org)}${cur.category ? ` · ${escH(cur.category)}` : ''}</div>
    </div>${forecastDetailHtml(cur)}` : '';
  pane.scrollTop = 0;
}

// 하던 업체가 빠질 가능성. 숫자는 모델이 부른 확률이 아니라, 같은 단계로 나온 과거 사업에서 실제로 바뀐 비율이다.
const SWAP_LABEL = { high: '높은 편', mid: '보통', low: '낮은 편', quote: '견적 경쟁' };
function takeoverHtml(t) {
  if (!t || t.real == null) return '';
  const why = [
    t.n === 1 ? '지난번에 한 곳만 참여했어요' : t.n ? `지난번에 ${t.n}곳이 겨뤘어요` : '',
    t.moved ? '전에도 수행사가 바뀐 적이 있어요' : '',
    t.orgWins >= 3 ? `지금 업체가 이 기관에서 ${t.orgWins}건을 땄어요` : '',
    t.renew?.[0] >= 4 ? (t.renew[1] ? `지금 업체는 맡던 사업의 다음 입찰 ${t.renew[0]}번 중 ${t.renew[1]}번은 다른 곳이 땄어요` : `지금 업체는 맡던 사업의 다음 입찰 ${t.renew[0]}번을 모두 지켰어요`) : '',
  ].filter(Boolean);
  const lead = t.tier === 'quote' ? '여러 곳이 값을 써내는 방식이라 수행사가 자주 바뀌어요.' : '';
  const base = store.forecast?.takeover?.base;
  const rivals = (t.rivals || []).map((r) => `<a class="co" href="#company/${escH(r.bizno)}">${escH(r.name)}</a>`).join(', ');
  return `<h3 class="psec">수행사가 바뀔 가능성</h3>
    <div class="fc-acc fc-swap"><b>${SWAP_LABEL[t.tier]} · 비슷한 사업 100건 중 ${t.real}건에서 바뀜${base ? ` (전체 평균 ${base}건)` : ''}</b>
      <span>${[lead, ...why.map((w) => w + '.')].filter(Boolean).join(' ')}</span>
      ${rivals ? `<span>지난번에 함께 참여한 곳: ${rivals}</span>` : ''}
    </div>`;
}

function forecastDetailHtml(x) {
  const dueText = forecastWhen(x).long;
  const gap = postedGap(x);
  const specBox = x.prespec && !x.posted ? `<div class="fc-spec-box">
      <span class="fc-posted-k">사전규격이 공개됐어요 · 보통 몇 주 안에 본 공고</span>
      <b>${escH(x.prespec.title)}</b>
      <small>${[x.prespec.openedAt && `${fmtMd(x.prespec.openedAt)} 공개`, x.prespec.closeAt && `의견 마감 ${fmtMd(x.prespec.closeAt)}`, x.prespec.budget && `배정예산 ${eokF(x.prespec.budget)}`, x.prespec.no && `등록번호 ${x.prespec.no}`].filter(Boolean).map(escH).join(' · ')}</small>
      <span class="fc-spec-tip">규격서에 의견을 내면 요구사항에 반영될 수 있어요. <a href="https://www.g2b.go.kr/link/PRVA004_02/?bfSpecRegNo=${encodeURIComponent(x.prespec.no)}" target="_blank" rel="noopener">나라장터에서 규격 보기</a></span>
      <div class="fc-spec-doc" data-spec-doc="${escH(x.prespec.no)}">${specDocHtml(x.prespec.no)}</div>
    </div>` : '';
  // 규격서 요약은 열었을 때 받아서 채운다
  if (specBox && !store.specDocs) fetchJson('specDocs', 'data/spec-docs.json').then(() => document.querySelectorAll('[data-spec-doc]').forEach((el) => { el.innerHTML = specDocHtml(el.dataset.specDoc); }));
  const postedBox = x.posted ? `<a class="fc-posted-box" href="#?bid=${encodeURIComponent(x.posted.id)}">
      <span class="fc-posted-k">예측했던 공고가 실제로 올라왔어요${gap != null ? ` · ${gap === 0 ? '예상일 그대로' : `예상보다 ${Math.abs(gap)}일 ${gap < 0 ? '일찍' : '늦게'}`}` : ''}</span>
      <b>${escH(x.posted.title)}</b>
      <small>${[x.posted.postedAt && `${fmtMd(x.posted.postedAt)} 게시`, x.posted.deadline && `입찰 마감 ${escH(mdhm(x.posted.deadline))}`].filter(Boolean).join(' · ')}</small>
      <span class="fc-posted-go">공고 보러 가기 →</span>
    </a>` : '';
  const incBox = x.incumbent ? `<div class="strat-alert warn">
      <div class="strat-alert-k">${x.incumbent.streak >= 2 ? `최근 확인된 수주 ${x.incumbent.streak}회` : '최근 수주사'}</div>
      <div class="strat-alert-v"><a class="co" href="#company/${escH(x.incumbent.bizno)}">${escH(x.incumbent.name)}</a></div>
    </div>` : '';
  const histRows = (x.history || []).map((h) => `<a href="#results" data-goto="${escH(h.id)}">
      <span class="hs ok">${escH(h.year)}</span>
      <span class="ht"><b>${escH(String(h.date).replaceAll('-', '.'))} 기준</b>${h.title ? `<small class="h-was">그때 이름: ${escH(h.title)}</small>` : ''}<small>${h.years ? `${h.years}년 계약 · ` : ''}${escH(h.winner || '낙찰자 미확인')}${h.participants ? ` · ${h.participants}곳 참여` : ''}${h.rate != null ? ` · 투찰률 ${pct2(h.rate)}` : ''}</small></span>
      <span class="ha">${eokF(h.amount)}</span>
    </a>`).join('');
  return `<div class="detail">
    ${postedBox}
    <div class="keyrow">
      <div class="kf kf-amt"><small>예상 공고일</small><b>${escH(mdKo(x.expectedDate))}쯤</b><span>${escH(dueText)}</span></div>
      <div class="kf"><small>공고될 만한 범위</small><b>${x.rangeFrom ? `${escH(fmtMd(x.rangeFrom))} ~ ${escH(fmtMd(x.rangeTo))}` : '-'}</b><span>${x.expectedOpen ? `개찰은 보통 ${x.lead}일 뒤(${escH(fmtMd(x.expectedOpen))}쯤)` : ''}</span></div>
      <div class="kf"><small>예상 규모</small><b>${eokF(sizeAmt(x) || null)}</b><span>${x.size?.spec ? '사전규격 예산 기준' : x.years ? `지난번 ${x.years}년 치 · 한 해 ${eokF(sizeAmt(x) / x.years)}` : '지난번 금액 기준'}</span></div>
      <div class="kf"><small>평균 참여 업체</small><b>${x.avgParticipants != null ? `${x.avgParticipants}곳` : '-'}</b><span>${x.avgRate != null ? `투찰률 ${pct2(x.avgRate)}` : ''}</span></div>
    </div>
    ${specBox}
    ${x.prespec && !x.posted ? `<div class="fc-acc"><b>얼마나 믿을 만한가요?</b><span>사전규격 공개일부터 센 날짜예요.${store.forecast?.specLead ? ` 규격이 뜬 사업 10건 중 8건은 ${store.forecast.specLead.p10}~${store.forecast.specLead.p90}일 뒤에 공고됐어요.` : ''}</span></div>` : x.acc ? `<div class="fc-acc"><b>얼마나 믿을 만한가요?</b><span>${escH(ACC_TEXT[x.acc.bucket] || '')} 이런 사업은 지난 자료로 시험해 보니 <strong>10건 중 ${Math.round(x.acc.hit14 / 10)}건</strong>이 ±2주, ${Math.round(x.acc.hit30 / 10)}건이 ±한 달 안에 공고됐어요.</span></div>` : ''}
    ${x.size?.lo && !x.posted ? `<div class="fc-acc"><b>규모는 얼마나 맞을까요?</b><span>${x.size.spec ? '규격에 적힌 예산으로 보면' : '비슷한 사업의 지난 변화로 보면'} 10건 중 8건쯤이 <strong>${eokF(x.size.lo)} ~ ${eokF(x.size.hi)}</strong> 안에 들어요.${x.years && !x.size.spec ? ' 이번에 한 해만 계약하면 그만큼 작아져요.' : ''}</span></div>` : ''}
    ${x.come != null && !x.posted ? `<div class="fc-acc"><b>정말 공고로 나올까요?</b><span>${comeText(x)}${x.late ? ' 이미 다른 이름이나 수의계약으로 진행됐을 수 있어, 추천에서는 뺐어요.' : ''}</span></div>` : ''}
    <div class="pane-actions">
      ${x.daysUntil >= 1 && !x.posted ? `<button type="button" class="cta" data-fc-ics="${escH(x.id)}" title="구글·아웃룩·아이폰 캘린더에 넣을 수 있는 일정 파일(.ics)을 받아요">내 캘린더에 추가</button>` : ''}
      <a class="cta ghost" href="#agency/${encodeURIComponent(x.org)}">이 기관 분석 보기</a>
    </div>
    ${incBox ? `<h3 class="psec">수주 업체</h3>${incBox}` : ''}
    ${takeoverHtml(x.takeover)}
    <h3 class="psec">과거 발주 이력</h3>
    <div class="orghist">${histRows}</div>
    <div class="note">과거 개찰 시기 기준 · 금액은 계약액, 미확인 시 낙찰액 또는 추정가격이에요.</div>
  </div>`;
}

// ---------- 내 회사가 노릴 사업 (#targets) ----------
// 순서 = 회사가 실제로 들어갈 만한 정도(match.js, 과거 참여로 배움) × √수주 가능성(chance.mjs). 시험 성적은 shapes.model.check.
const TG_TOP = 20;
const tgState = { mode: 'all', rows: new Map(), door: { tab: 'open', kind: '', more: false } };
const openNow = (b) => { const t = b._dl ?? window.parseDeadline?.(b.deadline); return t != null && t > Date.now(); };

// 입찰 마감일이 없는 공고는 개찰일로 적는다
const dueOf = (b) => (b._dlWord === '방문 제출' && b.doc?.due ? { deadline: b.doc.due.to, due: '방문 제출' } : b.deadline ? { deadline: b.deadline, due: '입찰 마감' } : { deadline: b.detail?.opening || '', due: '개찰' });

function targetRows(shape, model) {
  const p = store.profile, rows = [], out = [];
  const me = joinProfile();
  const push = (x, bid, ch, extra, need) => {
    if (!ch || ch.type === 'sole') return;
    if ((p.minAmount && x.amount && x.amount < p.minAmount) || (p.maxAmount && x.amount > p.maxAmount)) return;
    const w = winChance(bid, ch);
    if (!w || w.score == null) return;
    const mine = ch.inc === p.bizno, lost = !mine && !!ch.joined?.includes(p.bizno);
    const flat = flatTitle(x.title);
    const words = Object.entries(shape.words).filter(([k]) => flat.includes(k)).sort((a, b) => b[1] - a[1]).map(([k]) => k);
    const org = shape.orgs[x.org];
    if (!mine && !lost && !words.length && !org) return; // 가깝다고 말할 근거가 없으면 권하지 않는다
    // 지난번에 우리 회사가 맡은 사업이면 자격을 잘못 읽었을 가능성이 커서 빼지 않는다
    const why = w.blocked ? evaluateFit(bid).issue?.text || '참가 자격이 맞지 않음' : mine || !need ? '' : cannotJoin(me, need);
    const v = matchVector({ ...shape, bizno: p.bizno }, { flat, org: x.org, kind: x.kind, amount: x.amount, incumbent: ch.inc, joined: new Set(ch.joined) });
    // 아직 공고 전이면 공고로 나올 확률만큼 뒤로 물린다
    (why ? out : rows).push({ ...x, ...extra, why, type: ch.type, mine, lost, words, orgN: org, p: (w.sort / 100) * ((extra.come ?? 100) / 100), inc: mine ? '' : ch.incName || '', incNo: ch.inc || '', chance: w.score, factors: w.factors, rank: targetRank(model.w, v, w.sort / 100) * ((extra.come ?? 100) / 100) });
  };
  for (const b of window.state?.items || []) {
    if (!openNow(b)) continue;
    const st = store.strategy.byBid?.[b.id];
    push({ title: b.title, org: b.org, amount: b.amount, kind: window.kindOf?.(b) }, b, st?.ch, { id: b.id, href: `#?bid=${encodeURIComponent(b.id)}`, ...dueOf(b), re: isReBid(b), ym: ymFrom(b._dl ?? window.parseDeadline?.(b.deadline)), size: b.amount ? { v: b.amount * EST_TO_WON } : null, tier: st?.annual?.takeover?.tier }, { regions: b.regions, codes: (b.licenses || []).map((l) => l.name.match(/\/\s*(\d{4})\s*$/)?.[1]).filter(Boolean) });
  }
  for (const f of store.forecast?.items || []) {
    if (f.posted || f.late) continue;
    push({ title: f.title, org: f.org, amount: sizeAmt(f) || null, kind: f.kind }, { title: f.title, org: f.org, amount: sizeAmt(f) || null }, f.ch, { fc: f.id, href: `#forecast?q=${encodeURIComponent(f.title)}`, when: forecastWhen(f), ym: ymFrom(f.prespec ? specDue(f.prespec.openedAt) : Date.parse(f.expectedDate)), size: f.size || { v: sizeAmt(f) }, come: f.come, daysUntil: f.daysUntil, cycles: f.cycles, tier: f.takeover?.tier, spec: f.prespec?.openedAt, specNo: f.prespec?.no }, specNeed(f.prespec?.no));
  }
  // 이력에는 없지만 사전규격이 뜬 사업
  for (const s of store.forecast?.specs || []) {
    push({ title: s.title, org: s.org, amount: s.amount, kind: s.kind }, { title: s.title, org: s.org, amount: s.amount }, s.ch, { fc: s.no, specNo: s.no, specOnly: true, href: `https://www.g2b.go.kr/link/PRVA004_02/?bfSpecRegNo=${encodeURIComponent(s.no)}`, when: { month: specMonth(s.openedAt), rel: '사전규격 공개' }, ym: ymFrom(specDue(s.openedAt)), size: { v: s.amount || 0 }, come: s.come, spec: s.openedAt }, specNeed(s.no));
  }
  const byRank = (a, b) => b.rank - a.rank;
  return { rows: rows.sort(byRank), out: out.sort(byRank) };
}
const joinProfile = () => ({ region: store.profile.region, size: store.profile.size, codes: ownedIndustries().codes });
// 규격서에서 읽은 참가 조건
function specNeed(no) {
  const d = no && store.specDocs?.items?.[no];
  return d ? { regions: d.regions, codes: licenseCodesOf(d.licenses), size: d.size, noLarge: d.noLarge, noMid: d.noMid } : null;
}

const newKey = (x) => x.id || x.specNo;
// 새로 뜬 추천: 지난번에 '노릴 사업'을 본 뒤 올라온 공고와 사전규격 중 추천에 드는 것. 메뉴에는 아직 안 본 개수를 적는다.
function freshTargets(rows, view) {
  const biz = store.profile.bizno, all = loadJson(TARGETS_KEY, {}), now = Date.now();
  // 공고는 공고 번호로, 공고 전 사업은 사전규격 번호로 기억한다. 규격이 공고로 바뀌면 번호가 달라져 다시 알린다.
  const best = (list) => [...list.filter((x) => x.mine), ...list.filter((x) => !x.mine).slice(0, TG_TOP)];
  const picks = [...best(rows.filter((x) => x.id)), ...best(rows.filter((x) => !x.id))].map(newKey).filter(Boolean);
  const { unseen, shown } = newPicks(all[biz], picks, now);
  // 분석이 아직 안 된 공고까지 본 것으로 치면 나중에 추천돼도 알리지 못한다
  const openIds = (window.state?.items || []).filter((b) => openNow(b) && store.strategy.byBid?.[b.id]).map((b) => b.id);
  const specIds = [...(store.forecast?.items || []).map((f) => f.prespec?.no).filter(Boolean), ...(store.forecast?.specs || []).map((s) => s.no)];
  if (openIds.length && store.forecast) {
    const next = markPicks(all[biz], [...openIds, ...specIds], unseen, now, view);
    if (next !== all[biz]) saveStorage(TARGETS_KEY, { ...all, [biz]: next });
  }
  setTargetCount(view ? 0 : unseen.length);
  return new Set(shown);
}
function setTargetCount(n) {
  const tab = document.querySelector?.('.tabs [data-tab="targets"]');
  if (!tab) return;
  tab.querySelector('.tab-n')?.remove();
  if (n) tab.insertAdjacentHTML('beforeend', `<span class="tab-n">${n}<span class="sr-only">건 새로 뜸</span></span>`);
}
// 다른 화면을 보고 있을 때 메뉴 숫자만 맞춘다. 공고 목록이 먼저 뜨게 조금 늦게 받는다.
async function updateTargetCount() {
  const p = store.profile;
  if (!p.bizno) return setTargetCount(0);
  if (!window.state?.items?.length || !$('view-targets')?.hidden) return;
  const [shapes, strategy, index, forecast] = await Promise.all([fetchJson('shapes', 'data/company-shape.json'), fetchJson('strategy', 'data/strategy.json'), fetchJson('companyIndex', 'data/company-index.json'), fetchJson('forecast', 'data/forecast.json'), fetchJson('specDocs', 'data/spec-docs.json')]);
  if (p !== store.profile || !$('view-targets')?.hidden) return;
  const shape = shapes?.items?.[p.bizno];
  if (!shape || !shapes.model || !strategy || !index || !forecast) return setTargetCount(0);
  freshTargets(targetRows(shape, shapes.model).rows, false);
}

// 공고로 나올 확률(strategy.mjs comeTable): 지난 자료로 시험한 비율
function comeText(x) {
  if (x.prespec || x.spec) {
    const d = Math.floor((Date.now() - Date.parse(String(x.prespec?.openedAt || x.spec).replace(' ', 'T') + '+09:00')) / 864e5);
    return `규격이 뜬 지 ${d}일 됐어요. 이만큼 지나도록 공고가 없던 사업은 100건 중 <strong>${x.come}건</strong>꼴로 공고됐어요.`;
  }
  const what = x.daysUntil < 0 ? `예상일이 ${x.daysUntil < -14 ? '2주 넘게' : x.daysUntil < -7 ? '1~2주' : '막'} 지나도록 공고가 없던` : x.cycles > 1 ? '비슷한 때 나오고 두 해 넘게 이어진' : '비슷한 때 나오고 작년에 한 번 확인된';
  return `지난 자료로 시험해 보니 ${what} 사업은 100건 중 <strong>${x.come}건</strong>이 예상일${x.daysUntil < 0 ? '이 지난 뒤' : '부터'} 두 달 안에 비슷한 이름으로 공고됐어요.`;
}

// ---------- 수주 전망 ----------
// 고른 사업들에 참여한다고 볼 때의 기대 수주액. 계산과 과거 시험은 outlook.js · scripts/outlook.mjs
const EST_TO_WON = 1.075; // 추정가격 → 부가세 든 금액(strategy.mjs 와 같은 값)
const OUTLOOK_KEY = 'bidBoardOutlook:v1'; // 회사별로 직접 넣고 뺀 사업
// 처음에 넣어 두는 새 사업 수: 회사가 반년에 참여해 온 횟수(지킬 사업 포함)에 맞춘다. 적어도 한 건, 많아도 20건
const olPace = () => store.shapes?.items?.[store.profile.bizno]?.pace;
const olNew = (mine) => Math.max(1, Math.min(TG_TOP, (olPace() ?? 5) - mine));
const olKey = (x) => x.id || x.fc;
const outlookPicks = () => loadJson(OUTLOOK_KEY, {})[store.profile.bizno] || {};
function outlookRows(rows) {
  const end = Date.now() + 180 * 864e5, saved = outlookPicks();
  const can = rows.filter((x) => x.size?.v > 0 && x.p > 0 && x.ym && x.ym <= ymFrom(end));
  const base = new Set([...can.filter((x) => x.mine), ...can.filter((x) => !x.mine).slice(0, olNew(can.filter((x) => x.mine).length))].map(olKey));
  const near = new Set([...can.filter((x) => x.mine), ...can.filter((x) => !x.mine).slice(0, TG_TOP)].map(olKey));
  return can.filter((x) => near.has(olKey(x)) || saved[olKey(x)])
    .map((x) => ({ x, on: saved[olKey(x)] != null ? !!saved[olKey(x)] : base.has(olKey(x)), p: x.p, v: x.size.v, lo: x.size.lo, hi: x.size.hi, month: x.ym }))
    .sort((a, b) => b.p * b.v - a.p * a.v);
}
const cnt1 = (n) => (n < 10 ? Math.round(n * 10) / 10 : Math.round(n));
function outlookBodyHtml(rows) {
  const list = outlookRows(rows), on = list.filter((r) => r.on), c = store.forecast.outlook;
  if (!list.length) return '';
  const o = outlook(on);
  const months = [];
  for (let d = new Date(`${ymFrom(Date.now())}-01T00:00:00Z`), end = ymFrom(Date.now() + 180 * 864e5); ; d.setUTCMonth(d.getUTCMonth() + 1)) {
    const ym = d.toISOString().slice(0, 7);
    if (ym > end) break;
    months.push({ ym, ...(o.months[ym] || { n: 0, v: 0, w: 0 }) });
  }
  const top = Math.max(...months.map((m) => m.v), 1), busy = months.reduce((a, b) => (b.n > a.n ? b : a));
  const more = list.find((r) => !r.on); // 기대 금액이 큰 순서라 첫 번째가 가장 크다
  const lead = on[0], share = lead && o.v ? (lead.p * lead.v) / o.v : 0;
  const tips = [
    on.length > 2 && share >= 0.35 ? `기대 금액의 ${Math.round(share * 100)}%가 '${lead.x.title}' 한 건에 달려 있어요.` : '',
    busy.n >= 4 && busy.n >= on.length * 0.35 ? `${Number(busy.ym.slice(5))}월에 ${busy.n}건이 몰려 있어요.` : '',
    more && o.v && more.p * more.v >= o.v * 0.08 ? `빼 둔 '${more.x.title}'에도 참여하면 기대 금액이 ${eokF(more.p * more.v)} 늘어요.` : '',
  ].filter(Boolean);
  const mine = on.filter((r) => r.x.mine).length;
  // 딴 적이 거의 없는 회사는 전망보다 실제로 적게 땄다(scripts/reach.mjs)
  const wins = store.coByBiz?.get(store.profile.bizno)?.w || 0, reach = o.v ? c.reach?.[reachTier(wins)] : null;
  const real = reach ? `<p class="olk-tip olk-real"><b>실제로는 약 ${eokF(Number(((o.v * reach.pct) / 100).toPrecision(2)))}에 가까울 수 있어요.</b> ${wins ? '지금까지 한 번 딴' : '아직 딴 적이 없던'} 회사들은 이렇게 셈한 전망의 ${reach.pct}%만 실제로 땄어요. 추천한 사업 말고 따기 더 어려운 입찰에도 많이 들어갔어요.</p>` : '';
  return `<div class="olk-top"><div><small>기대 수주액</small><b>${on.length ? `약 ${eokF(o.v)}` : '-'}</b></div>
      <div><small>열에 여덟은 이 사이</small><b>${on.length ? `${o.lo ? eokF(o.lo) : '0'} ~ ${eokF(o.hi)}` : '-'}</b></div>
      <div><small>기대 수주 건수</small><b>${on.length ? `${on.length}건 중 ${cnt1(o.w)}건` : '-'}</b></div></div>
    ${real}
    ${on.length ? `<ol class="olk-bars" aria-label="달별 기대 수주액">${months.map((m) => `<li><b>${m.v ? eokF(m.v) : ''}</b><i style="height:${m.v ? Math.max(3, Math.round((m.v / top) * 84)) : 0}px"></i><span>${Number(m.ym.slice(5))}월</span><small>${m.n ? `${m.n}건` : '-'}</small></li>`).join('')}</ol>` : '<p class="note">아래에서 참여할 사업을 하나 이상 골라 주세요.</p>'}
    ${tips.length ? `<p class="olk-tip">${tips.map(escH).join(' ')}</p>` : ''}
    <details class="olk-pick"${tgState.pick ? ' open' : ''}><summary>참여할 사업 고르기 <span>${mine ? `지켜야 할 사업 ${mine}건 · ` : ''}새 사업 ${on.length - mine}건 넣음</span></summary>
      <ul>${list.map((r) => `<li><label><input type="checkbox" data-olk="${escH(olKey(r.x))}"${r.on ? ' checked' : ''}><span><b>${escH(r.x.title)}</b><small>${escH(r.x.org)} · ${Number(r.month.slice(5))}월 · ${eokF(r.v)}${r.x.mine ? ' · 지난번 우리 회사' : ''}</small></span><em>${eokF(r.p * r.v)}<small>기대 금액</small></em></label></li>`).join('')}</ul></details>
    <details class="how"><summary>어떻게 계산했나요</summary><p>${olPace() ? `지난 1년 동안 반년에 ${olPace()}번쯤 입찰해서, 새 사업은 ${olPace() > TG_TOP ? `추천 위쪽 ${TG_TOP}건까지` : '그 횟수에 맞춰'} 먼저 넣어 뒀어요. ` : ''}기대 금액은 예상 규모에 수주 가능성과 공고될 확률을 곱한 값이고, 부가세를 포함해요. 지난 1년으로 돌아가 회사들이 실제로 참여한 ${window.countText(c.n)}건에 맞춰 보니 전망 ${eokF(c.said)}, 실제 ${eokF(c.real)}이었어요. 한 회사씩 보면 ${c.inside}%가 범위 안에 들었어요. 미리 알 수 없던 새 사업은 빠져 있어요. 지난 시험에서 회사들이 딴 금액 중 미리 내다본 사업은 ${c.cover}%였어요.</p></details>`;
}
const outlookHtml = (rows) => {
  const body = store.forecast?.outlook ? outlookBodyHtml(rows) : '';
  return body && `<section class="tg-card olk"><div class="tg-h"><h2>6개월 수주 전망</h2><span>고른 사업에 모두 참여할 때</span></div><div id="olkBody">${body}</div></section>`;
};
// ---------- 경쟁사 분석 (rival.js) ----------
const recText = (r) => (r ? `${r[0]}승 ${r[1]}패` : '기록 없음');
async function fillRivals(rows) {
  const p = store.profile, ins = await fetchJson('companyInsight', 'data/company-insight.json'), box = $('rivalBox');
  if (!ins || !box || p !== store.profile) return;
  const { met, held } = rivalBoard(rows, ins.items, p.bizno);
  if (!met.length && !held.length) return;
  const row = (c) => {
    const keep = ins.items[c.b]?.keep;
    return `<li><a href="#company/${escH(c.b)}"><span><b>${escH(shortCo(c.name))}</b><small>${[c.rec && `맞대결 ${recText(c.rec)}`, keep && `맡던 사업 ${keep[1]}번 중 ${keep[0]}번 지킴`].filter(Boolean).join(' · ')}</small></span>
      <em>${c.n}건<small>노릴 만한 사업</small></em></a></li>`;
  };
  const group = (title, list) => (list.length ? `<h3>${title}</h3><ul class="rivl-list">${list.map(row).join('')}</ul>` : '');
  box.innerHTML = `<div class="tg-h"><h2>경쟁사 한눈에</h2><span>누르면 우리 회사와 비교해 보여요</span></div>
    ${group('자주 맞붙는 곳', met)}${group('우리가 노릴 만한 사업을 여럿 맡은 곳', held)}
    <p class="note">맞대결은 둘이 함께 참여해 한 곳이 낙찰된 입찰만 세요.${ins.keepBase ? ` 맡던 사업을 지키는 비율은 평균 ${ins.keepBase}%예요.` : ''}</p>`;
  box.hidden = false;
}
// 업체 화면의 '우리 회사와 비교'. 내 회사를 골랐을 때만 나온다.
async function rivalHtml(bizno) {
  const p = store.profile;
  if (!p.bizno || p.bizno === bizno || !window.state?.items?.length) return '';
  const [shapes, strategy, index, forecast, , ins, brief] = await Promise.all([fetchJson('shapes', 'data/company-shape.json'), fetchJson('strategy', 'data/strategy.json'), fetchJson('companyIndex', 'data/company-index.json'), fetchJson('forecast', 'data/forecast.json'), fetchJson('specDocs', 'data/spec-docs.json'), fetchJson('companyInsight', 'data/company-insight.json'), fetchJson('brief', 'data/target-brief.json')]);
  if (p !== store.profile || !strategy || !index || !forecast || !ins) return '';
  const them = ins.items[bizno] || {}, rec = recordOf(ins.items, p.bizno, bizno, brief?.vs), shape = shapes?.items?.[p.bizno];
  const { rows, out } = shape && shapes.model ? targetRows(shape, shapes.model) : { rows: [], out: [] };
  const held = (x) => x.incNo === bizno;
  const can = rows.filter(held).sort((a, b) => b.p - a.p), no = out.filter(held);
  if (!rec && !can.length && !no.length) return '';
  const lead = [
    rec ? `맞대결은 <b>${recText(rec)}</b>예요.${isBehind(rec) ? ` 전적에서 뒤지는 상대가 맡던 사업은 더 따기 어려웠어요. 지난 시험 ${BEHIND.n}번 중 ${BEHIND.real}%만 땄어요(계산은 ${BEHIND.said}%).${can.length ? ' 아래 수주 가능성은 조금 낮춰 보세요.' : ''}` : ''}` : '함께 겨뤄 승패가 갈린 기록이 없어요.',
    them.strong?.length && `<b>${them.strong.map((o) => escH(o.org)).join(', ')}</b>에서는 이 회사가 강해요. 두 번 이상 딴 기관에서는 다음에도 100번 중 60번 넘게 이겼어요.`,
  ].filter(Boolean);
  const row = (x) => `<li><a href="${escH(x.href)}"${x.specOnly ? ' target="_blank" rel="noopener"' : ''}>${escH(x.title)}</a>
    <small>${[escH(x.org), x.deadline ? `${fmtMd(x.deadline)} ${x.due}` : `${x.when.month} ${x.when.rel}`, eokF(x.amount), x.why ? escH(x.why) : `수주 가능성 <b>${x.chance}%</b>`, x.tier && `수행사 교체 ${SWAP_LABEL[x.tier]}`, x.come != null && `공고될 확률 ${x.come}%`].filter(Boolean).join(' · ')}</small></li>`;
  return `<div class="company-section-head"><h2>우리 회사와 비교</h2><span>${escH(p.name || '내 회사')} 기준</span></div>
    <div class="ci-lead">${lead.map((l) => `<p>${l}</p>`).join('')}</div>
    <div class="ci-grid">${can.length ? `<div class="ci-card"><h3>우리가 노릴 만한 사업<span>지금 이 회사가 맡은 것</span></h3><ul>${can.slice(0, 8).map(row).join('')}</ul></div>` : ''}${no.length ? `<div class="ci-card"><h3>참가하기 어려운 사업<span>자격이 맞지 않음</span></h3><ul>${no.slice(0, 4).map(row).join('')}</ul></div>` : ''}</div>
    ${can.length || no.length ? '' : '<p class="note">이 회사가 맡은 사업 중 여섯 달 안에 다시 나오면서 우리 회사가 해 온 일과 가까운 것은 없어요.</p>'}`;
}

function toggleOutlook(id, on) {
  const all = loadJson(OUTLOOK_KEY, {}), biz = store.profile.bizno;
  saveStorage(OUTLOOK_KEY, { ...all, [biz]: { ...all[biz], [id]: on ? 1 : 0 } });
  const box = $('olkBody'), y = box.querySelector('.olk-pick ul').scrollTop;
  box.innerHTML = outlookBodyHtml(tgState.all);
  box.querySelector('.olk-pick ul').scrollTop = y;
  box.querySelector(`[data-olk="${CSS.escape(id)}"]`)?.focus({ preventScroll: true });
}

function targetRowHtml(x) {
  const why = [
    x.isNew && x.mine ? '지난번에 우리 회사가 맡은 사업' : '',
    x.re && store.strategy?.after?.rounds && ['nego', 'ref'].includes(x.type) ? '재공고 · 마지막 경쟁일 수 있음' : '',
    x.lost ? '비슷한 지난 사업에 참여했던 곳' : '',
    x.orgN ? `이 기관 ${x.orgN[0]}번 참여${x.orgN[1] ? ` · ${x.orgN[1]}번 수주` : ''}` : '',
    x.words.length ? `자주 하는 일: ${x.words.slice(0, 3).map((k) => (/^[a-z0-9]{1,4}$/.test(k) ? k.toUpperCase() : k)).join(', ')}` : '해 온 일과 다를 수 있음',
    x.inc ? `지난번 ${shortCo(x.inc)}` : '',
    x.tier ? `수행사 교체 ${SWAP_LABEL[x.tier]}` : '',
    x.spec ? `${fmtMd(x.spec)} 규격 공개` : '',
    x.come != null ? `공고될 확률 ${x.come}%` : '',
  ].filter(Boolean);
  const when = x.deadline ? [fmtMd(x.deadline), x.due] : [x.when.month, x.when.rel];
  return `<li><details class="tg-item" data-brief="${escH(x.id || x.fc)}"><summary class="tg-row">
    <span class="tg-when"><b>${escH(when[0])}</b><small>${escH(when[1])}</small></span>
    <span class="tg-body"><b>${escH(x.title)}</b><small><strong>${eokF(x.amount)}</strong>${escH(x.org)}</small><small class="tg-why">${why.map((t) => `<span>${escH(t)}</span>`).join('')}</small></span>
    <span class="tg-chance ${x.chance >= 40 ? 'good' : ''}"><b>${x.chance}%</b><small>수주 가능성</small><i aria-hidden="true"><s style="width:${x.chance}%"></s></i></span>
    <svg class="tg-chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>
  </summary><div class="tg-brief"></div></details></li>`;
}

// 사전규격에 붙은 규격서를 읽은 요약. 찾지 못한 항목은 줄을 만들지 않는다.
function specDocHtml(no) {
  const d = store.specDocs?.items?.[no];
  if (!d || d.err) return '';
  if (d.none) return '<h3>규격서 요약</h3><p>첨부에서 읽을 수 있는 규격서를 찾지 못했어요. 나라장터에서 직접 확인해 주세요.</p>';
  const need = [
    d.regions?.length ? `${d.regions.join('·')} 소재 업체` : '',
    d.size === '소기업·소상공인' ? '소기업·소상공인만' : d.size ? '중소기업·소상공인' : d.noMid ? '대·중견기업 제한' : d.noLarge ? '대기업 제한' : '',
    ...(d.licenses || []),
    d.direct?.length ? (/필요/.test(d.direct[0]) ? '직접생산확인' : `직접생산확인: ${d.direct[0]}${d.direct.length > 1 ? ` 등 ${d.direct.length}가지` : ''}`) : '',
  ];
  const rows = [
    ['사업 기간', [d.period]],
    ['계약 방법', [d.method, d.split && `기술 ${d.split[0]} : 가격 ${d.split[1]}`, d.quant && `정량평가 ${d.quant}점`]],
    ['참가 자격', need],
    ['공동 참여', [d.joint && (d.joint === '불가' ? '공동수급 불가' : `공동수급 ${d.joint}`), d.sub && `하도급 ${d.sub === '사전승인' ? '사전 승인 필요' : d.sub}`]],
    ['투입 인력', [d.onsite && (d.onsite === true ? '상주 인력 언급 있음' : `상주 ${d.onsite}명 이상`), (d.pmGrade || d.pmYears) && `PM ${[d.pmGrade && `${d.pmGrade} 이상`, d.pmYears && `경력 ${d.pmYears}년 이상`].filter(Boolean).join(', ')}`]],
    ['설명회', [d.briefing && '참석해야 입찰할 수 있어요']],
  ].map(([k, v]) => [k, v.filter(Boolean)]).filter(([, v]) => v.length);
  const scope = (d.scope || []).slice(0, 3).map((l) => l.replace(/^[^가-힣A-Za-z0-9(「]+/, ''));
  if (!rows.length && !scope.length) return '<h3>규격서 요약</h3><p>규격서에서 자격·기간·평가 내용을 찾지 못했어요.</p>';
  const away = cannotJoin(joinProfile(), specNeed(no));
  return `<h3>규격서 요약 <small>자동으로 읽은 내용이라 원문 확인이 필요해요</small></h3>
    ${away ? `<p class="sd-away">우리 회사는 참가하기 어려워요 · ${escH(away)}</p>` : ''}
    <dl class="spec-doc">${rows.map(([k, v]) => `<div><dt>${k}</dt><dd>${v.map(escH).join(' · ')}</dd></div>`).join('')}${scope.length ? `<div><dt>사업 내용</dt><dd><ul>${scope.map((l) => `<li>${escH(l)}</li>`).join('')}</ul></dd></div>` : ''}</dl>`;
}

// 사업 하나를 펼쳤을 때 보이는 참가 전략. 진행 중 공고는 strategy.json, 공고 전 사업은 target-brief.json 을 쓴다.
function targetBriefHtml(x) {
  const src = x.id ? store.strategy.byBid?.[x.id] : store.brief?.soon?.[x.fc];
  const vs = store.brief?.vs?.[store.profile.bizno] || {};
  const rivals = (src?.rivals || []).filter((r) => r.bizno !== store.profile.bizno).slice(0, 3);
  const record = (b) => (!store.brief ? '' : vs[b] ? `우리와 맞대결 ${vs[b][0]}승 ${vs[b][1]}패` : '우리와 맞대결 기록 없음');
  const co = (b, name) => (b ? `<a class="co" href="#company/${escH(b)}">${escH(shortCo(name))}</a>` : escH(shortCo(name)));
  const top = rivals[0];
  const lead = top?.p >= 40 ? `가장 신경 쓸 곳은 <b>${escH(shortCo(top.name))}</b> · 다시 참여할 확률 ${top.p}%`
    : rivals.length ? '꼭 다시 들어올 것 같은 업체는 없어요.' : '비슷한 사업에 참여한 업체 기록이 없어 경쟁 상대를 알 수 없어요.';
  const side = (list, cls, sign) => (list.length ? list.map((f) => `<li class="${cls}"><b>${sign}${Math.abs(f.pts)}%p</b>${escH(f.text)}</li>`).join('') : '<li>뚜렷한 것이 없어요</li>');
  const by = [...x.factors].sort((a, b) => Math.abs(b.pts) - Math.abs(a.pts));
  const past = (src?.similar || []).slice(0, 3).map((r) => `<li><a href="#results" data-goto="${escH(r.id)}"><span>${escH(r.title)}</span><small>${[r.date.replace(/^(\d{4})-(\d{2}).*/, (_, y, m) => `${y}년 ${Number(m)}월`), r.lead ? `${shortCo(r.lead.name)}${r.lead.others ? ` 외 ${r.lead.others}곳` : ''} 수주` : r.status, r.participants ? `${r.participants}곳 참여` : '', r.amount ? `${r.est ? '추정가격 ' : ''}${eokF(r.amount)}` : '', r.rate != null ? `투찰률 ${pct2(r.rate)}` : ''].filter(Boolean).map(escH).join(' · ')}</small></a></li>`).join('');
  const pr = src?.pricing;
  const price = [
    pr?.floor ? `낙찰하한율은 ${pctF(pr.floor.rate)}예요. ${floorText(pr.floor).replace(/<\/?b>/g, '')}` : pr?.n >= 8 && pr.median != null ? `낙찰한 곳은 대개 투찰률 ${pct2(pr.p25)}~${pct2(pr.p75)}로 써냈어요 (${pr.scope} ${window.countText(pr.n)}건).` : '',
    x.type === 'nego' ? ((r) => (r?.p != null ? `기술평가에서 떨어질 가능성은 ${r.p}%예요(평균 ${r.base}%).${r.org?.[1] ? ` 이 기관은 지난 제안 ${window.countText(r.org[0])}건 중 ${window.countText(r.org[1])}건을 떨어뜨렸어요.` : ''}` : ''))(riskOf(x.org, x.mine)) : '',
    src?.fail ? `유찰될 가능성은 ${src.fail.p}%예요. ${failText(src.fail)}` : '',
  ].filter(Boolean);
  const after = afterFail(x.org, src?.fail, src?.ch?.type || x.type, x.re, x.incNo);
  const sl = store.forecast?.specLead;
  const spec = x.spec ? `<p class="tg-spec">사전규격이 ${fmtMd(x.spec)}에 공개됐어요.${sl ? ` 규격이 뜨면 10건 중 8건은 ${sl.p10}~${sl.p90}일 뒤에 공고가 나와요.` : ''}</p>` : '';
  return `<p class="tg-lead">${lead}</p>${spec}${x.come != null ? `<p class="tg-spec">${comeText(x)}</p>` : ''}${x.specNo ? specDocHtml(x.specNo) : ''}
    <div class="tg-sides"><div><h3>유리한 점 <small>수주 가능성에 주는 영향</small></h3><ul>${side(by.filter((f) => f.pts > 0).slice(0, 3), 'up', '+')}</ul></div>
      <div><h3>불리한 점</h3><ul>${side(by.filter((f) => f.pts < 0).slice(0, 3), 'down', '−')}</ul></div></div>
    ${rivals.length ? `<h3>다시 만날 만한 업체 <small>오른쪽은 다시 참여할 확률</small></h3><ul class="tg-rivals">${rivals.map((r) => `<li><span>${co(r.bizno, r.name)}<small>${[`비슷한 사업 ${r.times}번 참여${r.won ? ` · ${r.won}번 수주` : ''}${lastText(r)}`, record(r.bizno), (src?.ch?.type || x.type) === 'nego' ? failedText(r.bizno) : '', (src?.ch?.type || x.type) === 'nego' ? habitText(r.bizno) : ''].filter(Boolean).join(' · ')}</small></span><b>${r.p}%</b></li>`).join('')}</ul>` : ''}
    ${past ? `<h3>이 기관의 지난 사업</h3><ul class="tg-past">${past}</ul>` : ''}
    ${price.length ? `<h3>가격과 유찰</h3><p>${price.map(escH).join('<br>')}</p>` : ''}
    ${after ? `<h3>${after.head}</h3><ul class="after-list">${after.lines.map((l) => `<li>${escH(l)}</li>`).join('')}</ul>` : ''}
    <a class="chip tg-go" href="${escH(x.href)}"${x.specOnly ? ' target="_blank" rel="noopener"' : ''}>${x.id ? '공고 자세히 보기' : x.specOnly ? '나라장터에서 규격 보기' : '발주 예측에서 보기'}</a>`;
}
async function openTargetBrief(el) {
  const box = el.querySelector('.tg-brief'), x = tgState.rows.get(el.dataset.brief);
  if (!x || box.firstChild) return;
  if (!store.brief) box.innerHTML = '<div class="v-spin"></div>';
  await Promise.all([fetchJson('brief', 'data/target-brief.json'), x.specNo ? fetchJson('specDocs', 'data/spec-docs.json') : null]);
  if (!store.brief && !x.id) box.innerHTML = '<p>참가 전략 자료를 불러오지 못했어요. 잠시 뒤 다시 열어 주세요.</p>';
  else box.innerHTML = targetBriefHtml(x);
}

// ---------- 처음 들어가 볼 만한 사업 (door.js) ----------
// 회사를 고르지 않았거나, 골랐지만 입찰 기록이 적어 추천을 낼 수 없을 때 보여 준다.
const findHtml = `<section class="tg-card door-find"><label for="tgFind">우리 회사 찾기</label>
  <div class="search pm-search">${SEARCH_SVG}<input type="search" id="tgFind" placeholder="회사 이름 또는 사업자번호" autocomplete="off" enterkeyhint="search"></div>
  <div class="pm-suggest" id="tgHits" aria-live="polite" hidden></div>
  <p class="note" id="tgFindNote">고른 회사는 이 브라우저에만 저장돼요. <button type="button" class="linkish" data-tg-profile>자격 조건만 입력하기</button></p></section>`;
function drawFind() {
  const box = $('tgHits'), q = $('tgFind');
  if (!box || !q) return;
  const html = suggestHtml(q.value, '아래에서 자격 조건만 입력해도 돼요.');
  box.hidden = !html;
  box.innerHTML = html;
}
// 회사를 고르면 바로 적용한다. 소재지는 회사 정보로 채우고, 업종은 비워 두면 조달청 등록 업종을 쓴다(ownedIndustries).
function pickCompany(bizno) {
  const co = store.coByBiz.get(bizno);
  if (!co) return;
  const profile = { ...store.profile, bizno: co.b, name: co.n, region: co.r || store.profile.region };
  if (!saveStorage(PROFILE_KEY, profile)) { $('tgFindNote').textContent = '이 브라우저에 저장하지 못했어요. 저장 공간과 권한을 확인해 주세요.'; return; }
  store.profile = profile;
  window.scrollTo(0, 0);
  notify('profile');
}
const loadDoor = () => Promise.all([fetchJson('strategy', 'data/strategy.json'), fetchJson('forecast', 'data/forecast.json'), fetchJson('companyIndex', 'data/company-index.json')]).then(drawFind);
const doorList = () => doorRows({ bids: window.state?.items || [], forecast: store.forecast, strategy: store.strategy, chance: winChance, me: store.profile.bizno,
  due: (b) => b._dl ?? window.parseDeadline?.(b.deadline || b.detail?.opening), reg: (b) => b._regDeadline ?? window.parseDeadline?.(b.detail?.regDeadline), kindOf: (b) => window.kindOf?.(b) });
function doorRowHtml(x) {
  const day = (t) => Math.floor((t + 9 * 3600e3) / 864e5); // 한국 날짜로 센 남은 날
  const w = x.id ? [fmtMd(new Date(x.end + 9 * 3600e3).toISOString()), `D-${day(x.end) - day(Date.now())}`] : ((v) => [v.month, v.rel])(x.fc ? forecastWhen(x.fc) : { month: specMonth(x.sp.openedAt), rel: '사전규격 공개' });
  return `<li><a class="tg-row door-row" href="${escH(x.href)}"${x.out ? ' target="_blank" rel="noopener"' : ''}>
    <span class="tg-when"><b>${escH(w[0])}</b><small>${escH(w[1])}</small></span>
    <span class="tg-body"><b>${escH(x.title)}</b><small>${x.amount ? `<strong>${eokF(x.amount)}</strong>` : ''}${escH(x.org)}</small><small class="tg-why">${doorWhy(x, shortCo).map((t) => `<span>${escH(t)}</span>`).join('')}</small></span>
    <span class="tg-chance ${x.chance >= 40 ? 'good' : ''}"><b>${x.chance}%</b><small>수주 가능성</small><i aria-hidden="true"><s style="width:${x.chance}%"></s></i></span>
    <svg class="tg-chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>
  </a></li>`;
}
function drawDoor() {
  const box = $('doorBox'), d = tgState.door;
  if (!box) return;
  if (!store.strategy) { box.innerHTML = store.errors.has('strategy') ? '<div class="empty"><b>분석 자료를 불러오지 못했어요.</b><button type="button" class="chip" data-retry-analysis>다시 시도</button></div>' : ''; return; }
  if (!window.state?.items?.length) return; // 공고가 오면 bids:ready 가 다시 부른다
  const all = doorList(), kinds = window.KINDS || {}, has = new Set([...all.open, ...all.soon].map((x) => x.kind));
  const pick = (l) => l.filter((x) => !d.kind || x.kind === d.kind), rows = pick(all[d.tab]), shown = d.more ? rows : rows.slice(0, DOOR.top);
  const chip = (k, t) => `<button type="button" class="chip" data-door="${k}" aria-pressed="${d.tab === k}">${t} ${window.countText(pick(all[k]).length)}</button>`;
  const fact = doorFact(store.strategy.chance?.door);
  box.innerHTML = `<section class="tg-card door-card"><div class="tg-h"><h2>처음 들어가 볼 만한 사업</h2></div>
    ${fact}
    <div class="door-tools"><div class="chips" role="group" aria-label="공고 상태">${chip('open', '지금 공고 중')}${chip('soon', '앞으로 나올 것')}</div>
      <select id="doorKind" aria-label="분야"><option value="">전체 분야</option>${Object.entries(kinds).filter(([k]) => has.has(k)).map(([k, t]) => `<option value="${k}" ${d.kind === k ? 'selected' : ''}>${escH(t)}</option>`).join('')}</select></div>
    ${shown.length ? `<ol class="tg-list">${shown.map(doorRowHtml).join('')}</ol>` : '<div class="empty"><b>지금은 조건에 맞는 사업이 없어요.</b>다른 분야나 공고 상태를 골라 보세요.</div>'}
    ${rows.length > shown.length ? `<button type="button" class="door-more" data-door-more>${window.countText(rows.length - shown.length)}건 더 보기</button>` : ''}
    <p class="note">협상 계약만 담았고, 마감이 ${DOOR.days}일 안쪽이거나 참가등록이 끝난 공고는 뺐어요. 수주 가능성은 ${store.profile.bizno ? '우리 회사가' : '보통 업체가'} 참여했을 때의 확률이에요.</p></section>${window.BidSubmit?.needsHtml() || ''}`;
}
// 첫 화면: 회사를 고르지 않은 사람에게 이 목록으로 가는 길을 한 줄로 알린다
function updateDoorEntry() {
  const el = $('doorEntry');
  if (!el) return;
  el.hidden = !!store.profile.bizno;
  if (el.hidden || !store.strategy || !window.state?.items?.length) return;
  const n = doorList().open.length;
  el.querySelector('b').textContent = n ? `처음 들어가 볼 만한 공고 ${window.countText(n)}건` : '우리 회사에 맞는 사업 찾기';
}

async function renderTargetsView() {
  const root = $('view-targets');
  if (!root) return;
  if (!root.dataset.ready) {
    root.dataset.ready = '1';
    root.addEventListener('click', (e) => {
      const b = e.target.closest('[data-tg]');
      if (b) { tgState.mode = b.dataset.tg; renderTargetsView(); }
      if (e.target.closest('[data-tg-profile]')) openProfileModal();
      const more = e.target.closest('[data-tg-more]'); // 폰에서는 다섯 건만 먼저 보인다
      if (more) { tgState.more = true; more.previousElementSibling.classList.remove('is-cut'); more.remove(); }
      const co = e.target.closest('[data-pick-co]');
      if (co) pickCompany(co.dataset.pickCo);
      const d = e.target.closest('[data-door]');
      if (d) { Object.assign(tgState.door, { tab: d.dataset.door, more: false }); drawDoor(); }
      if (e.target.closest('[data-door-more]')) { tgState.door.more = true; drawDoor(); }
    });
    root.addEventListener('input', (e) => { if (e.target.id === 'tgFind') drawFind(); });
    root.addEventListener('keydown', (e) => {
      if (e.target.id !== 'tgFind' || e.key !== 'Enter' || e.isComposing) return;
      const first = root.querySelectorAll('#tgHits [data-pick-co]');
      if (first.length === 1) pickCompany(first[0].dataset.pickCo); // 하나뿐일 때만. 여럿이면 직접 고르게 둔다
    });
    root.addEventListener('change', (e) => { if (e.target.id === 'doorKind') { Object.assign(tgState.door, { kind: e.target.value, more: false }); drawDoor(); } if (e.target.dataset.olk) toggleOutlook(e.target.dataset.olk, e.target.checked); });
    root.addEventListener('toggle', (e) => { if (e.target.matches('.olk-pick')) tgState.pick = e.target.open; if (e.target.open && e.target.matches('.tg-item')) openTargetBrief(e.target); }, true);
    const again = () => { if (!root.hidden) renderTargetsView(); };
    window.addEventListener('bidstrategy:update', (e) => { if (e.detail?.reason === 'profile') again(); if (e.detail?.reason === 'submit' && !root.hidden) drawDoor(); });
    window.addEventListener('bids:ready', again);
  }
  const p = store.profile;
  const ready = !!window.state?.items?.length;
  const head = (sub) => `<div class="board-page-head tg-head"><div><h1>노릴 사업</h1><p>${sub}</p></div>${p.bizno ? '<button type="button" class="chip" data-tg-profile>회사 바꾸기</button>' : ''}</div>`;
  if (!p.bizno) {
    // 이름을 치는 동안 다른 자료가 도착해도 입력 칸을 다시 그리지 않는다
    if (!$('tgFind')) root.innerHTML = head('회사 이름만 넣으면 우리 회사에 맞는 사업을 골라 드려요.') + findHtml + '<div id="doorBox"><div class="empty"><div class="v-spin"></div></div></div>';
    await loadDoor();
    if (p === store.profile && $('doorBox')) drawDoor();
    return;
  }
  if (!ready || !store.shapes || !store.strategy || !store.companyIndex || !store.forecast) root.innerHTML = head(escH(p.name)) + '<div class="empty"><div class="v-spin"></div></div>';
  const [shapes, strategy, index] = await Promise.all([fetchJson('shapes', 'data/company-shape.json'), fetchJson('strategy', 'data/strategy.json'), fetchJson('companyIndex', 'data/company-index.json'), fetchJson('forecast', 'data/forecast.json'), fetchJson('specDocs', 'data/spec-docs.json')]);
  if (p !== store.profile) return; // 받는 사이 회사를 바꿨으면 새로 그리는 쪽에 맡긴다
  if (!shapes?.model || !strategy || !index) { root.innerHTML = head(escH(p.name)) + '<div class="empty"><b>추천 자료를 불러오지 못했어요.</b>잠시 뒤 다시 열어 주세요.</div>'; return; }
  const shape = shapes.items[p.bizno];
  if (!shape) {
    root.innerHTML = head(`${escH(p.name)} 기준`) + '<p class="door-lead">최근 1년 입찰 기록이 적어서 해 온 일로 고르기는 어려워요. 대신 처음 들어가 볼 만한 사업을 보여 드려요.</p><div id="doorBox"></div>';
    drawDoor();
    return;
  }
  const { rows, out } = targetRows(shape, shapes.model);
  const news = freshTargets(rows, true);
  for (const x of rows) x.isNew = news.has(newKey(x));
  tgState.all = rows;
  tgState.rows = new Map(rows.map((x) => [x.id || x.fc, x]));
  const newRows = rows.filter((x) => x.isNew);
  const keep = rows.filter((x) => x.mine && !x.isNew);
  const fresh = rows.filter((x) => !x.mine && !x.isNew && (tgState.mode === 'all' || (tgState.mode === 'open') === !!x.deadline)).slice(0, TG_TOP);
  const c = shapes.model.check;
  const chip = (k, t) => `<button type="button" class="chip" data-tg="${k}" aria-pressed="${tgState.mode === k}">${t}</button>`;
  root.innerHTML = head(`${escH(p.name)} 기준 · 진행 중 공고와 여섯 달 안에 나올 사업에서 골랐어요. 사업을 누르면 참가 전략이 나와요.`) + `
    <div class="tg-cols">
    ${newRows.length ? `<section class="tg-card tg-new"><div class="tg-h"><h2>새로 뜬 추천 <em>${newRows.length}</em></h2><span>지난번에 본 뒤 올라온 ${[['공고', newRows.filter((x) => x.id).length], ['사전규격', newRows.filter((x) => !x.id).length]].filter(([, n]) => n).map(([k, n]) => `${k} ${n}건`).join(' · ')}</span></div><ol class="tg-list">${newRows.map(targetRowHtml).join('')}</ol></section>` : ''}
    <aside class="tg-side">${outlookHtml(rows)}<section class="tg-card" id="rivalBox" hidden></section></aside>
    <section class="tg-card tg-fresh"><div class="tg-h"><h2>새로 노릴 사업</h2><div class="chips" role="group" aria-label="공고 상태">${chip('all', '전체')}${chip('open', '지금 공고 중')}${chip('soon', '앞으로 나올 것')}</div></div>
      ${fresh.length ? `<ol class="tg-list ${fresh.length > 5 && !tgState.more ? 'is-cut' : ''}">${fresh.map(targetRowHtml).join('')}</ol>${fresh.length > 5 && !tgState.more ? `<button type="button" class="tg-more" data-tg-more>${fresh.length - 5}건 더 보기</button>` : ''}` : '<div class="empty"><b>지금은 권할 만한 사업이 없어요.</b>다른 공고 상태를 골라 보세요.</div>'}
    </section>
    ${keep.length ? `<section class="tg-card tg-keep"><div class="tg-h"><h2>지켜야 할 사업</h2><span>지난번에 우리 회사가 맡은 사업</span></div><ol class="tg-list">${keep.slice(0, TG_TOP).map(targetRowHtml).join('')}</ol></section>` : ''}
    ${out.length ? `<details class="tg-card tg-out"><summary>참가할 수 없어 뺀 사업 ${out.length}건</summary>
      <ul>${out.map((x) => `<li><a href="${escH(x.href)}"${x.specOnly ? ' target="_blank" rel="noopener"' : ''}>${escH(x.title)}</a><small>${escH(x.org)} · ${escH(x.why)}</small></li>`).join('')}</ul>
      <p class="note">공고와 규격서에 적힌 지역·업종·기업 규모를 회사 정보와 견줬어요. 회사 정보가 다르면 '회사 바꾸기'에서 고쳐 주세요.</p></details>` : ''}
    ${p.size ? '' : '<p class="note">기업 규모를 입력하면 규모 때문에 참가할 수 없는 사업도 빼 드려요. <button type="button" class="linkish" data-tg-profile>규모 입력하기</button></p>'}
    <p class="note tg-note tg-basis">해 온 일·기관·금액이 얼마나 가까운지, 수주 가능성, 공고될 확률을 함께 봐서 줄 세웠어요. 지난 ${c.months}개월을 석 달씩 모른다고 치고 시험해 보니, 회사들이 새로 딴 사업 ${window.countText(c.won)}건 중 ${c.hit}%가 추천 ${c.top}건 안에 들어 있었어요(석 달 후보 평균 ${window.countText(c.pool)}건). 수주 가능성은 참여했을 때 기준이고 제안서 품질과 투찰 가격은 반영하지 않아요. 사전규격도 안 뜬 사업의 참가 자격은 공고가 떠야 알 수 있어요.</p></div>`;
  fillRivals(rows);
}

// ---------- 참가 판단 한 장 (sheet.js) ----------
function sheetData(bid, ins, brief) {
  const p = store.profile, d = bid.detail || {}, doc = bid.doc || {}, st = store.strategy?.byBid?.[bid.id] || {}, pr = st.pricing || {};
  const fit = evaluateFit(bid), w = winChance(bid), sole = !!w?.sole, me = p.bizno;
  const issues = fit.reasons.filter((r) => r.tone === 'bad'), checks = fit.reasons.filter((r) => r.tone === 'warn');
  const verdict = !fit.active ? { tone: 'warn', text: '내 회사를 고르면 참가 자격까지 견줘 드려요.' }
    : issues.length ? { tone: 'bad', text: `참가하기 어려워요 · ${issues.map((r) => `${r.label}: ${r.text}`).join(' / ')}` }
      : checks.length ? { tone: 'warn', text: `참가 전에 ${checks.length}가지를 확인하세요 · ${checks.map((r) => r.label).join(', ')}` }
        : { tone: 'ok', text: '입력한 회사 조건으로는 참가할 수 있어요.' };
  const f = w && !sole ? w.factors.filter((x) => x.pts).sort((a, b) => Math.abs(b.pts) - Math.abs(a.pts)) : [];
  const pts = (x) => `${x.text} (${x.pts > 0 ? '+' : '−'}${Math.abs(x.pts)}%p)`;
  const good = f.filter((x) => x.pts > 0).map(pts), bad = f.filter((x) => x.pts < 0).map(pts);
  const rec = (b) => (me && b && b !== me ? recordOf(ins?.items, me, b, brief?.vs) : null);
  const inc = st.incumbent && st.incumbent.type !== 'regular' ? st.incumbent : null, theirs = inc && inc.bizno !== me;
  const swap = st.annual?.takeover;
  if (theirs) {
    const r = rec(inc.bizno), keep = ins?.items?.[inc.bizno]?.keep;
    if (r) (isBehind(r) ? bad : r[0] > r[1] ? good : []).push(`직전 수행사(${shortCo(inc.name)})와 맞대결 ${recText(r)}`);
    if (keep && ins.keepBase) {
      const rate = (keep[0] / keep[1]) * 100;
      if (keep[1] >= 4 && Math.abs(rate - ins.keepBase) >= 15) (rate > ins.keepBase ? bad : good).push(`직전 수행사(${shortCo(inc.name)})는 맡던 사업의 다음 입찰 ${keep[1]}번 중 ${keep[0]}번을 지킴 (평균 ${ins.keepBase}%)`);
    }
    if (swap?.tier === 'high') good.push(`수행사 교체 가능성 높은 편 (비슷한 사업 100건 중 ${swap.real}건에서 바뀜)`);
    if (swap?.tier === 'low') bad.push(`수행사 교체 가능성 낮은 편 (비슷한 사업 100건 중 ${swap.real}건에서 바뀜)`);
  }
  const left = ((bid._dl ?? window.parseDeadline?.(bid.deadline)) - Date.now()) / 864e5;
  if (left > 0 && left < 5) bad.push(`준비할 시간이 짧음 · ${dueOf(bid).due} ${when(dueOf(bid).deadline)}`);
  if (doc.eval?.briefingMandatory) bad.push('설명회 참석 의무가 적혀 있음');
  const ev = doc.eval || {}, ch = doc.checks || {}, prep = doc.prep || {};
  const rivals = (st.rivals || []).filter((r) => r.bizno !== me).slice(0, 4);
  // 나라장터에 등록된 공동수급 여부가 먼저다. 문서와 다르면 다르다고 적는다.
  const banned = /불허|불가/.test(d.joint || ''), limit = ch.jointLimit || '';
  const joint = banned ? `불가${limit && limit !== '불가' ? ` · 문서에는 ${limit}, 원문 확인` : ''}`
    : d.joint ? `${d.joint.replace(/^\([^)]*\)/, '')}${limit === '불가' ? ' · 문서에는 불가, 원문 확인' : limit ? ` · ${limit}` : ''}` : limit;
  const pastRow = (r) => [r.date.slice(0, 7).replace('-', '.'), `${r.title} · ${[r.lead ? `${shortCo(r.lead.name)}${r.lead.others ? ` 외 ${r.lead.others}곳` : ''}` : r.status, r.participants ? `${r.participants}곳 참여` : '', r.amount ? eokF(r.amount) : '', r.rate != null ? pct2(r.rate) : ''].filter(Boolean).join(' · ')}`];
  return {
    title: bid.title, org: bid.org, id: bid.id, url: bid.url, company: p.name || '', memo: getSaved(bid.id)?.memo || '',
    made: new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10).replace(/-/g, '.'), verdict, good, bad,
    tiles: [
      sole && st.keep ? ['직전 수행사 유지', `${st.keep.p}%`, '수의시담을 그대로 맡을 확률']
        : ['수주 가능성', sole ? '내지 않음' : w?.score != null ? `${w.score}%` : '', sole ? '한 곳과 협의하는 수의시담' : w?.mine ? '우리 회사가 참여하면' : '보통 업체가 참여하면'],
      ['추정가격', bid.amount != null ? eokF(bid.amount) : '', d.budget != null ? `배정예산 ${eokF(d.budget)}` : ''],
      ['유찰 가능성', !sole && st.fail ? `${st.fail.p}%` : '', st.fail?.re ? (store.strategy?.after?.rounds && ['nego', 'ref'].includes(st.ch?.type) ? '재공고 · 마지막 경쟁일 수 있음' : '한 번 유찰된 공고') : ''],
      ['예상 참여', !sole && pr.come ? `${pr.come.mid}곳` : '', pr.come && pr.come.hi > pr.come.lo ? `대개 ${pr.come.lo}~${pr.come.hi}곳` : ''],
      pr.floor ? ['낙찰하한율', pctF(pr.floor.rate), `낙찰은 대개 ${pct2(pr.floor.p25)}~${pct2(pr.floor.p75)}`]
        : ['과거 투찰률', pr.n > 0 && pr.median != null ? pct2(pr.median) : '', pr.n > 0 && pr.median != null ? `가운데 절반 ${pct2(pr.p25)}~${pct2(pr.p75)}` : ''],
    ],
    groups: [
      { h: '일정', half: true, rows: [['참가등록 마감', when(d.regDeadline)], ['입찰 시작', when(d.bidBegin).replace('지남', '시작됨')], ['입찰 마감', when(bid.deadline)], bid.doc?.visit && ['제안서 방문 제출', bid.doc.due ? when(bid.doc.due.to) : bid.deadline ? '입찰 마감과 같음' : '날짜는 원문 확인'], ['개찰', when(d.opening)]] },
      { h: '참가 자격', half: true, rows: fit.reasons.filter((r) => !['입찰 마감', '등록 마감', '참가등록'].includes(r.label)).map((r) => [r.label, r.text, r.tone]) },
      { h: '경쟁', rows: [
        inc && ['직전 수행사', [shortCo(inc.name) + (theirs ? '' : ' (우리 회사)'), inc.prevDate && `${inc.prevDate.slice(0, 7).replace('-', '.')} 개찰`, inc.prevParticipants && `${inc.prevParticipants}곳 참여`].filter(Boolean).join(' · ')],
        ...rivals.map((r) => [shortCo(r.name), [r.p != null ? `다시 참여할 확률 ${r.p}%` : r.orgBids ? `이 기관 ${r.orgBids}번 참여` : '', r.won ? `비슷한 사업 ${r.won}번 수주` : '', rec(r.bizno) ? `우리와 ${recText(rec(r.bizno))}` : ''].filter(Boolean).join(' · ')]),
      ] },
      { h: '평가와 준비', rows: [
        ['계약 방법', d.award || bid.method],
        ['기술 : 가격', d.techRate != null && d.priceRate != null ? `${d.techRate} : ${d.priceRate}${ev.quant != null ? ` (정량 ${ev.quant}점)` : ''}` : ''],
        ['기술평가 탈락', st.ch?.type === 'nego' ? ((r) => (r ? [r.p != null && `우리 회사 가능성 ${r.p}% (평균 ${r.base}%)`, r.org && `이 기관 지난 제안 ${r.org[0]}건 중 ${r.org[1]}건`].filter(Boolean).join(' · ') : ''))(riskOf(bid.org, st.ch.inc === me)) : ''],
        ['사업기간', doc.period],
        ['공동수급', joint],
        ['하도급', ch.subcontract],
        ['투입 인력', [prep.onsiteN != null ? `상주 ${prep.onsiteN}명` : ch.onsite ? '상주 요구 언급' : '', (prep.pmGrade || prep.pmYears) && `PM ${[prep.pmGrade, prep.pmYears && `경력 ${prep.pmYears}년+`].filter(Boolean).join(' ')}`].filter(Boolean).join(' · ')],
        ['제안서', [prep.pages != null && `${prep.pages}쪽 이내`, prep.presentMin != null && `발표 ${prep.presentMin}분`].filter(Boolean).join(' · ')],
      ] },
      { h: '지난 비슷한 공고', rows: (st.similar || []).slice(0, 3).map(pastRow) },
    ],
  };
}
let sheetDlg = null;
async function openSheet(id) {
  const bid = window.state?.items?.find((x) => x.id === id);
  if (!bid) return;
  if (!sheetDlg) {
    sheetDlg = document.createElement('dialog');
    sheetDlg.className = 'sheet-dlg';
    sheetDlg.setAttribute('aria-label', '참가 판단 한 장');
    sheetDlg.addEventListener('keydown', (e) => e.stopPropagation()); // 뒤 화면의 목록 넘기기 단축키가 같이 눌리지 않게
    sheetDlg.addEventListener('click', async (e) => {
      if (e.target === sheetDlg || e.target.closest('[data-sheet-close]')) return sheetDlg.close();
      if (e.target.closest('[data-sheet-print]')) return window.print();
      const cp = e.target.closest('[data-sheet-copy]');
      if (!cp) return;
      try { await navigator.clipboard.writeText(sheetDlg.text); cp.textContent = '복사했어요'; setTimeout(() => { cp.textContent = '글로 복사'; }, 1600); }
      catch { window.prompt('이 글을 복사하세요.', sheetDlg.text); }
    });
    document.body.appendChild(sheetDlg);
    window.addEventListener('hashchange', () => sheetDlg.open && sheetDlg.close()); // 뒤로 가면 창도 닫는다
  }
  sheetDlg.dataset.id = id;
  sheetDlg.innerHTML = '<div class="v-spin"></div>';
  sheetDlg.showModal();
  const [, , ins, brief] = await Promise.all([fetchJson('strategy', 'data/strategy.json'), fetchJson('companyIndex', 'data/company-index.json'), fetchJson('companyInsight', 'data/company-insight.json'), fetchJson('brief', 'data/target-brief.json')]);
  if (!sheetDlg.open || sheetDlg.dataset.id !== id) return;
  const data = sheetData(bid, ins, brief);
  sheetDlg.text = sheetText(data);
  sheetDlg.innerHTML = `<div class="sheet-bar"><button type="button" class="chip" data-sheet-print>인쇄 · PDF 저장</button><button type="button" class="chip" data-sheet-copy>글로 복사</button><button type="button" class="feed-x" data-sheet-close aria-label="닫기">×</button></div>${sheetHtml(data, escH)}`;
}

// ---------- 새 공고 구독(RSS·캘린더) ----------
// 정적 사이트라 사람마다 걸러 줄 수 없어서, 배포 때 만든 전체·업종별·지역별 주소 중 내 조건에 맞는 것을 골라 보여 준다.
let feedDlg = null;
async function openFeedsDialog() {
  if (!feedDlg) {
    feedDlg = document.createElement('dialog');
    feedDlg.className = 'feed-dlg';
    feedDlg.addEventListener('click', async (e) => {
      if (e.target === feedDlg || e.target.closest('[data-feed-close]')) { feedDlg.close(); return; }
      const cp = e.target.closest('[data-copy]');
      if (cp) {
        try { await navigator.clipboard.writeText(cp.dataset.copy); cp.textContent = '복사했어요'; setTimeout(() => { cp.textContent = cp.dataset.label; }, 1600); }
        catch { window.prompt('이 주소를 복사하세요.', cp.dataset.copy); }
      }
    });
    document.body.appendChild(feedDlg);
  }
  feedDlg.innerHTML = '<div class="feed-body"><div class="v-spin"></div></div>';
  feedDlg.showModal();
  let idx = null;
  try { idx = await (await fetch('feeds/index.json', { cache: 'no-cache' })).json(); } catch {}
  if (!idx?.feeds?.length) {
    feedDlg.innerHTML = '<div class="feed-body"><h2>새 공고 받아보기</h2><p>구독 주소를 아직 만들지 못했어요. 잠시 뒤 다시 열어 주세요.</p><button type="button" class="pm-btn" data-feed-close>닫기</button></div>';
    return;
  }
  const base = new URL('feeds/', location.href).href;
  const p = store.profile;
  const codes = ownedIndustries(p).codes;
  const region = String(p.region || '').slice(0, 2);
  const mine = idx.feeds.filter((f) => (f.code && codes.includes(f.code)) || (f.region && f.region === region));
  const row = (f) => {
    const rss = base + f.key + '.xml', ics = base + f.key + '.ics', webcal = ics.replace(/^https?:/, 'webcal:');
    return `<div class="feed-row"><div><b>${escH(f.code && f.name ? `업종 ${window.shortIndustry ? window.shortIndustry(f.name) : f.name} (${f.code})` : f.title.replace(/^입찰노트 · /, ''))}</b><small>진행 중 ${window.countText(f.count)}건</small></div>
      <div class="feed-acts">
        <button type="button" data-copy="${escH(rss)}" data-label="RSS 주소 복사">RSS 주소 복사</button>
        <a href="${escH(webcal)}" title="아이폰·맥·아웃룩 캘린더에 구독으로 추가">캘린더 구독</a>
        <a href="https://calendar.google.com/calendar/r?cid=${encodeURIComponent(webcal)}" target="_blank" rel="noopener">구글 캘린더</a>
      </div></div>`;
  };
  const all = idx.feeds.find((f) => f.key === 'all');
  const others = idx.feeds.filter((f) => f.key !== 'all' && !mine.includes(f));
  feedDlg.innerHTML = `<div class="feed-body">
    <button type="button" class="feed-x" data-feed-close aria-label="닫기">×</button>
    <h2>새 공고 받아보기</h2>
    <p>사이트에 들어오지 않아도 새 공고와 마감 일정을 받아볼 수 있어요. <b>RSS</b>는 뉴스 앱·슬랙·메일 구독기에, <b>캘린더 구독</b>은 휴대폰·구글 캘린더에 넣으면 6시간마다 저절로 새로 고쳐져요.</p>
    ${mine.length ? `<h3>내 조건에 맞는 주소</h3>${mine.map(row).join('')}` : `<div class="feed-hint">'내 회사'에서 회사나 업종을 고르면 내 업종에 맞는 주소를 먼저 보여 드려요. <button type="button" class="chip" data-open-profile>내 회사 설정</button></div>`}
    <h3>전체</h3>${all ? row(all) : ''}
    ${others.length ? `<details class="feed-more"><summary>다른 업종·지역 ${others.length}개</summary>${others.map(row).join('')}</details>` : ''}
  </div>`;
}

// ---------- 전역 클릭/입력 위임 ----------
document.addEventListener('click', (e) => {
  if (e.target.closest('[data-retry-analysis]')) {
    ensureOpenData();
    e.target.textContent = '다시 불러오는 중…';
    return;
  }
  if (e.target.closest('#feedBtn')) { openFeedsDialog(); return; }
  if (e.target.closest('#profileBtn') || e.target.closest('[data-open-profile]')) {
    feedDlg?.open && feedDlg.close();
    openProfileModal();
    return;
  }
  const tog = e.target.closest('[data-toggle-save]');
  if (tog) {
    toggleSave(tog.dataset.toggleSave);
    return;
  }
  const sheet = e.target.closest('[data-sheet]');
  if (sheet) { openSheet(sheet.dataset.sheet); return; }
  const oneIcs = e.target.closest('[data-export-one-ics]');
  if (oneIcs) {
    const bid = window.state?.items?.find((x) => x.id === oneIcs.dataset.exportOneIcs);
    if (bid) exportIcs([bid], `${bid.id}-deadline.ics`);
    return;
  }
});

document.addEventListener('change', (e) => {
  const st = e.target.closest('[data-save-stage]');
  if (st) setSaveStage(st.dataset.saveStage, st.value);
});

document.addEventListener('input', (e) => {
  const memo = e.target.closest('[data-save-memo]');
  if (memo) setSaveMemo(memo.dataset.saveMemo, memo.value);
});

window.BidStrategy = {
  ensureOpenData,
  evaluateFit,
  getSaved,
  getSavedEntries: () => Object.entries(store.saved),
  savedChanges,
  ackSaved,
  toggleSave,
  setSaveStage,
  setSaveMemo,
  savedCount,
  hasProfile: profileConfiguredByUser,
  getProfile: () => store.profile,
  openProfileModal,
  updateHeaderProfileBtn,
  renderRowBadges,
  rowOdds,
  renderGlance,
  renderSaveBar,
  renderFitBanner,
  renderStrategySection,
  winChance,
  analysisReady: () => !!store.strategy,
  // 비슷한 지난 사업을 맡은 곳이 기록에 없는 공고(한 곳과 협의하는 수의시담은 뺀다)
  noKnownIncumbent: (bid) => { const ch = store.strategy?.byBid?.[bid.id]?.ch; return !!ch && ch.type !== 'sole' && !ch.inc; },
  renderRfpDeepSection,
  renderForecastView,
  // 발주 예측에서 찾는 말이 들어간 사업 수. 아직 자료를 받지 않았으면 받고 null 을 준다
  countAhead: (words) => {
    if (!store.forecast) { fetchJson('forecast', 'data/forecast.json'); return null; }
    return store.forecast.items.filter((x) => !x.posted && words.every((g) => { const hay = [x.title, x.org, x.incumbent?.name, x.category].join(' ').toLowerCase(); return g.some((w) => hay.includes(w)); })).length;
  },
  renderTargetsView,
  rivalHtml,
  exportCsv,
  exportIcs,
  STAGES,
};

updateHeaderProfileBtn();
const countSoon = () => setTimeout(updateTargetCount, 1500);
if (window.state?.loaded) countSoon();
else window.addEventListener('bids:ready', countSoon, { once: true });
window.addEventListener('bidstrategy:update', (e) => { if (e.detail?.reason === 'profile') updateTargetCount(); if (['profile', 'strategy'].includes(e.detail?.reason)) updateDoorEntry(); });
window.addEventListener('bids:ready', updateDoorEntry);
updateDoorEntry();
window.addEventListener('storage', (e) => { if (e.key === TARGETS_KEY) updateTargetCount(); });
// 첫 화면은 공고 목록(bids.json)이 먼저 다 받아지게 하고, 분석 자료는 그 뒤에 받는다(휴대폰에서 서로 대역을 나눠 쓰지 않게).
if (!$('view-open')?.hidden) {
  if (window.state?.loaded) ensureOpenData();
  else window.addEventListener('bids:ready', ensureOpenData, { once: true });
}
