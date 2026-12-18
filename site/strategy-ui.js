// 입찰 전략(승률 공식), 제안요청서 심층 분석, 우리 회사 프로필·컨소시엄 추천, 북마크·내보내기, 연례 공고 예측 UI 모듈.
// 기존 index.html / insights.js 와 공용 전역 함수(esc, won, eokS, kindOf, KINDS, countText, parseDeadline, dueLabel, shortDate 등)를 사용한다.

const PROFILE_KEY = 'bidBoardProfile:v1';
const SAVED_KEY = 'bidBoardSaved:v1';

const REGIONS = ['서울', '경기', '인천', '부산', '대구', '광주', '대전', '울산', '세종', '강원', '충북', '충남', '전북', '전남', '경북', '경남', '제주'];

const DIRECT_PRODUCTS = [
  ['8111159901', '정보시스템개발'],
  ['8111189901', '정보시스템유지관리'],
  ['8111200202', '빅데이터분석'],
  ['8115169901', '공간정보DB구축'],
  ['8111229901', 'SW유지및지원'],
  ['8111159801', '패키지SW개발·도입'],
  ['8111219901', '인터넷지원개발'],
];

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
const ICON_DL = '<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>';
const ICON_BLDG = '<path d="M3 21h18M6 21V5a1 1 0 0 1 1-1h7a1 1 0 0 1 1 1v16M15 9h3a1 1 0 0 1 1 1v11M9 8h2M9 12h2M9 16h2"/>';
const SEARCH_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>';

const $ = (id) => document.getElementById(id);
const escH = (s) => (window.esc ? window.esc(s) : String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])));
const shortCo = (name) => String(name || '').replace(/주식회사|\(주\)|㈜/g, '').trim();
const pct1 = (v) => (v == null ? '-' : `${Number(v).toFixed(1).replace(/\.0$/, '')}%`);
const pct2 = (v) => (v == null ? '-' : `${Number(v).toFixed(2).replace(/\.?0+$/, '')}%`);
const eokF = (n) => (window.eokS ? window.eokS(n) : (n == null ? '-' : n >= 1e8 ? (n / 1e8).toFixed(1) + '억' : Math.round(n / 1e4).toLocaleString('ko-KR') + '만'));

const store = {
  strategy: null,
  companyIndex: null,
  coByBiz: new Map(),
  forecast: null,
  pending: {},
  profile: loadJson(PROFILE_KEY, { bizno: '', name: '', region: '서울', directCodes: [], minAmount: 0, maxAmount: 0, kinds: [], isLarge: false }),
  saved: loadJson(SAVED_KEY, {}),
};

function loadJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? { ...fallback, ...JSON.parse(raw) } : fallback;
  } catch {
    return fallback;
  }
}

function saveStorage(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch {}
}

function notify(reason = 'change') {
  updateHeaderProfileBtn();
  window.dispatchEvent(new CustomEvent('bidstrategy:update', { detail: { reason } }));
}

// ---------- 데이터 지연 로드 ----------
async function fetchJson(key, path) {
  if (store[key]) return store[key];
  store.pending[key] ??= fetch(path, { cache: 'no-store' })
    .then((r) => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
    .then((data) => {
      store[key] = data;
      if (key === 'companyIndex') {
        store.coByBiz = new Map((data.items || []).map((c) => [c.b, c]));
      }
      notify(key);
      return data;
    })
    .catch(() => null)
    .finally(() => { delete store.pending[key]; });
  return store.pending[key];
}

function ensureOpenData() {
  fetchJson('strategy', 'data/strategy.json');
  fetchJson('companyIndex', 'data/company-index.json');
}

// ---------- 우리 회사 프로필 · 적합도 판정 ----------
function hasProfile() {
  const p = store.profile;
  return !!(p.bizno || p.name || p.region || p.directCodes?.length || p.minAmount || p.maxAmount || p.kinds?.length || p.isLarge);
}

function profileConfiguredByUser() {
  try { return !!localStorage.getItem(PROFILE_KEY); } catch { return false; }
}

function evaluateFit(bid) {
  const p = store.profile;
  const active = profileConfiguredByUser();
  if (!active) return { active: false, status: 'neutral', reasons: [], missingRegions: [], missingDirect: [] };

  const reasons = [];
  let blocker = false;
  let caution = false;

  // 1) 지역 제한
  const reqRegions = [...new Set([...(bid.regions || []), ...(bid.doc?.regionReq || [])])];
  const missingRegions = [];
  if (reqRegions.length && p.region && !reqRegions.includes(p.region)) {
    const jointAllowed = !/불허|불가/.test(bid.detail?.joint || '');
    missingRegions.push(...reqRegions);
    if (bid.doc?.regionDuty || jointAllowed) {
      caution = true;
      reasons.push({ tone: 'warn', text: `지역 제한(${reqRegions.join('·')}) — 지역 파트너 공동수급 필요` });
    } else {
      blocker = true;
      reasons.push({ tone: 'bad', text: `지역 제한(${reqRegions.join('·')}) · 우리 회사(${p.region}) 단독 불가` });
    }
  } else if (reqRegions.length && p.region && reqRegions.includes(p.region)) {
    reasons.push({ tone: 'ok', text: `지역 조건(${p.region}) 충족` });
  }

  // 2) 직접생산확인 품목
  const directReqs = (bid.doc?.direct || []).filter((d) => d.code);
  const missingDirect = [];
  if (directReqs.length && p.directCodes?.length) {
    for (const d of directReqs) {
      if (!p.directCodes.includes(d.code)) missingDirect.push(d);
    }
    if (missingDirect.length) {
      caution = true;
      reasons.push({ tone: 'warn', text: `직접생산 미보유: ${missingDirect.map((d) => d.name).join(', ')}` });
    } else {
      reasons.push({ tone: 'ok', text: `직접생산확인(${directReqs.length}건) 보유` });
    }
  }

  // 3) 대기업 제한 / 중소기업 제한
  if (p.isLarge && (bid.doc?.checks?.noLarge || bid.doc?.checks?.smeOnly)) {
    blocker = true;
    reasons.push({ tone: 'bad', text: bid.doc?.checks?.smeOnly ? `${bid.doc.checks.smeOnly} 제한 공고` : '대기업 참여 제한 공고' });
  }

  // 4) 금액 범위
  const amt = bid.amount;
  if (amt != null) {
    if (p.minAmount && amt < p.minAmount) {
      caution = true;
      reasons.push({ tone: 'warn', text: `목표 최소금액(${eokF(p.minAmount)}) 미만` });
    }
    if (p.maxAmount && amt > p.maxAmount) {
      caution = true;
      reasons.push({ tone: 'warn', text: `목표 최대금액(${eokF(p.maxAmount)}) 초과` });
    }
  }

  // 5) 관심 분야
  const kind = window.kindOf ? window.kindOf(bid) : 'etc';
  if (p.kinds?.length && !p.kinds.includes(kind)) {
    caution = true;
    reasons.push({ tone: 'info', text: `관심 분야 외(${window.KINDS?.[kind] || kind})` });
  }

  const status = blocker ? 'no' : caution ? 'check' : 'fit';
  return { active: true, status, reasons, missingRegions, missingDirect };
}

// ---------- 컨소시엄 파트너 자동 추천 ----------
function recommendPartners(bid) {
  const jointStr = bid.detail?.joint || '';
  if (/불허|불가/.test(jointStr)) return { allowed: false, items: [] };
  const idx = store.companyIndex?.items;
  if (!idx?.length) return { allowed: true, loading: true, items: [] };

  const p = store.profile;
  const myBiz = p.bizno || '';
  const myCo = myBiz ? store.coByBiz.get(myBiz) : null;
  const myPartners = new Set(myCo?.p || []);
  const reqRegions = [...new Set([...(bid.regions || []), ...(bid.doc?.regionReq || [])])];
  const needRegions = reqRegions.length
    ? reqRegions.filter((r) => !p.region || r !== p.region)
    : bid.doc?.regionDuty
      ? [shortRegionFromOrg(bid.org)].filter((r) => r && r !== p.region)
      : [];
  const bidKind = window.kindOf ? window.kindOf(bid) : 'it';
  const strat = store.strategy?.byBid?.[bid.id];
  const incumbentBiz = strat?.incumbent?.bizno || '';

  const scored = [];
  for (const c of idx) {
    if (c.b === myBiz) continue;
    if (!c.w && !c.j && !myPartners.has(c.b)) continue;

    let score = 0;
    const tags = [];

    const matchesNeedRegion = needRegions.length > 0 && needRegions.includes(c.r);
    if (matchesNeedRegion) { score += 35; tags.push(`${c.r} 소재 충족`); }
    else if (reqRegions.length && reqRegions.includes(c.r)) { score += 18; tags.push(`${c.r} 소재`); }

    const hasOrg = (c.o || []).includes(bid.org);
    if (hasOrg) { score += 26; tags.push('이 기관 실적'); }

    const isDirectPartner = myPartners.has(c.b) || (myBiz && (c.p || []).includes(myBiz));
    if (isDirectPartner) { score += 24; tags.push('기존 협업 파트너'); }

    if (c.j > 0) { score += Math.min(18, 6 + c.j * 2); tags.push(`공동수급 ${c.j}건`); }
    if ((c.k || []).includes(bidKind)) { score += 10; tags.push(`${window.KINDS?.[bidKind] || bidKind} 강점`); }
    if (c.b === incumbentBiz) { score += 8; tags.push('직전 수행사'); }

    if (score < 22) continue;
    score += Math.min(10, Math.log10((c.w || 0) + 1) * 6);
    scored.push({
      bizno: c.b,
      name: c.n,
      region: c.r,
      wins: c.w,
      bids: c.t,
      emp: c.e ?? null,
      tags: tags.slice(0, 3),
      score,
    });
  }

  scored.sort((a, b) => b.score - a.score || b.wins - a.wins);
  return { allowed: true, needRegions, items: scored.slice(0, 5) };
}

function shortRegionFromOrg(org) {
  const s = String(org || '');
  const map = [
    ['서울', /서울/], ['부산', /부산/], ['대구', /대구/], ['인천', /인천/], ['광주', /광주/],
    ['대전', /대전/], ['울산', /울산/], ['세종', /세종/], ['경기', /경기/], ['강원', /강원/],
    ['충북', /충청북|충북/], ['충남', /충청남|충남/], ['전북', /전라북|전북/], ['전남', /전라남|전남/],
    ['경북', /경상북|경북/], ['경남', /경상남|경남/], ['제주', /제주/],
  ];
  for (const [n, re] of map) if (re.test(s)) return n;
  return '';
}

// ---------- 관심 공고(북마크 · 파이프라인) ----------
function getSaved(id) {
  return store.saved[id] || null;
}

function savedCount() {
  return Object.keys(store.saved).length;
}

function toggleSave(id, stage = 'review') {
  if (store.saved[id]) delete store.saved[id];
  else store.saved[id] = { stage, memo: '', savedAt: new Date().toISOString() };
  saveStorage(SAVED_KEY, store.saved);
  notify('saved');
}

function setSaveStage(id, stage) {
  if (!stage) { delete store.saved[id]; }
  else {
    store.saved[id] = { ...(store.saved[id] || { memo: '', savedAt: new Date().toISOString() }), stage };
  }
  saveStorage(SAVED_KEY, store.saved);
  notify('saved');
}

function setSaveMemo(id, memo) {
  if (!store.saved[id]) store.saved[id] = { stage: 'review', memo: '', savedAt: new Date().toISOString() };
  store.saved[id].memo = String(memo || '').slice(0, 200);
  saveStorage(SAVED_KEY, store.saved);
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
  const headers = ['공고번호', '사업명', '발주기관', '분야', '추정가격(원)', '참가등록마감', '입찰마감', '계약방법', '낙찰방법', '지역제한', '관심상태', '메모', '안방경보', '추천투찰률(중앙값)', '나라장터URL'];
  const escCsv = (v) => {
    const s = String(v ?? '').replace(/\r?\n/g, ' ');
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
      x.detail?.award || '', regions || '제한없음',
      sv ? (STAGES[sv.stage]?.label || sv.stage) : '', sv?.memo || '',
      st?.incumbent ? `${st.incumbent.name} (${st.incumbent.reason})` : '',
      st?.pricing?.median != null ? `${st.pricing.median}%` : '',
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
    const bidMs = x._bidDeadline ?? window.parseDeadline?.(x.deadline);
    const regMs = x._regDeadline ?? window.parseDeadline?.(x.detail?.regDeadline);
    const desc = `${x.org} · 추정가격 ${window.won ? window.won(x.amount) : ''} · ${x.url || ''}`;
    if (bidMs) pushEv(`${x.id}-bid`, `[입찰마감] ${x.title}`, bidMs, desc, x.url);
    if (regMs && (!bidMs || Math.abs(bidMs - regMs) > 3600000)) {
      pushEv(`${x.id}-reg`, `[참가등록마감] ${x.title}`, regMs, desc, x.url);
    }
  }
  if (!events.length) return;
  const ics = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//public-bid-board//KO', 'CALSCALE:GREGORIAN', ...events, 'END:VCALENDAR'].join('\r\n');
  downloadBlob(filename, ics, 'text/calendar;charset=utf-8');
}

function exportForecastIcs(item) {
  const ms = Date.parse(item.expectedDate + 'T09:00:00+09:00');
  if (Number.isNaN(ms)) return;
  const nowStamp = fmtIcsUtc(Date.now());
  const desc = `${item.org} · 예상 규모 ${eokF(item.avgAmount)}${item.incumbent ? ` · 직전 수행사: ${item.incumbent.name}` : ''}`;
  const ics = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//public-bid-board//KO', 'BEGIN:VEVENT',
    `UID:fc-${item.id}@public-bid-board`,
    `DTSTAMP:${nowStamp}`,
    `DTSTART:${fmtIcsUtc(ms)}`,
    `DTEND:${fmtIcsUtc(ms + 3600000)}`,
    `SUMMARY:${escIcs(`[예상 공고] ${item.title}`)}`,
    `DESCRIPTION:${escIcs(desc)}`,
    'BEGIN:VALARM', 'ACTION:DISPLAY', 'TRIGGER:-P14D', 'DESCRIPTION:예상 발주 2주 전 사전 준비 알림', 'END:VALARM',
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
  if (fit.active) {
    if (fit.status === 'fit') out.push('<span class="flag fit-ok">내 회사 적합</span>');
    else if (fit.status === 'check') out.push('<span class="flag fit-check">조건 확인</span>');
    else out.push('<span class="flag bad">자격 미달</span>');
  }
  const inc = store.strategy?.byBid?.[bid.id]?.incumbent;
  if (inc?.type === 'prev') out.push(`<span class="flag inc" title="전작 수행사: ${escH(inc.name)}">안방 ${escH(shortCo(inc.name))}</span>`);
  if (bid.doc?.eval?.briefingMandatory) out.push('<span class="flag bad">설명회 필수</span>');
  return out.join('');
}

// ---------- UI 렌더링: 공고 상세 — 관심 저장 / 파이프라인 바 ----------
function renderSaveBar(bid) {
  const sv = getSaved(bid.id);
  const stageOpts = Object.entries(STAGES).map(([k, v]) => `<option value="${k}" ${sv?.stage === k ? 'selected' : ''}>${v.label}</option>`).join('');
  return `<div class="save-bar" data-save-bid="${escH(bid.id)}">
    <button type="button" class="save-btn ${sv ? 'on' : ''}" data-toggle-save="${escH(bid.id)}" aria-pressed="${!!sv}">
      <svg viewBox="0 0 24 24" fill="${sv ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="2" aria-hidden="true">${ICON_STAR}</svg>
      <span>${sv ? '관심 저장됨' : '관심 공고 저장'}</span>
    </button>
    ${sv ? `<select class="save-stage" data-save-stage="${escH(bid.id)}" aria-label="진행 단계">${stageOpts}</select>` : ''}
    <button type="button" class="save-ics" data-export-one-ics="${escH(bid.id)}" title="입찰·등록 마감일 캘린더 파일(.ics) 저장">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">${ICON_CAL}</svg>
      <span>일정(.ics)</span>
    </button>
  </div>
  ${sv ? `<div class="save-memo-wrap"><input type="text" class="save-memo" data-save-memo="${escH(bid.id)}" value="${escH(sv.memo || '')}" placeholder="내부 검토 메모 (예: A사와 공동수급 타진, PM 확인 필요)" aria-label="공고 메모"></div>` : ''}`;
}

// ---------- UI 렌더링: 공고 상세 — 내 회사 적합도 요약 ----------
function renderFitBanner(bid) {
  const fit = evaluateFit(bid);
  if (!fit.active) {
    return `<div class="fit-prompt"><span>우리 회사 조건을 저장하면 공고별 참가 가능 여부와 컨소시엄 파트너를 자동으로 짚어드려요.</span><button type="button" data-open-profile>내 회사 설정</button></div>`;
  }
  const titleMap = { fit: '우리 회사 조건에 잘 맞는 공고예요', check: '일부 조건을 확인해 보세요', no: '현재 회사 조건으로는 단독 참가가 어려워요' };
  const rows = fit.reasons.map((r) => `<li class="fit-r ${r.tone}">${escH(r.text)}</li>`).join('');
  return `<div class="fit-box ${fit.status}">
    <div class="fit-head"><b>${titleMap[fit.status]}</b><button type="button" data-open-profile>${escH(shortCo(store.profile.name) || store.profile.region || '프로필')} 수정</button></div>
    ${rows ? `<ul class="fit-reasons">${rows}</ul>` : ''}
  </div>`;
}

// ---------- UI 렌더링: Upgrade A — 승률 공식 · 입찰 전략 패널 ----------
function renderStrategySection(bid) {
  if (!store.strategy) {
    return '<h3 class="psec">승률 공식 · 입찰 전략</h3><div class="note">입찰 전략 데이터를 불러오는 중이에요…</div>';
  }
  const st = store.strategy.byBid?.[bid.id];
  if (!st) return '';

  const blocks = [];

  // 1) 안방 업체(기득권) 경보
  if (st.incumbent) {
    const inc = st.incumbent;
    const isPrev = inc.type === 'prev';
    const meta = [
      inc.prevDate && `${inc.prevDate} 개찰`,
      inc.prevParticipants && `${inc.prevParticipants}곳 참여`,
      inc.prevRate != null && `투찰률 ${pct2(inc.prevRate)}`,
      inc.orgTotal ? `이 기관 ${inc.orgTotal}건 중 ${inc.orgWins}건 수주` : '',
    ].filter(Boolean).join(' · ');
    blocks.push(`<div class="strat-alert ${isPrev ? 'warn' : 'info'}">
      <div class="strat-alert-k">${isPrev ? '안방 업체 경보 · 직전 유사 사업 수행사' : '발주기관 단골 수주사'}</div>
      <div class="strat-alert-v">
        <a class="co" href="#company/${escH(inc.bizno)}">${escH(inc.name)}</a>
        ${inc.prevId ? `<a class="strat-link" href="#results" data-goto="${escH(inc.prevId)}">전작 결과 보기 →</a>` : ''}
      </div>
      ${inc.prevTitle ? `<div class="strat-alert-sub">${escH(inc.prevTitle)}</div>` : ''}
      ${meta ? `<div class="strat-alert-meta">${escH(meta)}</div>` : ''}
    </div>`);
  }

  // 2) 투찰률 공식 & 경쟁 강도
  if (st.pricing) {
    const pr = st.pricing;
    const hasRates = pr.n > 0 && pr.median != null;
    // 시각 막대는 75% ~ 100% 구간을 기준으로 그린다.
    const pos = (v) => Math.max(0, Math.min(100, ((v - 75) / 25) * 100));
    const bandBar = hasRates ? `<div class="rate-band">
      <div class="rate-band-head">
        <span>권장 투찰률 밴드 <small>(${escH(pr.scope)} · ${pr.n}건)</small></span>
        <b>중앙값 ${pct2(pr.median)}</b>
      </div>
      <div class="rate-track" role="img" aria-label="투찰률 사분위 ${pct2(pr.p25)}에서 ${pct2(pr.p75)}, 중앙값 ${pct2(pr.median)}">
        ${pr.swFloor80 ? `<i class="rate-floor" style="left:${pos(80)}%" title="SW사업 가격점수 80% 하한선"></i>` : ''}
        <span class="rate-iqr" style="left:${pos(pr.p25)}%;width:${Math.max(3, pos(pr.p75) - pos(pr.p25))}%"></span>
        <i class="rate-med" style="left:${pos(pr.median)}%"></i>
      </div>
      <div class="rate-scale">
        <span>75%</span>
        ${pr.swFloor80 ? '<span class="floor-lbl">80% 하한</span>' : ''}
        <span>하위 25%: <b>${pct2(pr.p25)}</b></span>
        <span>상위 25%: <b>${pct2(pr.p75)}</b></span>
        <span>100%</span>
      </div>
    </div>` : '';

    const kpis = `<div class="checks strat-kpis">
      <div class="check"><small>예상 경쟁률</small><b>${pr.avgParticipants != null ? `평균 ${pr.avgParticipants}곳` : '-'}</b></div>
      <div class="check ${pr.failRate >= 30 ? 'warn' : ''}"><small>유찰률 (${escH(pr.compScope)})</small><b>${pr.failRate != null ? pct1(pr.failRate) : '-'}</b></div>
      <div class="check ${pr.swFloor80 ? 'good' : ''}"><small>가격 하한선</small><b>${pr.swFloor80 ? '80% (SW사업)' : '일반 기준'}</b></div>
    </div>`;
    blocks.push(bandBar + kpis);
  }

  // 3) 유사 · 전작 사업 목록
  if (st.similar?.length) {
    const simRows = st.similar.map((r) => {
      const cls = r.status === '낙찰' ? 'ok' : r.status === '유찰' ? 'bad' : '';
      const who = r.lead ? `${shortCo(r.lead.name)}${r.lead.others ? ` 외 ${r.lead.others}곳` : ''}` : r.status;
      return `<a href="#results" data-goto="${escH(r.id)}">
        <span class="hs ${cls}">${escH(r.status)}</span>
        <span class="ht"><b>${escH(r.title)}</b><small>${r.date} · ${escH(who)}${r.participants ? ` · ${r.participants}곳` : ''}${r.rate != null ? ` · ${pct2(r.rate)}` : ''}</small></span>
        <span class="ha">${eokF(r.amount)}</span>
      </a>`;
    }).join('');
    blocks.push(`<div class="strat-sub">유사 · 전작 공고 <small>(같은 발주기관)</small></div><div class="orghist">${simRows}</div>`);
  }

  // 4) 예상 경쟁사 TOP 5
  if (st.rivals?.length) {
    const rivalRows = st.rivals.map((r) => {
      const detail = [
        r.orgBids ? `이 기관 ${r.orgWins}승/${r.orgBids}참여` : r.catWins ? `동종 분야 ${r.catWins}승` : '',
        r.winRate != null ? `전체 수주율 ${r.winRate}%` : '',
        r.region || '',
      ].filter(Boolean).join(' · ');
      return `<a class="strat-co" href="#company/${escH(r.bizno)}">
        <span class="strat-co-n"><b>${escH(r.name)}</b><small>${escH(detail)}</small></span>
        <span class="strat-co-go">상세 →</span>
      </a>`;
    }).join('');
    blocks.push(`<div class="strat-sub">예상 경쟁사 TOP ${st.rivals.length}</div><div class="strat-cos">${rivalRows}</div>`);
  }

  // 5) 추천 컨소시엄 파트너
  const partners = recommendPartners(bid);
  if (partners.allowed && partners.items?.length) {
    const pNote = partners.needRegions?.length
      ? `${partners.needRegions.join('·')} 지역 조건 및 기관 실적 기준`
      : '이 기관 실적 · 공동수급 경험 · 기존 협업 기준';
    const pRows = partners.items.map((c) => `<a class="strat-co" href="#company/${escH(c.bizno)}">
      <span class="strat-co-n">
        <b>${escH(c.name)}</b>
        <span class="strat-ptags">${c.tags.map((t) => `<em>${escH(t)}</em>`).join('')}</span>
      </span>
      <span class="strat-co-meta">${c.wins}승${c.emp ? ` · ${c.emp}명` : ''}</span>
    </a>`).join('');
    blocks.push(`<div class="strat-sub">추천 컨소시엄 파트너 <small>(${escH(pNote)})</small></div><div class="strat-cos">${pRows}</div>`);
  }

  if (!blocks.length) return '';
  return `<h3 class="psec">승률 공식 · 입찰 전략</h3><div class="strat-wrap">${blocks.join('')}</div>`;
}

// ---------- UI 렌더링: Upgrade D — 제안요청서 심층 분석 ----------
function renderRfpDeepSection(bid) {
  const doc = bid.doc;
  if (!doc) return '';
  const ev = doc.eval || {};
  const ch = doc.checks || {};
  const reqs = doc.reqs;
  const tech = doc.tech || [];

  const pills = [];
  if (ev.briefingMandatory) pills.push({ cls: 'bad', text: '제안·현장설명회 필수 (불참 0점/제외)' });
  if (ev.quant != null && ev.qual != null) pills.push({ cls: 'blue', text: `기술 세부: 정량 ${ev.quant}점 · 정성 ${ev.qual}점` });
  else if (ev.quant != null) pills.push({ cls: 'blue', text: `정량평가 ${ev.quant}점` });
  if (ev.cutoff != null) pills.push({ cls: 'info', text: `협상적격 기술 ${ev.cutoff}% 이상` });
  if (ev.priceFloor80) pills.push({ cls: 'blue', text: 'SW 가격점수 80% 하한 적용' });
  if (ch.smeOnly) pills.push({ cls: 'warn', text: `${ch.smeOnly} 제한` });
  if (ch.noLarge) pills.push({ cls: 'warn', text: '대기업 참여 제한' });
  if (ch.subcontract) pills.push({ cls: ch.subcontract === '불가' ? 'bad' : 'info', text: `하도급 ${ch.subcontract}` });
  if (ch.onsite) pills.push({ cls: 'warn', text: '상주 인력 요구 언급' });
  if (ch.warranty) pills.push({ cls: 'info', text: `하자보수 ${ch.warranty}` });
  if (ch.jointLimit) pills.push({ cls: 'info', text: `공동수급 ${ch.jointLimit}` });

  if (!pills.length && !reqs && !tech.length) return '';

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

  return `<h3 class="psec">제안요청서 핵심 체크</h3><div class="rfp-deep">${pillsHtml}<div class="rfp-grid">${reqHtml}${techHtml}</div></div>`;
}

// ---------- UI: 헤더 내 회사 버튼 & 프로필 모달 ----------
let profileModal = null;

function updateHeaderProfileBtn() {
  const btn = $('profileBtn');
  if (!btn) return;
  const svN = savedCount();
  const active = profileConfiguredByUser();
  const label = active ? (shortCo(store.profile.name) || `${store.profile.region || '내 회사'}`) : '내 회사';
  btn.classList.toggle('is-set', active || svN > 0);
  btn.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON_BLDG}</svg><span>${escH(label)}</span>${svN ? `<em>★${svN}</em>` : ''}`;
}

function openProfileModal() {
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
        try { localStorage.removeItem(PROFILE_KEY); } catch {}
        store.profile = { bizno: '', name: '', region: '서울', directCodes: [], minAmount: 0, maxAmount: 0, kinds: [], isLarge: false };
        closeProfileModal();
        notify('profile');
      }
      if (e.target.closest('#pmSave')) saveProfileFromModal();
    });
    profileModal.addEventListener('input', (e) => {
      if (e.target.id === 'pmCoSearch') renderCompanySuggest(e.target.value);
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && profileModal.classList.contains('show')) closeProfileModal();
    });
  }

  const p = store.profile;
  const directHtml = DIRECT_PRODUCTS.map(([code, name]) =>
    `<label class="pm-chk"><input type="checkbox" name="pmDirect" value="${code}" ${(p.directCodes || []).includes(code) ? 'checked' : ''}><span>${escH(name)} <small>${code}</small></span></label>`).join('');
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
        <p class="pm-desc">설정은 내 브라우저에만 저장돼요. 설정하면 공고별 참가 적합도와 컨소시엄 파트너 추천이 자동으로 맞춰집니다.</p>
        <div class="pm-field">
          <label for="pmCoSearch">조달 등록 업체 연동 <small>(선택 · 5,737곳 검색)</small></label>
          <div class="pm-picked" id="pmPicked" ${p.bizno ? '' : 'hidden'}>
            <span><b id="pmPickedName">${escH(p.name)}</b> <small id="pmPickedBiz">${escH(p.bizno)}</small></span>
            <button type="button" id="pmClearCo">해제</button>
          </div>
          <div class="search pm-search">${SEARCH_SVG}<input type="search" id="pmCoSearch" placeholder="우리 회사 이름 또는 사업자번호 검색" autocomplete="off"></div>
          <div class="pm-suggest" id="pmSuggest" hidden></div>
        </div>
        <div class="pm-row2">
          <div class="pm-field">
            <label for="pmRegion">본점 소재지</label>
            <select id="pmRegion"><option value="">선택 안 함</option>${REGIONS.map((r) => `<option value="${r}" ${p.region === r ? 'selected' : ''}>${r}</option>`).join('')}</select>
          </div>
          <div class="pm-field">
            <label>기업 규모</label>
            <label class="pm-chk single"><input type="checkbox" id="pmLarge" ${p.isLarge ? 'checked' : ''}><span>대기업 (중소·대기업 제한 공고 제외)</span></label>
          </div>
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
          <label>보유 직접생산확인 품목 <small>(선택 시 미보유 공고 경고)</small></label>
          <div class="pm-grid">${directHtml}</div>
        </div>
        <div class="pm-field">
          <label>주력 관심 분야 <small>(비워두면 전체)</small></label>
          <div class="pm-grid compact">${kindHtml}</div>
        </div>
      </div>
      <div class="pm-foot">
        <button type="button" class="pm-btn ghost" id="pmReset">초기화</button>
        <button type="button" class="pm-btn primary" id="pmSave">저장하고 적용</button>
      </div>
    </div>`;
  profileModal.dataset.bizno = p.bizno || '';
  profileModal.dataset.name = p.name || '';
  profileModal.classList.add('show');
  document.documentElement.style.overflow = 'hidden';
}

function closeProfileModal() {
  if (!profileModal) return;
  profileModal.classList.remove('show');
  document.documentElement.style.overflow = '';
}

function renderCompanySuggest(q) {
  const box = $('pmSuggest');
  if (!box) return;
  const term = String(q || '').trim().toLowerCase().replace(/-/g, '');
  if (term.length < 2) { box.hidden = true; box.innerHTML = ''; return; }
  const items = store.companyIndex?.items || [];
  if (!items.length) { box.hidden = false; box.innerHTML = '<div class="pm-sug-empty">업체 목록을 불러오는 중이에요…</div>'; return; }
  const hits = items.filter((c) => c.n.toLowerCase().includes(term) || c.b.includes(term)).slice(0, 8);
  box.hidden = false;
  box.innerHTML = hits.length
    ? hits.map((c) => `<button type="button" class="pm-sug-row" data-pick-co="${escH(c.b)}"><b>${escH(c.n)}</b><small>${[c.r, `수주 ${c.w}건`, c.b].filter(Boolean).join(' · ')}</small></button>`).join('')
    : '<div class="pm-sug-empty">일치하는 조달 업체가 없어요. 아래에서 조건만 직접 골라도 됩니다.</div>';
}

function pickCompanyInModal(bizno) {
  const co = store.coByBiz.get(bizno);
  if (!co || !profileModal) return;
  profileModal.dataset.bizno = co.b;
  profileModal.dataset.name = co.n;
  $('pmPicked').hidden = false;
  $('pmPickedName').textContent = co.n;
  $('pmPickedBiz').textContent = co.b;
  if (co.r) $('pmRegion').value = co.r;
  $('pmCoSearch').value = '';
  $('pmSuggest').hidden = true;
}

function clearPickedCompany() {
  if (!profileModal) return;
  profileModal.dataset.bizno = '';
  profileModal.dataset.name = '';
  $('pmPicked').hidden = true;
}

function saveProfileFromModal() {
  const directCodes = [...profileModal.querySelectorAll('input[name="pmDirect"]:checked')].map((el) => el.value);
  const kinds = [...profileModal.querySelectorAll('input[name="pmKind"]:checked')].map((el) => el.value);
  store.profile = {
    bizno: profileModal.dataset.bizno || '',
    name: profileModal.dataset.name || '',
    region: $('pmRegion').value || '',
    directCodes,
    minAmount: Number($('pmMin').value) || 0,
    maxAmount: Number($('pmMax').value) || 0,
    kinds,
    isLarge: $('pmLarge').checked,
  };
  saveStorage(PROFILE_KEY, store.profile);
  closeProfileModal();
  notify('profile');
}

// ---------- UI: Upgrade C — 곧 뜰 공고 예측 레이더 (#forecast) ----------
const fsState = { sel: null, open: new Set(), rows: [] };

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
              <h1>곧 뜰 공고 예측</h1>
              <p>2023~2026년 반복 발주 패턴을 분석해 앞으로 6개월 안에 나올 가능성이 높은 사업을 미리 보여드려요.</p>
            </div>
            <details class="overview board-overview" id="fcOverview" open>
              <summary>예측 요약</summary>
              <div class="board-overview-content">
                <section class="stats" id="fcStats" aria-label="예측 공고 통계"></section>
              </div>
            </details>
            <div class="toolbar board-toolbar">
              <div class="board-filters">
                <div class="search">${SEARCH_SVG}<input type="search" id="fcQ" placeholder="사업명·발주기관·직전 수행사 검색" aria-label="예측 공고 검색"><kbd aria-hidden="true">/</kbd></div>
                <div class="filter-fields board-primary-filters">
                  <label>예상 시기 <select id="fcWindow">
                    <option value="">전체 (6개월 이내)</option>
                    <option value="30">발주 임박 · 30일 이내</option>
                    <option value="60" selected>60일 이내</option>
                    <option value="90">90일 이내</option>
                  </select></label>
                  <label>분야 <select id="fcKind"><option value="">전체 분야</option></select></label>
                </div>
              </div>
              <div class="filter-foot board-options">
                <details class="filter-more" id="fcMore"><summary>상세 조건</summary><div class="filter-fields">
                  <label>신뢰도 <select id="fcConf"><option value="">전체</option><option value="high">높음 (2~3년 반복 확인)</option><option value="med">보통 이상 (2회+)</option></select></label>
                  <label>예상 규모 <select id="fcMin"><option value="">전체 금액</option><option value="100000000">1억 이상</option><option value="300000000">3억 이상</option><option value="500000000">5억 이상</option></select></label>
                  <label>정렬 <select id="fcSort"><option value="soon">예상 시기 빠른 순</option><option value="amount">예상 규모 큰 순</option><option value="cycles">반복 횟수 많은 순</option></select></label>
                </div></details>
                <label class="toggle">높은 신뢰도만 <input type="checkbox" id="fcHighOnly"></label>
              </div>
            </div>
            <div class="list-card">
              <div class="board-list-head"><h2 id="fcListTitle">예상 공고 목록</h2><span id="fcListCount" aria-live="polite"></span></div>
              <div class="list-overview" id="fcSummary"></div>
              <div class="count" id="fcCount" hidden></div>
              <div id="fcList" class="rows" tabindex="0" role="region" aria-label="예상 공고 목록"></div>
            </div>
            <footer id="fcFoot">과거 발주 주기 기반 통계 예측이에요. 실제 발주 일정·예산은 발주기관 사정에 따라 달라질 수 있어요.</footer>
          </section>
          <aside class="pane board-detail" id="fcPane" aria-label="고른 예상 공고"></aside>
        </div>
      </div>`;

    const kindSel = $('fcKind');
    for (const [k, label] of Object.entries(window.KINDS || {})) kindSel.add(new Option(label, k));
    ['fcQ', 'fcHighOnly'].forEach((id) => $(id).addEventListener('input', drawForecast));
    ['fcWindow', 'fcKind', 'fcConf', 'fcMin', 'fcSort'].forEach((id) => $(id).addEventListener('change', drawForecast));
    $('fcCount').addEventListener('click', (e) => {
      if (e.target.id !== 'fcReset') return;
      $('fcQ').value = '';
      $('fcWindow').value = '';
      $('fcKind').selectedIndex = 0;
      $('fcConf').selectedIndex = 0;
      $('fcMin').selectedIndex = 0;
      $('fcSort').selectedIndex = 0;
      $('fcHighOnly').checked = false;
      drawForecast();
    });
    $('fcSplit').addEventListener('click', (e) => {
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
        drawForecast();
      }
    });
    window.addEventListener('layoutchange', () => { if (!root.hidden) drawForecast(); });
  }

  const data = await fetchJson('forecast', 'data/forecast.json');
  if (!data) {
    $('fcList').innerHTML = '<div class="empty"><b>예측 데이터를 불러오지 못했어요</b>잠시 후 다시 시도해 주세요.</div>';
    return;
  }
  drawForecast();
}

function drawForecast() {
  const all = store.forecast?.items || [];
  const q = String($('fcQ')?.value || '').trim().toLowerCase();
  const win = Number($('fcWindow')?.value || 0);
  const kind = $('fcKind')?.value || '';
  const conf = $('fcConf')?.value || '';
  const minAmt = Number($('fcMin')?.value || 0);
  const sort = $('fcSort')?.value || 'soon';
  const highOnly = $('fcHighOnly')?.checked;

  // 상단 전체 통계
  const within30 = all.filter((x) => x.daysUntil <= 30).length;
  const highN = all.filter((x) => x.confidence === 'high').length;
  const sumAmt = all.reduce((s, x) => s + (x.avgAmount || 0), 0);
  $('fcStats').innerHTML = [
    ['예측 공고', `${window.countText(all.length)}<small>건</small>`],
    ['30일 내 임박', `${window.countText(within30)}<small>건</small>`, 'red'],
    ['반복 확인(높음)', `${window.countText(highN)}<small>건</small>`],
    ['예상 규모 합계', `${Math.round(sumAmt / 1e8).toLocaleString('ko-KR')}<small>억</small>`],
  ].map(([k, v, cls = '']) => `<div class="stat ${cls}" role="presentation"><div class="label">${k}</div><div class="value">${v}</div></div>`).join('');

  const rows = all.filter((x) => {
    if (win && x.daysUntil > win) return false;
    if (kind && x.kind !== kind) return false;
    if (highOnly && x.confidence !== 'high') return false;
    if (conf === 'high' && x.confidence !== 'high') return false;
    if (conf === 'med' && x.confidence === 'low') return false;
    if (minAmt && (x.avgAmount || 0) < minAmt) return false;
    if (q) {
      const hay = [x.title, x.org, x.incumbent?.name, x.category].join(' ').toLowerCase();
      if (!q.split(/\s+/).every((t) => hay.includes(t))) return false;
    }
    return true;
  });

  if (sort === 'amount') rows.sort((a, b) => (b.avgAmount || 0) - (a.avgAmount || 0));
  else if (sort === 'cycles') rows.sort((a, b) => (b.cycles - a.cycles) || (a.daysUntil - b.daysUntil));
  else rows.sort((a, b) => (a.daysUntil - b.daysUntil) || ((b.avgAmount || 0) - (a.avgAmount || 0)));

  fsState.rows = rows;
  const moreN = [conf, minAmt, sort !== 'soon'].filter(Boolean).length;
  $('fcMore').querySelector('summary').textContent = moreN ? `상세 조건 (${moreN})` : '상세 조건';
  $('fcListCount').textContent = `${window.countText(rows.length)}건`;
  $('fcSummary').innerHTML = window.listOverview('', [
    ['신뢰도 높음', `${window.countText(rows.filter((x) => x.confidence === 'high').length)}건`],
    ['2회+ 반복', `${window.countText(rows.filter((x) => x.cycles >= 2).length)}건`],
    ['연속 수주사 존재', `${window.countText(rows.filter((x) => (x.incumbent?.streak || 0) >= 2).length)}건`],
  ]);

  const active = !!(q || win || kind || moreN || highOnly);
  $('fcCount').hidden = !active;
  $('fcCount').innerHTML = `<span>${win ? `${win}일 이내 예상` : ''}</span>${active ? '<button class="chip" id="fcReset" style="height:28px;font-size:13px">조건 초기화</button>' : ''}`;

  const W = !!window.wide?.();
  if (!rows.length) {
    $('fcList').innerHTML = '<div class="empty"><b>조건에 맞는 예상 공고가 없어요</b>시기나 신뢰도 필터를 넓혀 보세요.</div>';
    $('fcPane').innerHTML = '';
    $('fcPane').dataset.id = '';
    return;
  }
  if (W && !rows.some((x) => x.id === fsState.sel)) fsState.sel = rows[0].id;
  $('fcList').innerHTML = rows.slice(0, 150).map((x) => forecastRowHtml(x, W)).join('');
  showForecastPane(W ? rows.find((x) => x.id === fsState.sel) : null);
}

const CONF_LABEL = { high: ['높음', 'good'], medium: ['보통', 'warn'], low: ['참고', ''] };

function forecastRowHtml(x, W) {
  const on = W ? fsState.sel === x.id : fsState.open.has(x.id);
  const month = `${Number(x.expectedDate.slice(5, 7))}월`;
  const when = x.daysUntil <= 0
    ? `<b>임박</b><small>${month} 예상</small>`
    : x.daysUntil <= 30
      ? `<b>~D-${x.daysUntil}</b><small>${month} 예상</small>`
      : `<b>${month}</b><small>${x.expectedDate.slice(2, 4)}년</small>`;
  const whenCls = x.daysUntil <= 14 ? 'soon' : '';
  const [cLbl, cCls] = CONF_LABEL[x.confidence] || ['참고', ''];
  const flags = [
    `<span class="flag ${cCls === 'good' ? 'fit-ok' : cCls === 'warn' ? 'warn' : ''}">${x.cycles >= 2 ? `${x.cycles}년 반복` : '작년 연례'} · ${cLbl}</span>`,
    x.incumbent ? `<span class="flag inc">${escH(shortCo(x.incumbent.name))}${x.incumbent.streak >= 2 ? ` ${x.incumbent.streak}연속` : ''}</span>` : '',
  ].filter(Boolean).join('');
  return `<article class="item ${on ? (W ? 'sel' : 'open') : ''}">
    <button class="row" data-id="${escH(x.id)}" ${W ? `aria-current="${on}"` : `aria-expanded="${on}"`}>
      <span class="when ${whenCls}">${when}</span>
      <span class="rbody">
        <span class="rtitle">${escH(x.title)}</span>
        <span class="rmeta"><span>${escH(x.org)}</span><span class="rkind"><i class="kd k-${x.kind}"></i>${window.KINDS?.[x.kind] || '기타'}</span></span>
        <span class="rflags">${flags}</span>
      </span>
      <span class="rside"><b>${eokF(x.avgAmount)}</b><small>평균 규모</small></span>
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
        <span class="badge ${cur.confidence === 'high' ? 'st-ok' : 're'}">${cur.cycles >= 2 ? `${cur.cycles}회 반복 확인` : '작년 연례 사업'}</span>
      </div>
      <h2>${escH(cur.title)}</h2>
      <div class="pane-org">${escH(cur.org)}${cur.category ? ` · ${escH(cur.category)}` : ''}</div>
    </div>${forecastDetailHtml(cur)}` : '';
  pane.scrollTop = 0;
}

function forecastDetailHtml(x) {
  const dueText = x.daysUntil <= 0 ? '발주 임박 (예년 시기 도래)' : `약 ${x.daysUntil}일 뒤 (${x.expectedDate.slice(0, 7)} 예상)`;
  const incBox = x.incumbent ? `<div class="strat-alert warn">
      <div class="strat-alert-k">${x.incumbent.streak >= 2 ? `연속 수주사 경보 (${x.incumbent.streak}회 연속)` : '직전 수행사'}</div>
      <div class="strat-alert-v"><a class="co" href="#company/${escH(x.incumbent.bizno)}">${escH(x.incumbent.name)}</a></div>
      <div class="strat-alert-meta">공고 4~6주 전에 유사 실적·컨소시엄 파트너를 미리 준비해 두면 경쟁력이 높아져요.</div>
    </div>` : '';
  const histRows = (x.history || []).map((h) => `<a href="#results" data-goto="${escH(h.id)}">
      <span class="hs ok">${escH(h.year)}</span>
      <span class="ht"><b>${escH(h.date)} 개찰</b><small>${escH(h.winner || '낙찰자 미확인')}${h.participants ? ` · ${h.participants}곳 참여` : ''}${h.rate != null ? ` · 투찰률 ${pct2(h.rate)}` : ''}</small></span>
      <span class="ha">${eokF(h.amount)}</span>
    </a>`).join('');
  return `<div class="detail">
    <div class="keyrow">
      <div class="kf kf-amt"><small>예상 발주 시기</small><b>${escH(x.expectedDate.slice(5, 7))}월경</b><span>${escH(dueText)}</span></div>
      <div class="kf"><small>평균 사업 규모</small><b>${eokF(x.avgAmount)}</b><span>${escH(x.method || '일반')}</span></div>
      <div class="kf"><small>과거 평균 경쟁</small><b>${x.avgParticipants != null ? `${x.avgParticipants}곳` : '-'}</b><span>${x.avgRate != null ? `투찰률 ${pct2(x.avgRate)}` : ''}</span></div>
    </div>
    <div class="pane-actions">
      <button type="button" class="cta" data-fc-ics="${escH(x.id)}">사전 영업 캘린더(.ics) 추가</button>
      <a class="cta ghost" href="#results?org=${encodeURIComponent(x.org)}">이 기관 결과 보기</a>
    </div>
    ${incBox ? `<h3 class="psec">사전 영업 포인트</h3>${incBox}` : ''}
    <h3 class="psec">과거 반복 발주 이력</h3>
    <div class="orghist">${histRows}</div>
  </div>`;
}

// ---------- 전역 클릭/입력 위임 ----------
document.addEventListener('click', (e) => {
  if (e.target.closest('#profileBtn') || e.target.closest('[data-open-profile]')) {
    openProfileModal();
    return;
  }
  const tog = e.target.closest('[data-toggle-save]');
  if (tog) {
    toggleSave(tog.dataset.toggleSave);
    return;
  }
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
  savedCount,
  hasProfile: profileConfiguredByUser,
  openProfileModal,
  updateHeaderProfileBtn,
  renderRowBadges,
  renderSaveBar,
  renderFitBanner,
  renderStrategySection,
  renderRfpDeepSection,
  renderForecastView,
  exportCsv,
  exportIcs,
  STAGES,
};

updateHeaderProfileBtn();
if (!$('view-open')?.hidden) ensureOpenData();
