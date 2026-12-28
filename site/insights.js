// "마감·결과"와 "업체" 화면. 진행 중 공고 화면(index.html 안 스크립트)의 공용 함수
// (esc, won, svg, ICONS, kindOf, parseDeadline, dueLabel …)를 같이 쓴다.

import { bindSearchLibrary, renderSaved, shareButton } from './review.js?v=20261227-submit';
import { awardTotal, companyHistoryStats, companyWinSource } from './company-stats.js?v=20261224-amount';
import { ledgerRows, scoreRows, LEDGER_MIN } from './ledger-view.js?v=20261224-come';
import { fateOf, fateGroup, fateText, turnout, chainIndex, chainOf } from './fate.js?v=20261224-failed';
import { calendarMarkup, deadlineCalendar } from './deadline-calendar.js?v=20261218-calendar';

const $ = (id) => document.getElementById(id);
const DAY = 86400000;
const data = { results: null, companies: null, byBizno: new Map() };
const pending = {};
const rs = { org: '', open: new Set(), sel: null };
const resultSearch = new WeakMap();
const cs = { q: '', sort: 'wins', year: '', limit: 300, companies: [] };

// 검색 조건이 바뀔 때 기존 포커스를 잃지 않도록 실제 날짜와 건수가 바뀔 때만 교체한다.
window.addEventListener('bidcalendar:update', ({ detail: { timestamps, now, byReg } }) => {
  const cal = $('cal');
  const calendar = deadlineCalendar(timestamps, now);
  const unknown = timestamps.filter(t => !Number.isFinite(t)).length;
  const ended = timestamps.length - calendar.total - calendar.later - unknown;
  const html = calendarMarkup(calendar, state.day, byReg, unknown, ended);
  if (html === previousCalendar) return;
  previousCalendar = html;
  const focused = cal.contains(document.activeElement) ? document.activeElement.dataset : null;
  cal.innerHTML = html;
  if (focused) {
    const button = focused.day ? cal.querySelector(`[data-day="${focused.day}"]:enabled`) : null;
    (button || cal.querySelector('.cal-switch [aria-pressed="true"]')).focus({ preventScroll: true });
  }
});
let previousCalendar;

bindSearchLibrary($('openLibrary'), {
  scope: 'open', query: $('q'), selects: openFilters,
  extra: () => ({
    values: { only: state.only, day: state.day, calendarBasis: state.calendarBasis, savedOnly: state.savedOnly, fitOnly: state.fitOnly, openOnly: $('open').checked },
    labels: [state.only === 'soon' && '입찰 3일 이내',
      state.day && (state.day + (state.calendarBasis === 'registration' ? ' 참가등록 마감' : ' 입찰 마감')), state.savedOnly && '관심만', state.fitOnly && '입력 조건 일치', !$('open').checked && '마감 포함'],
  }),
  apply: ({ only, day, calendarBasis = 'bid', savedOnly, fitOnly, openOnly }) => {
    if (only === 're') { $('openRound').value = 're'; only = null; } // 예전에 저장한 '재공고' 조건
    Object.assign(state, { only, day, calendarBasis, savedOnly, fitOnly });
    $('open').checked = openOnly;
    $('openMore').open = false;
    history.replaceState(null, '', location.pathname + location.search);
    render();
  },
});

// ---------- 공용 ----------
async function load(name) {
  if (data[name]) return data[name];
  pending[name] ??= fetch(`data/${name}.json`, { cache: 'no-cache' })
    .then((r) => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
    .then((payload) => {
      if (name === 'companies') {
        for (const c of payload.items) {
          // 이전 수집본의 합산 수주액도 상세와 동일한 기준으로 다시 계산한다.
          Object.assign(c.stats, companyHistoryStats(c.history));
          data.byBizno.set(c.bizno, c);
        }
      }
      return (data[name] = payload);
    })
    .finally(() => { delete pending[name]; });
  return pending[name];
}
// 화면에 쓰는 날짜는 모두 2026.12.29 꼴로 맞춘다.
const dots = (s) => String(s || '').replace(/(\d{4})-(\d{2})(?:-(\d{2}))?/g, (_, y, m, d) => [y, m, d].filter(Boolean).join('.'));
const shortDay = (s) => { const t = parseDeadline(s); if (t === null) return ''; const d = new Date(t + 9 * 3600000); return `${d.getUTCFullYear() % 100}.${d.getUTCMonth() + 1}.${d.getUTCDate()}`; };
const eok = (n) => (n == null ? '-' : n >= 1e8 ? (n / 1e8).toFixed(n >= 1e10 ? 0 : 1).replace('.0', '') + '억' : Math.round(n / 1e4).toLocaleString('ko-KR') + '만');
// 큰 합계는 조·억으로 끊어 읽기 쉽게 (13426억 → 1조 3,426억)
const eokLong = (n) => { const e = Math.round(n / 1e8), jo = Math.floor(e / 1e4); return (jo ? `${jo}<small>조</small> ` : '') + `${(e % 1e4).toLocaleString('ko-KR')}<small>억</small>`; };
const pct = (n) => (n == null ? '' : `${Number(n).toFixed(2).replace(/\.?0+$/, '')}%`);
const bizFmt = (b) => (b && b.length === 10 ? `${b.slice(0, 3)}-${b.slice(3, 5)}-${b.slice(5)}` : b || '');
// 국세청 사업자 상태(01 계속, 02 휴업, 03 폐업)를 글로 바꾼다.
function bizStatusText(st) {
  if (!st?.cd) return '';
  if (st.cd === '03') return `폐업${st.endDt ? ` (${st.endDt.slice(0, 4)}.${st.endDt.slice(4, 6)}.${st.endDt.slice(6, 8)})` : ''}`;
  if (st.cd === '02') return '휴업 중';
  return '계속 사업 중';
}
const coLink = (bizno, name) => (bizno ? `<a class="co" href="#company/${esc(bizno)}">${esc(name)}</a>` : esc(name));
const short = (name) => String(name || '').replace(/주식회사|\(주\)|㈜/g, '').trim();
const SEARCH = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>';
const ICON_CO = '<path d="M3 21h18M6 21V5a1 1 0 0 1 1-1h7a1 1 0 0 1 1 1v16M15 9h3a1 1 0 0 1 1 1v11M9 8h2M9 12h2M9 16h2"/>';

function emptyState(title, msg) {
  return `<div class="empty"><b>${esc(title)}</b>${esc(msg)}</div>`;
}

// 결과 상태 → 표시 이름과 색
function statusOf(r) {
  if (r.contract) return ['계약', 'ok'];
  if (r.status === '개찰완료' && r.winner) return ['낙찰', 'ok'];
  if (r.status === '개찰완료') return ['개찰 완료', ''];
  if (r.status === '유찰') return ['유찰', 'bad'];
  if (!r.status || r.status === '개찰 전') return ['결과 대기', 'wait'];
  return [r.status, ''];
}

// ---------- 마감·결과 ----------
async function renderResults() {
  const root = $('view-results');
  if (!root.dataset.ready) {
    root.dataset.ready = '1';
    root.innerHTML = `
      <div class="board-workspace">
        <div class="split board-split">
          <section class="col-list" aria-labelledby="resultListTitle">
        <div class="board-page-head"><h1>마감·결과</h1><span id="resultListCount" aria-live="polite"></span></div>
          <details class="overview board-overview" id="resultOverview">
            <summary>결과 통계</summary>
            <div class="board-overview-content"><section class="stats" id="rStats" aria-label="검색 조건의 공고 통계"></section>
              <section class="dash" id="rDash"></section></div>
            <footer id="rFoot"></footer>
          </details>
        <div class="toolbar board-toolbar">
          <div class="board-filters">
          <div class="search">${SEARCH}<input type="search" id="rq" placeholder="사업명·발주기관·업체명·공고번호 검색" aria-label="결과 검색"><kbd aria-hidden="true">/</kbd></div>
          <div class="filter-fields board-primary-filters">
            <label>개찰 연도 <select id="rYear"><option value="">전체 연도</option></select></label>
            <label>결과 <select id="rStatus"><option value="">전체 결과</option><option value="won">낙찰·계약</option><option value="joint">공동계약</option><option value="failed">유찰</option><option value="failed-sole">유찰 뒤 수의계약</option><option value="failed-re">유찰 뒤 다시 입찰해 낙찰</option><option value="failed-none">유찰 뒤 아직 미정</option><option value="wait">결과 대기</option><option value="rebid">재입찰</option></select></label>
          </div>
          </div>
          <div class="filter-foot board-options">
          <details class="filter-more" id="rMore"><summary>상세 조건</summary><div class="filter-fields">
            <label>개찰 월 <select id="rMonth"><option value="">전체 월</option>${Array.from({ length: 12 }, (_, i) => `<option value="${String(i + 1).padStart(2, '0')}">${i + 1}월</option>`).join('')}</select></label>
            <label>공공조달 분류 <select id="rCategory"><option value="">전체 분류</option></select></label>
            <label>계약 방법 <select id="rMethod"><option value="">전체 계약 방법</option></select></label>
          </div></details>
          </div>
        </div>
<div class="list-card">
            <div class="board-list-head"><h2 id="resultListTitle" class="sr-only">결과 목록</h2><div class="list-overview" id="rSummary"></div><button type="button" class="mini-act" id="resultLibrary">검색 저장</button></div>
            <div id="rFate"></div>
            <div class="count" id="rCount" hidden></div>
            <div id="rList" class="rows" tabindex="0" role="region" aria-label="마감 공고 목록"></div>
          </div></section>
          <aside class="pane board-detail" id="rPane" aria-label="고른 공고 결과"></aside>
        </div>
      </div>`;
    $('rq').addEventListener('input', drawResults);
    bindSearchLibrary($('resultLibrary'), {
      scope: 'results', query: $('rq'), selects: resultSelects(),
      extra: () => ({ values: { org: rs.org }, labels: [rs.org] }),
      apply: ({ org }) => {
        rs.org = org;
        $('rMore').open = false;
        history.replaceState(null, '', '#results' + (org ? '?org=' + encodeURIComponent(org) : ''));
        drawResults();
      },
    });
    for (const id of ['rSummary', 'rFate']) $(id).addEventListener('click', e => {
      const key = e.target.closest('[data-status]')?.dataset.status;
      if (!key) return;
      const now = $('rStatus').value;
      $('rStatus').value = now === key ? (key.startsWith('failed-') ? 'failed' : '') : key === 'failed' && now.startsWith('failed') ? '' : key;
      drawResults();
    });
    resultSelects().forEach((el) => el.addEventListener('change', drawResults));
    $('rCount').addEventListener('click', (e) => {
      if (e.target.id !== 'rReset') return;
      resetResultFilters();
      history.replaceState(null, '', '#results');
      $('rq').focus();
      drawResults();
    });
    $('resultOverview').addEventListener('toggle', renderResultStats);
    root.addEventListener('input', filterBidderList);
    $('rList').addEventListener('click', (e) => {
      if (e.target.closest('.more-btn')) { appendResults(); return; }
      const h = e.target.closest('button.row');
      if (h) selectResult(h.dataset.id);
    });
    window.addEventListener('layoutchange', () => { if (!root.hidden) drawResults(); });
  }
  try {
    const [d] = await Promise.all([load('results'), load('ledger').catch(() => null), load('after').catch(() => null)]); // 예측 기록과 유찰 뒷이야기는 없어도 결과는 보여 준다
    if (root.hidden) return;
    if ($('rYear').options.length === 1) {
      setOptions($('rYear'), yearsOf(d.items, resultDate).map((year) => [year, `${year}년`]));
      setOptions($('rCategory'), groupedOptions(d.items.map(categoryOf)));
      setOptions($('rMethod'), groupedOptions(d.items.map((r) => r.method)));
    }
    const params = new URLSearchParams(location.hash.split('?')[1] || '');
    const org = params.get('org');
    if (params.get('bid')) {
      gotoResult = params.get('bid');
      rs.open.add(gotoResult);
      rs.sel = gotoResult;
    }
    if (!gotoResult && linkedResult && $('rq').value === linkedResult) resetResultFilters();
    linkedResult = gotoResult;
    if (gotoResult) {
      resetResultFilters();
      $('rq').value = gotoResult;
    } else if (org) {
      resetResultFilters();
      rs.org = org;
      const year = params.get('year');
      if (year && [...$('rYear').options].some((option) => option.value === year)) $('rYear').value = year;
    } else rs.org = '';
    if (params.get('q')) { resetResultFilters(); $('rq').value = params.get('q'); }
    const kst = (t) => new Date(t).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' });
    const stale = d.lastTriedAt && d.updatedAt && Date.parse(d.lastTriedAt) - Date.parse(d.updatedAt) > 3 * 3600e3;
    $('rFoot').textContent = `출처: ${d.source || '-'} · 갱신 ${d.updatedAt ? kst(d.updatedAt) : '-'}`
      + (stale ? ` · ${kst(d.lastTriedAt)}에 다시 시도했지만 조달청 서버가 응답하지 않았어요` : '');
    drawResults();
  } catch (e) {
    $('rList').innerHTML = emptyState('결과를 불러오지 못했어요.', '') + '<button class="chip" id="retryResults">다시 불러오기</button>';
    $('retryResults').onclick = renderResults;
  }
}

const resultSelects = () => ['rYear', 'rStatus', 'rMonth', 'rCategory', 'rMethod'].map($);

function resetResultFilters() {
  rs.org = '';
  if (!$('rq')) return;
  $('rq').value = '';
  for (const select of resultSelects()) select.selectedIndex = 0;
}

// 유찰된 공고의 뒷이야기. 이어진 결과를 번호로 찾는 표는 자료를 받은 뒤 한 번만 만든다.
const byResult = () => (data.resultById ??= new Map(data.results.items.map((r) => [r.id, r])));
const fate = (r) => fateOf(r, data.after, byResult());
const contractUrl = (k) => { const [no, ord, div] = String(k || '').split('/'); return div ? `https://www.g2b.go.kr/link/FIUA027_01/single/?ctrtNo=${encodeURIComponent(no)}&ctrtChgOrd=${encodeURIComponent(ord)}&prcmBsneSeCd=${encodeURIComponent('조' + div)}&srchName=ctrtCrst&openUrl=Y` : ''; };

function resultGroup(r) {
  if (r.winner || r.contract) return 'won';
  if (r.status === '유찰') return 'failed';
  if (r.status === '재입찰') return 'rebid';
  return 'wait';
}

// 빈 총계약금액은 수집할 때 금차계약금액이 낙찰금액과 같은 것만 채워 온다(scripts/contract-amount.mjs). 여기서는 대체하지 않는다.
function memberAmount(contract, member) {
  if (!(contract.amount > 0 && member.share > 0 && member.share <= 100)) return null;
  return Math.round(contract.amount * member.share / 100);
}

function resultTotals(items) {
  const totals = { won: 0, failed: 0, rebid: 0, wait: 0, joint: 0, priced: 0, contractAmount: 0, participants: 0, counted: 0 };
  for (const r of items) {
    totals[resultGroup(r)]++;
    if (r.contract?.joint) totals.joint++;
    if (r.contract?.amount > 0) {
      totals.contractAmount += r.contract.amount;
      totals.priced++;
    }
    const n = turnout(r).n;
    if (n != null) { totals.participants += n; totals.counted++; }
  }
  return totals;
}

function renderResultStats() {
  if (!$('resultOverview').open || !data.results) return;
  const items = rView.rows;
  const totals = resultTotals(items);
  const average = totals.counted
    ? (totals.participants / totals.counted).toFixed(1) + '<small>곳</small>'
    : '-';
  const totalAmount = totals.contractAmount < 1e10 ? eok(totals.contractAmount) : eokLong(totals.contractAmount);
  $('rStats').innerHTML = [
    ['공동계약', countText(totals.joint) + '<small>건</small>'],
    ['참여 수 확인', countText(totals.counted) + '<small>건</small>'],
    ['평균 참여', average],
    [`총계약금액 · ${countText(totals.priced)}건`, totals.priced ? totalAmount : '-'],
  ].map(([k, v]) => `<div class="stat" role="presentation"><div class="label">${k}</div><div class="value">${v}</div></div>`).join('');
  $('rDash').innerHTML = scoreHtml() + dashboard(items, $('rYear').value);
}

// 연도·월별 결과, 계약 지분액 상위 업체와 발주 건수 상위 기관
function dashboard(items, year) {
  const periods = new Map();
  for (const r of items) {
    const date = resultDate(r);
    const key = yearOf(date) ? date.slice(0, year ? 7 : 4) : '';
    const p = periods.get(key) || { total: 0, won: 0, failed: 0, rebid: 0, wait: 0 };
    p.total++;
    p[resultGroup(r)]++;
    periods.set(key, p);
  }
  const periodRows = [...periods].sort((a, b) => b[0].localeCompare(a[0])).map(([key, p]) =>
    `<tr><th scope="row">${key ? year ? `${Number(key.slice(5))}월` : `${esc(key)}년` : '미등록'}</th><td>${countText(p.total)}</td><td>${countText(p.won)}</td><td>${countText(p.failed)}</td><td>${countText(p.rebid)}</td><td>${countText(p.wait)}</td>
      <td class="pt-bar"><span class="pbar" aria-hidden="true"><i class="o" style="flex:${p.won}"></i><i class="f" style="flex:${p.failed}"></i><i class="rb" style="flex:${p.rebid}"></i><i class="w" style="flex:${p.wait}"></i></span></td></tr>`).join('');
  const co = new Map();
  for (const r of items) {
    for (const m of r.contract?.members || []) {
      const amount = memberAmount(r.contract, m);
      if (!m.bizno || amount == null) continue;
      const e = co.get(m.bizno) || { bizno: m.bizno, name: m.name, n: 0, amt: 0 };
      e.n++; e.amt += amount;
      co.set(m.bizno, e);
    }
  }
  const topCo = [...co.values()].sort((a, b) => b.amt - a.amt).slice(0, 6);
  const maxCo = Math.max(1, ...topCo.map((x) => x.amt));
  const org = new Map();
  for (const r of items) { const e = org.get(r.org) || { name: r.org, n: 0, amt: 0 }; e.n++; e.amt += r.amount || 0; org.set(r.org, e); }
  const topOrg = [...org.values()].sort((a, b) => b.n - a.n || b.amt - a.amt).slice(0, 6);
  const maxOrg = Math.max(1, ...topOrg.map((x) => x.n));
  const hbar = (list, val, max, label, hrefOf) => list.map((x, i) => {
    const href = hrefOf ? hrefOf(x) : '';
    const title = `${x.name} · ${label(x)}`;
    return `<${href ? `a href="${href}"` : 'div'} class="hb" title="${esc(title)}">
      <span class="hb-i">${i + 1}</span><span class="hb-n">${esc(short(x.name))}</span>
      <span class="hb-bar"><i style="width:${(val(x) / max) * 100}%"></i></span><span class="hb-v">${label(x)}</span></${href ? 'a' : 'div'}>`;
  }).join('');
  return `
    <div class="dash-card wide"><div class="dash-h"><b>${year ? `${esc(year)}년 월별 결과` : '연도별 결과'}</b></div>
      <table class="period-table"><thead><tr><th>기간</th><th>공고</th><th><i class="lgd o"></i>낙찰·계약</th><th><i class="lgd f"></i>유찰</th><th><i class="lgd rb"></i>재입찰</th><th><i class="lgd w"></i>대기</th><th class="pt-bar" aria-label="결과 비율"></th></tr></thead><tbody>${periodRows}</tbody></table>
      <div class="note">개찰일이 없으면 마감일을 써요. 대기에는 개찰 후 낙찰·계약을 확인하지 못한 공고도 포함돼요.</div></div>
    <div class="dash-card"><div class="dash-h"><b>계약 지분액 상위 업체</b><span>금액과 지분 확인 건</span></div>${hbar(topCo, (x) => x.amt, maxCo, (x) => `${eok(x.amt)} · ${x.n}건`, (x) => `#company/${esc(x.bizno)}`) || '<div class="note">산정 가능한 계약이 없어요.</div>'}</div>
    <div class="dash-card"><div class="dash-h"><b>발주 건수 상위 기관</b><span>기관별 결과 보기</span></div>${hbar(topOrg, (x) => x.n, maxOrg, (x) => `${x.n}건`, (x) => `#results?org=${encodeURIComponent(x.name)}`)}</div>`;
}

function drawResults() {
  const items = data.results?.items || [];
  const [year, status, month, category, method] = resultSelects().map((el) => el.value);
  const terms = searchTerms($('rq').value);
  const matches = items.filter((r) => {
    const date = resultDate(r);
    if (year && yearOf(date) !== year || month && date.slice(5, 7) !== month) return false;
    if (rs.org && r.org !== rs.org || category && categoryOf(r) !== category || method && r.method !== method) return false;
    if (status === 'joint' && !r.contract?.joint) return false;
    if (terms.length) {
      if (!resultSearch.has(r)) resultSearch.set(r, searchKey([
        r.title, r.org, r.id, `${r.id}-${r.ord}`, categoryOf(r), r.winner?.name,
        ...(r.bidders || []).map((b) => b.name), ...(r.contract?.members || []).map((m) => m.name), fate(r)?.name,
      ].join(' ')));
      if (!terms.every((term) => sameWords(term).some((w) => resultSearch.get(r).includes(w)))) return false;
    }
    return true;
  });
  const failed = status.startsWith('failed'), sub = failed && data.after;
  const rows = !status || status === 'joint' ? matches : status.startsWith('failed-') ? matches.filter((r) => fateGroup(fate(r)) === status) : matches.filter(r => resultGroup(r) === status);
  const W = wide();
  const moreCount = [month, category, method].filter(Boolean).length;
  const criteria = JSON.stringify([terms, year, month, category, method, status, rs.org]);
  if (rs.criteria !== criteria) {
    rs.criteria = criteria;
    if (!gotoResult) rs.sel = null;
    $('rList').scrollTop = 0;
  }
  $('rMore').querySelector('summary').textContent = moreCount ? `상세 조건 (${moreCount})` : '상세 조건';
  const totals = resultTotals(matches);
  $('resultListCount').textContent = `${countText(rows.length)}건`;
  $('rSummary').innerHTML = '<div class="list-metrics">' +
    [['won', '낙찰·계약'], ['failed', '유찰'], ['rebid', '재입찰'], ['wait', '결과 대기']].map(([key, name]) =>
      `<button type="button" data-status="${key}" class="${totals[key] ? '' : 'no-matches'}" aria-pressed="${status === key || (key === 'failed' && !!sub)}"><span>${name}</span><strong>${countText(totals[key])}</strong></button>`
    ).join('') + '</div>';
  $('rFate').innerHTML = sub ? fateChips(matches, status) : '';
  const active = !!(terms.length || year || status || moreCount || rs.org);
  $('rCount').hidden = !active;
  const conditions = resultSelects().filter(s => s.selectedIndex > 0).map(s => s.selectedOptions[0].text).join(' · ');
  const orgBadge = rs.org ? `<span><b>${esc(rs.org)}</b> · <a class="co" href="#galaxy/o:${encodeURIComponent(rs.org)}">관계도 보기</a></span>` : `<span>${esc(conditions || '검색 결과 ' + countText(rows.length) + '건')}</span>`;
  $('rCount').innerHTML = `${orgBadge}${active ? '<button class="chip" id="rReset" style="height:28px;font-size:13px">검색 조건 초기화</button>' : ''}`;
  if (!rows.length) {
    $('rList').innerHTML = linkedResult && $('rq').value === linkedResult
      ? emptyState('아직 수집된 결과가 없어요.', '공고번호와 개찰 일정을 확인해 주세요.')
      : emptyState('조건에 맞는 결과가 없어요', '검색어나 필터를 바꿔 보세요.');
    gotoResult = null;
    rView = { rows, shown: 0, W };
    watchMore();
    showPane(null);
    renderResultStats();
    return;
  }
  if (W && !rows.some((r) => r.id === rs.sel)) rs.sel = rows[0].id;
  // 수천 건을 한 번에 그리면 화면이 버벅인다. 처음엔 조금만 그리고, 끝에 닿을 때마다 이어 붙인다(무한 스크롤).
  // 선택한 공고가 첫 묶음에 가까우면 함께 표시한다.
  const at = rows.findIndex((r) => r.id === rs.sel);
  rView = { rows, shown: Math.min(rows.length, at < R_CHUNK * 2 ? Math.max(R_CHUNK, at + 20) : R_CHUNK), W };
  rView.days = new Map();
  for (const r of rows) rView.days.set(resultDay(r), (rView.days.get(resultDay(r)) || 0) + 1);
  $('rList').innerHTML = resultGroups(rows.slice(0, rView.shown)).map(resultGroupHtml).join('') + moreSentinel();
  watchMore();
  showPane(W ? rows.find((r) => r.id === rs.sel) : null);
  renderResultStats();
  if (gotoResult && !$('view-results').hidden) {
    $('rList').querySelector(`button.row[data-id="${CSS.escape(gotoResult)}"]`)?.scrollIntoView({ block: 'center' });
    gotoResult = null;
  }
}

// '유찰'을 고르면 그 뒤 어떻게 됐는지로 한 번 더 나눈다.
function fateChips(matches, status) {
  const n = {};
  for (const r of matches) { const g = fateGroup(fate(r)); if (g) n[g] = (n[g] || 0) + 1; }
  return `<div class="fate-chips" role="group" aria-label="유찰 뒤">${[['failed-sole', '수의계약'], ['failed-re', '다시 입찰'], ['failed-none', '미정']].map(([key, name]) =>
    `<button type="button" data-status="${key}" aria-pressed="${status === key}" class="${n[key] ? '' : 'no-matches'}">${name} <b>${countText(n[key] || 0)}</b></button>`).join('')}${status === 'failed-none' ? '<a href="#failed">최근 유찰만 모아 보기</a>' : ''}</div>`;
}

// 개찰일별로 묶는다. 묶음 머리의 건수는 아직 안 그린 줄까지 센 그날 전체다.
const resultDay = (r) => resultDate(r).slice(0, 10);
const resultGroups = (rows) => grouped(rows, resultDay, (r) => resultRow(r, rView.W));
const resultGroupHtml = (g) => groupHtml(g, dayHead(g[0], rView.days.get(g[0]), Date.now()));
const R_CHUNK = 60;
let rView = { rows: [], shown: 0, W: false };
let rObserver = null;
let gotoResult = null;
let linkedResult = null;
const moreSentinel = () => (rView.shown < rView.rows.length
  ? `<div class="more-sentinel"><button class="more-btn">${rView.rows.length - rView.shown}건 더 보기</button></div>` : '');

function appendResults() {
  const s = $('rList').querySelector('.more-sentinel');
  if (!s) return;
  const next = rView.rows.slice(rView.shown, rView.shown + R_CHUNK);
  rView.shown += next.length;
  const groups = resultGroups(next), last = s.previousElementSibling;
  if (last?.dataset.day === groups[0]?.[0]) last.querySelector('.day-rows').insertAdjacentHTML('beforeend', groups.shift()[1].join('')); // 같은 날이 이어지면 그 묶음에 붙인다
  s.insertAdjacentHTML('beforebegin', groups.map(resultGroupHtml).join(''));
  if (rView.shown >= rView.rows.length) s.remove();
  else s.querySelector('.more-btn').textContent = `${rView.rows.length - rView.shown}건 더 보기`;
}

// 목록 끝이 화면 가까이 오면 다음 묶음을 붙인다. 감시가 안 되는 환경에서는 "더 보기" 버튼으로 넘긴다.
function watchMore() {
  rObserver?.disconnect();
  const s = $('rList').querySelector('.more-sentinel');
  if (!s || !('IntersectionObserver' in window)) return;
  const list = $('rList');
  const root = getComputedStyle(list).overflowY === 'auto' ? list : null;
  rObserver = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) appendResults(); }, { root, rootMargin: '800px 0px' });
  rObserver.observe(s);
}
// 감시가 늦거나 안 될 때를 위한 예비: 스크롤할 때 끝이 가까우면 붙인다(목록 칸 안 스크롤도 잡도록 capture).
let rScrollTick = false;
document.addEventListener('scroll', () => {
  if (rScrollTick) return;
  rScrollTick = true;
  setTimeout(() => {
    rScrollTick = false;
    const s = document.querySelector('#rList .more-sentinel');
    if (!s?.offsetParent) return;
    const list = $('rList');
    const bottom = getComputedStyle(list).overflowY === 'auto' ? list.getBoundingClientRect().bottom : innerHeight;
    if (s.getBoundingClientRect().top < bottom + 800) appendResults();
  }, 120);
}, { capture: true, passive: true });

function showPane(cur) {
  if ($('rPane').dataset.id === (cur ? cur.id : '')) return;
  $('rPane').innerHTML = cur ? resultPane(cur) : '';
  $('rPane').dataset.id = cur ? cur.id : '';
  $('rPane').scrollTop = 0;
}

// 줄을 누르면 목록 전체를 다시 그리지 않고 그 줄(넓은 화면이면 선택 표시와 오른쪽 상세)만 바꾼다.
function selectResult(id) {
  const r = rView.rows.find((x) => x.id === id);
  if (!r) return;
  const btnOf = (x) => $('rList').querySelector(`button.row[data-id="${CSS.escape(x)}"]`);
  if (rView.W) {
    const prev = rs.sel && btnOf(rs.sel);
    if (prev) { prev.closest('article').classList.remove('sel'); prev.setAttribute('aria-current', 'false'); }
    rs.sel = id;
    const b = btnOf(id);
    if (b) { b.closest('article').classList.add('sel'); b.setAttribute('aria-current', 'true'); }
    showPane(r);
  } else {
    rs.open.has(id) ? rs.open.delete(id) : rs.open.add(id);
    const b = btnOf(id);
    if (b) b.closest('article').outerHTML = resultRow(r, false);
  }
}

// 넓은 화면: 위·아래 화살표(또는 j·k)로 결과를 넘겨 본다. 아직 안 그린 줄이면 이어 붙이고 간다.
document.addEventListener('keydown', (e) => {
  if (!wide() || $('view-results').hidden || !(e.target instanceof Element) || e.target.closest('input, textarea, select, .bidder-list') || document.querySelector('.viewer.show, .pmodal.show')) return;
  const step = e.key === 'ArrowDown' || e.key === 'j' ? 1 : e.key === 'ArrowUp' || e.key === 'k' ? -1 : 0;
  if (!step || !rView.rows.length || e.metaKey || e.ctrlKey || e.altKey) return;
  const i = rView.rows.findIndex((r) => r.id === rs.sel), j = Math.max(0, Math.min(rView.rows.length - 1, i + step));
  if (j === i) return;
  e.preventDefault();
  while (j >= rView.shown) appendResults();
  selectResult(rView.rows[j].id);
  $('rList').querySelector('.item.sel')?.scrollIntoView({ block: 'nearest' });
});

const isLead = (m) => /주계약|대표/.test(m.role || '');
function leadOf(r) {
  const members = r.contract?.members;
  return members?.find(isLead) || members?.[0] || r.winner;
}
const whoOf = (r) => { const l = leadOf(r); return l ? short(l.name) + (r.contract?.members?.length > 1 ? ` 외 ${r.contract.members.length - 1}곳` : '') : ''; };
function amountOf(r) {
  if (r.contract?.amount > 0) return [r.contract.amount, '총계약'];
  if (r.contract?.thisYear > 0) return [r.contract.thisYear, '금차계약'];
  if (r.winner?.amount > 0) return [r.winner.amount, '낙찰'];
  return [r.amount > 0 ? r.amount : null, '추정'];
}

function rosterStatus(r) {
  const count = r.bidders?.length || 0;
  if (r.participants == null) return count ? '참여 수 미확인' : '';
  if (count === r.participants) return '';
  return !count ? '명단 미확인' : count < r.participants ? '명단 일부' : '명단 수 차이';
}

function resultRow(r, W) {
  const on = W ? rs.sel === r.id : rs.open.has(r.id);
  const [st, cls] = statusOf(r);
  const [amount, amountLabel] = amountOf(r);
  const who = whoOf(r);
  const roster = rosterStatus(r);
  // 왼쪽 칸: 결과(낙찰·유찰·계약…)와 개찰일. 오른쪽: 금액. 가운데 셋째 줄: 누가 가져갔는지.
  const day = !W && on ? shortDay(r.openedAt || r.deadline).replace(/^\d+\./, '') : ''; // 날짜는 묶음 머리에 있다. 폰에서 연 상세에만 적는다
  const shortSt = { '개찰 완료': '낙찰 전', '결과 대기': '결과 전' }[st] || st; // 개찰 완료: 가격은 열었고 업체는 아직 안 정해졌다
  return `<article class="item ${on ? (W ? 'sel' : 'open') : ''}">
    <button class="row" data-id="${esc(r.id)}" ${W ? `aria-current="${on}"` : `aria-expanded="${on}"`}>
      <span class="when st-${cls || 'none'}"><b>${esc(shortSt)}</b>${day ? `<small>${day}</small>` : ''}</span>
      <span class="rbody">
        <span class="rtitle">${esc(r.title)}</span>
        <span class="rline">${who ? `<span class="rwho">${esc(who)}${r.contract?.joint ? '<span class="flag rg">공동</span>' : ''}</span>` : fateLine(r)}
        <span class="rmeta"><span>${esc(r.org)}</span>${turnout(r).text ? `<span class="rkind">${turnout(r).text}</span>` : ''}</span>
        ${roster ? `<span class="roster-warning">${roster}</span>` : ''}</span>
      </span>
      <span class="rside"><b>${eok(amount)}</b><small>${amountLabel}</small></span>
    </button>
    ${!W && on ? resultDetail(r) : ''}
  </article>`;
}

// 유찰 줄에 붙는 한마디: '→ 수의계약 그렉터'
function fateLine(r) {
  const f = fate(r);
  return fateText(f) ? `<span class="rwho fate"><i>${fateText(f)}</i>${f.name ? esc(short(f.name)) : ''}</span>` : '';
}

// 오른쪽 상세의 머리: 결과를 한 줄로
function resultPane(r) {
  const [st, cls] = statusOf(r);
  const kind = kindOf(r);
  return `<div class="pane-h">
      <div class="pane-tags"><span class="badge"><i class="kd k-${kind}"></i>${KINDS[kind]}</span><span class="badge st-${cls}">${esc(st)}</span>${r.reNotice ? '<span class="badge re">재공고</span>' : ''}</div>
      <h2>${esc(r.title)}</h2>
      <div class="pane-org"><a href="#agency/${encodeURIComponent(r.org)}" title="이 기관 분석 보기">${esc(r.org)}</a>${r.openedAt ? ` · ${esc(dots(r.openedAt.slice(0, 16)))} 개찰` : ''}</div>
    </div>
    ${resultDetail(r)}`;
}

const bidderNameKey = (name) => searchKey(name).replace(/[\s-]+/g, '').replace(/주식회사|\(주\)/g, '');

function filterBidderList(e) {
  if (!e.target.matches('[data-bidder-search]')) return;
  const list = e.target.closest('.bidder-list');
  const query = bidderNameKey(e.target.value);
  const rows = list.querySelectorAll('[data-bidder-name]');
  let matchCount = 0;
  for (const row of rows) {
    row.hidden = !row.dataset.bidderName.includes(query);
    if (!row.hidden) matchCount++;
  }
  list.querySelector('.bidder-count').textContent = query ? `${matchCount}곳 / 명단 ${rows.length}곳` : `${rows.length}곳`;
  const wrap = list.querySelector('.rank-wrap');
  wrap.scrollTop = 0;
  wrap.hidden = !matchCount;
  list.querySelector('.bidder-empty').hidden = !!matchCount;
}

function bidderTable(r) {
  const bidders = r.bidders || [];
  const roster = rosterStatus(r);
  if (!bidders.length) {
    let message = '참여 업체 수와 명단이 아직 확인되지 않았어요.';
    if (turnout(r).n === 1) message = '한 곳만 응찰해 유찰됐어요. 나라장터는 유찰된 공고의 업체 이름을 공개하지 않아요.';
    else if (turnout(r).n === 0) message = '들어온 업체가 없었어요.';
    if (r.participants > 0) message = `개찰 결과에 ${countText(r.participants)}곳이 참여한 것으로 집계됐지만 수집된 명단이 없어요.`;
    return `<section class="bidder-list"><h3 class="psec">참여 업체</h3>
      <p class="${roster ? 'roster-alert' : 'note'}">${message}</p></section>`;
  }
  const contractIds = new Set((r.contract?.members || []).map((m) => m.bizno).filter(Boolean));
  const rows = bidders.map((b) => {
    const role = b.bizno && b.bizno === r.winner?.bizno ? '낙찰' : contractIds.has(b.bizno) ? '계약' : '';
    const info = [b.ceo, bizFmt(b.bizno)].filter(Boolean).join(' · ');
    const key = bidderNameKey([b.name, b.bizno].join('|'));
    return `<tr data-bidder-name="${esc(key)}" class="${role ? 'win' : ''}">
      <td>${b.rank ?? '–'}</td>
      <td>${coLink(b.bizno, b.name)}${role ? `<span class="bidder-role">${role}</span>` : ''}
        <small>${esc(info)}</small>${b.note && b.note !== '정상' ? `<small class="bidder-note">${esc(b.note)}</small>` : ''}</td>
      <td class="num">${b.amount != null ? countText(b.amount) : '–'}</td><td class="num">${pct(b.rate) || '–'}</td>
    </tr>`;
  }).join('');
  const discrepancy = r.participants == null ? '개찰 참여 수가 확인되지 않았어요.'
    : `개찰 참여 수 ${countText(r.participants)}곳과 확인된 명단 ${countText(bidders.length)}곳이 달라요.`;
  return `<section class="bidder-list">
    <div class="bidder-header">
      <h3>참여 업체 <span class="bidder-count" aria-live="polite">${countText(bidders.length)}곳</span></h3>
      <div class="search bidder-search">${SEARCH}<input type="search" data-bidder-search placeholder="업체명 또는 사업자번호" aria-label="참여 업체명 검색" autocomplete="off"></div>
    </div>
    ${roster ? `<p class="roster-alert">${discrepancy} 확인된 명단만 검색해요.</p>` : ''}
    <div class="rank-wrap" role="region" aria-label="참여 업체별 투찰 결과" tabindex="0">
      <table class="rank"><thead><tr><th>순위</th><th>업체 · 비고</th><th class="num">투찰금액(원)</th><th class="num">투찰률</th></tr></thead><tbody>${rows}</tbody></table>
    </div>
    <div class="note bidder-empty" hidden>확인된 명단에서 일치하는 업체를 찾지 못했어요.</div>
    <div class="note">공동입찰은 대표사 기준이에요.${/협상/.test(r.award || '') ? ' 협상에 의한 계약은 가격 순위와 낙찰 결과가 다를 수 있어요.' : ''}</div>
  </section>`;
}

function contractMembers(k) {
  if (!k.members?.length) return '';
  const members = [...k.members].sort((a, b) => Number(isLead(b)) - Number(isLead(a)));
  return `<div class="members">${members.map((m) => {
    const amount = memberAmount(k, m);
    const knownShare = m.share > 0 && m.share <= 100;
    return `<div class="member">
      <span class="role ${isLead(m) ? 'lead' : ''}">${esc(m.role || '구성사')}</span>
      <span class="mname">${coLink(m.bizno, m.name)}<small>${esc([m.ceo, m.type].filter(Boolean).join(' · '))}</small></span>
      <span class="share">${knownShare ? `<span class="bar"><i style="width:${m.share}%"></i></span><b>${pct(m.share)}</b>` : '지분 미확인'}</span>
      ${amount != null ? `<span class="mamt">${countText(amount)}원</span>` : ''}
    </div>`;
  }).join('')}</div>`;
}

function resultOutcome(r) {
  const k = r.contract;
  const w = r.winner;
  if (!k && !w) {
    if (r.status === '유찰' || r.status === '재입찰') {
      return `${chainHtml(r)}<h3 class="psec">${esc(r.status)} 사유</h3><p class="result-reason">${esc(r.note || '구체적인 사유가 등록되지 않았어요.')}</p>`;
    }
    return (r.status === '개찰완료' ? '<div class="note">개찰은 완료됐으며 낙찰·계약 정보는 미확인 상태예요.</div>' : '') + chainHtml(r);
  }
  const sums = [
    w && ['낙찰', w.date, w.amount],
    k && ['총계약', k.date, k.amount],
    k?.thisYear > 0 && k.thisYear !== k.amount && ['금차계약', k.date, k.thisYear],
  ].filter(Boolean);
  return `<section class="result-outcome">
    <h3 class="psec">${k ? '계약 내역' : '낙찰 내역'}</h3>
    ${sums.map(([label, date, amount]) => `<div class="result-sum">
      <span>${label}</span><time>${esc(date || '일자 미확인')}</time><strong>${amount > 0 ? `${countText(amount)}원` : '금액 미확인'}</strong></div>`).join('')}
    ${w ? `<div class="result-note">낙찰 업체 ${coLink(w.bizno, w.name)}${w.rate != null ? ` · 낙찰률 ${pct(w.rate)}` : ''}</div>` : ''}
    ${k?.filled ? '<div class="note">나라장터에 총계약금액이 비어 있어, 낙찰금액과 같은 금차계약금액으로 채웠어요.</div>' : ''}
    ${k ? contractMembers(k) : '<div class="note">계약 내역은 아직 확인되지 않았어요.</div>'}
  </section>${chainHtml(r)}`;
}

// 같은 사업이 유찰을 거쳐 누구에게 갔는지, 회차를 차례로
function chainHtml(r) {
  if (!data.after) return '';
  const f = fate(r), rows = chainOf(r, data.after, data.afterIndex ??= chainIndex(data.after), byResult());
  const head = !f ? '유찰을 거친 과정' : '유찰 뒤';
  if (rows.length < 2) {
    return f?.kind === 'none' && f.recent ? `<h3 class="psec">${head}</h3><p class="note">아직 재공고나 계약이 보이지 않아요. 수집할 때마다 다시 확인해요.</p>` : '';
  }
  const say = { sole: '수의계약으로 넘어갔어요', re: '다시 입찰해 낙찰됐어요', bid: '다시 입찰해 계약했어요', open: `${f?.talk ? '수의시담이' : '재공고가'} 진행 중이에요`, wait: `${f?.talk ? '수의시담' : '재공고'} 결과를 기다리고 있어요`, fail: f?.recent ? '재공고도 유찰됐고, 다음 소식은 아직 없어요' : '재공고도 유찰됐어요' }[f?.kind] || '';
  return `<section class="chain"><h3 class="psec">${head}${say ? ` <small>${say}</small>` : ''}</h3><ol>${rows.map((x) => {
    const done = !!x.name, url = contractUrl(x.k), href = x.bid === false ? '' : x.bid ? `#?bid=${encodeURIComponent(x.id)}` : x.id ? (x.id === f?.id && f.kind === 'open' ? `#?bid=${encodeURIComponent(x.id)}` : `#results?bid=${encodeURIComponent(x.id)}`) : '';
    const more = x.amount ? eok(x.amount) : x.more || '';
    return `<li class="${done ? 'done' : ''}${x.here ? ' here' : ''}"><time>${esc(dots(x.date))}</time><div><b>${esc(x.status)}</b>${done ? ` ${coLink(x.biz, short(x.name))}` : ''}${more ? `<small>${more}</small>` : ''}</div>${x.here ? '<em>이 공고</em>' : href ? `<a href="${href}">보기</a>` : url ? `<a href="${esc(url)}" target="_blank" rel="noopener">계약 보기</a>` : ''}</li>`;
  }).join('')}</ol>${rows.some((x) => x.k !== undefined) ? '<p class="note">나라장터 계약 기록에서 같은 기관이 백 일 안에 같은 이름으로 맺은 계약을 찾았어요.</p>' : ''}</section>`;
}

const soloNote = (e) => ((s) => (e.k === 'sole' && s?.n >= LEDGER_MIN ? `<p class="note">한 곳을 정해 협의하는 수의시담이에요. 지금까지 지켜본 ${s.n}건 중 ${s.same}건을 직전 수행사가 그대로 맡았어요.</p>` : ''))(data.ledger?.sum.sole);
// 마감 전에 이 화면이 보여 줬던 예측과 실제 결과
function ledgerHtml(r) {
  const e = data.ledger?.items?.[r.id], rows = e ? ledgerRows(r, e) : [];
  if (!rows.length) return '';
  const done = rows.some((x) => x.got), at = kst(e.t * 6e4).toISOString();
  return `<section class="lg"><h3 class="psec">마감 전 예측${done ? '과 결과' : ''} <small>${Number(at.slice(5, 7))}월 ${Number(at.slice(8, 10))}일 ${at.slice(11, 16)}에 계산한 값</small></h3>
    <table class="lg-t"><thead><tr><th scope="col">항목</th><th scope="col">예측</th>${done ? '<th scope="col">결과</th>' : ''}</tr></thead><tbody>${rows.map((x) => `<tr><th scope="row">${x.k}${x.name ? `<b>${data.byBizno.size && !data.byBizno.has(x.biz) ? esc(x.name) : coLink(x.biz, x.name)}</b>` : ''}</th><td>${x.said || (done ? '<i>-</i>' : '')}</td>
      ${done ? `<td>${x.got ? `<b>${x.got}</b>${x.ok == null ? '' : x.ok ? '<span class="lg-ok">예상 안</span>' : '<span class="lg-no">예상 밖</span>'}` : `<i>${r.status === '유찰' ? '-' : '기다리는 중'}</i>`}</td>` : ''}</tr>`).join('')}</tbody></table>${soloNote(e)}</section>`;
}
// 결과 통계 맨 위: 지금까지의 예측을 결과로 채점한 표. 검색 조건과 상관없이 전체를 센다.
function scoreHtml() {
  const l = data.ledger;
  if (!l?.n) return '';
  const { rows, wait } = scoreRows(l.sum);
  return `<div class="dash-card wide lg-score"><div class="dash-h"><b>예측 성적표</b><span>${dots(l.since)}부터 · 결과가 나온 ${countText(l.n)}건</span></div>
    ${rows.length ? `<table class="lg-t"><thead><tr><th scope="col">마감 전에 한 예측</th><th scope="col">예측</th><th scope="col">실제</th><th scope="col">센 수</th></tr></thead><tbody>${rows.map(([k, said, real, n]) => `<tr><th scope="row">${k}</th><td>${said || '<i>-</i>'}</td><td><b>${real}</b></td><td>${n}</td></tr>`).join('')}</tbody></table>` : ''}
    <div class="note">마감 전에 보여 준 숫자를 그대로 남겨 두었다가 결과가 나오면 견줘요.${wait.length ? ` ${LEDGER_MIN}건이 모이면 채점할 항목: ${wait.map(([k, n, u]) => `${k} ${n}${u}`).join(' · ')}` : ''}</div></div>`;
}

function resultDetail(r) {
  const links = [`<a class="cta" href="${esc(r.url)}" target="_blank" rel="noopener">나라장터 공고 보기 ${svg(OUT)}</a>`];
  if (r.contract?.url) links.push(`<a class="cta ghost" href="${esc(r.contract.url)}" target="_blank" rel="noopener">계약 상세 ${svg(OUT)}</a>`);
  const checkedAt = Date.parse(r.checkedAt);
  const facts = [
    ['공고번호', [r.id, r.ord].filter(Boolean).join('-')],
    r.deadline && ['입찰 마감', dots(r.deadline.slice(0, 16))],
    r.openedAt && ['개찰 일시', dots(r.openedAt.slice(0, 16))],
    r.amount > 0 && ['추정가격', `${countText(r.amount)}원`],
    r.method && ['공고 계약방법', r.method],
    r.award && ['낙찰방법', r.award],
    r.contract?.no && ['계약번호', r.contract.no],
    r.contract?.method && ['체결 계약방법', r.contract.method],
    r.contract?.reason && ['계약 근거', r.contract.reason],
  ].filter(Boolean);
  const [st, cls] = statusOf(r);
  const [amount, amountLabel] = amountOf(r);
  const lead = leadOf(r), companies = r.contract?.members?.length || 0;
  const whoLabel = companies ? (isLead(lead) ? '주계약 업체' : '계약 업체') : '낙찰 업체';
  const roster = rosterStatus(r);
  const keyrow = `<div class="keyrow">
      <div class="kf kf-amt"><small>${amountLabel === '추정' ? '추정가격' : `${amountLabel}금액`}</small><b>${amount ? won(amount) : '미확인'}</b>${amountLabel !== '추정' && r.amount ? `<span>추정 ${eok(r.amount)}</span>` : ''}</div>
      <div class="kf ${cls === 'bad' ? 'soon' : ''}"><small>${lead ? whoLabel : '결과'}</small><b class="kf-who">${lead ? coLink(lead.bizno, short(lead.name)) : esc(st)}</b>${companies > 1 ? `<span>구성사 ${companies}곳</span>` : ''}</div>
      <div class="kf"><small>개찰 참여</small><b>${turnout(r).n != null ? countText(turnout(r).n) + '곳' : '미확인'}</b>
        ${roster ? `<span class="roster-warning">${roster}</span>` : ''}</div>
    </div>
    <div class="pane-actions">${links.join('')}${shareButton(r.id, true)}</div>`;
  return `<div class="detail result-detail">
    ${keyrow}
    ${resultOutcome(r)}
    ${ledgerHtml(r)}
    ${bidderTable(r)}
    <h3 class="psec">공고 정보</h3>
    <dl class="result-facts">${facts.map(([k, v]) => `<dt>${k}</dt><dd>${esc(v)}</dd>`).join('')}</dl>
    <div class="note">조달청 나라장터${Number.isFinite(checkedAt) ? ` · 결과 조회 ${dayKey(checkedAt)} ${kst(checkedAt).toISOString().slice(11, 16)} 기준` : ''}</div>
  </div>`;
}

// ---------- 업체 ----------
async function renderCompanies() {
  const root = $('view-companies');
  if (!root.dataset.ready) {
    root.dataset.ready = '1';
    root.innerHTML = `<div id="cList"></div><div id="cDetail" hidden></div><div id="aList" hidden></div><div id="aDetail" hidden></div>`;
  }
  const show = (id) => { for (const k of ['cList', 'cDetail', 'aList', 'aDetail']) $(k).hidden = k !== id; };
  if (/^#agenc/.test(location.hash)) {
    const name = location.hash.match(/^#agency\/([^?]+)/)?.[1];
    show(name ? 'aDetail' : 'aList');
    try { await load('agencies'); } catch {
      $(name ? 'aDetail' : 'aList').innerHTML = emptyState('기관 분석을 불러오지 못했어요', '잠시 뒤 다시 열어 주세요.');
      return;
    }
    if (name) { let org = name; try { org = decodeURIComponent(name); } catch {} drawAgency(org); nameTab(org); } else drawAgencyList();
    return;
  }
  const m = location.hash.match(/^#company\/(\d+)/);
  try {
    // 목록은 가벼운 요약만, 상세는 그 업체가 든 조각만 읽는다. 전체 자료(companies.json)는 관계도만 쓴다.
    await load(m ? companyShard(m[1]) : 'company-list');
  } catch {
    show('cList');
    $('cList').innerHTML = `<section class="hero"><h1>업체</h1></section>${emptyState('아직 업체 데이터가 없어요', '마감 공고 결과가 모이면 함께 만들어져요.')}`;
    return;
  }
  if (m) { show('cDetail'); drawCompany(m[1]); nameTab($('companyName')?.firstChild?.textContent.trim() || '업체 분석'); }
  else { show('cList'); drawCompanyList(); }
}

const companyShard = (bizno) => 'co/' + String(bizno).slice(-2).padStart(2, '0');
const dirTabs = (on) => `<nav class="dir-tabs" aria-label="업체·기관 전환"><a href="#companies"${on === 'co' ? ' aria-current="page"' : ''}>업체</a><a href="#agencies"${on === 'ag' ? ' aria-current="page"' : ''}>발주기관</a><a href="#galaxy">관계도</a></nav>`;

// ---------- 기관 분석 (scripts/agency-insight.mjs) ----------
const AG_TIER = { open: '열린 편', mid: '보통', closed: '닫힌 편' };
const SWAP_TIER = { high: '교체 높은 편', mid: '교체 보통', low: '교체 낮은 편', quote: '견적 경쟁' };
const as = { q: '', tier: '', sort: 'open', limit: 300 };
const agBids = (x) => (x.bids || []).filter((b) => (parseDeadline(b.deadline) ?? 0) > Date.now());

function drawAgencyList() {
  const el = $('aList');
  if (el.dataset.ready) return;
  el.dataset.ready = '1';
  el.innerHTML = `
    <div class="company-directory-head board-page-head"><h1>기관 분석</h1>${dirTabs('ag')}</div>
    <div class="company-directory-tools">
      <div class="search">${SEARCH}<input type="search" id="aq" placeholder="기관명 검색" aria-label="기관 검색"><kbd aria-hidden="true">/</kbd></div>
      <select class="year-pick" id="aTier" aria-label="새 업체 개방성"><option value="">개방성 전체</option><option value="open">열린 편</option><option value="mid">보통</option><option value="closed">닫힌 편</option></select>
      <div class="chips" id="aChips" role="group" aria-label="기관 정렬">
        <button class="chip" data-s="open">새 업체에 열린 순</button><button class="chip" data-s="next">나올 사업 많은 순</button>
        <button class="chip" data-s="few">경쟁 적은 순</button><button class="chip" data-s="n">공고 많은 순</button>
      </div>
    </div>
    <div class="count" id="aCount" aria-live="polite"></div><div id="aRows"></div>`;
  $('aq').addEventListener('input', (e) => { as.q = e.target.value; as.limit = 300; drawAgencyRows(); });
  $('aTier').addEventListener('change', (e) => { as.tier = e.target.value; as.limit = 300; drawAgencyRows(); });
  $('aChips').addEventListener('click', (e) => {
    const b = e.target.closest('[data-s]');
    if (b) { as.sort = b.dataset.s; as.limit = 300; drawAgencyRows(); }
  });
  $('aRows').addEventListener('click', (e) => {
    if (e.target.closest('#aMore')) { as.limit += 300; drawAgencyRows(); return; }
    const tr = e.target.closest('tr[data-org]');
    if (tr && !e.target.closest('a')) location.hash = tr.querySelector('a.co').hash;
  });
  drawAgencyRows();
}

function drawAgencyRows() {
  document.querySelectorAll('#aChips [data-s]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.s === as.sort));
  const { items, base, check } = data.agencies;
  const terms = searchTerms(as.q);
  const key = { open: (x) => x.s ?? -1, next: (x) => x.nextN, few: (x) => (x.avg == null ? -99 : -x.avg), n: (x) => x.n }[as.sort];
  const rows = items.filter((x) => (!as.tier || x.t === as.tier) && terms.every((t) => searchKey(x.o).includes(t)))
    .sort((a, b) => key(b) - key(a) || b.n - a.n);
  $('aCount').innerHTML = `<span>기관 <b>${countText(rows.length)}곳</b></span>
    <span class="lead-help"><b>새 업체 낙찰</b> 그 기관에서 딴 기록이 없던 업체가 가져간 비율(전체 평균 ${base}%). 과거를 따라가며 시험해 보니 다음 낙찰도 새 업체였던 비율은 열린 편 ${check.open.real}%, 보통 ${check.mid.real}%, 닫힌 편 ${check.closed.real}%였어요. 기록이 5건이 안 되는 기관은 비워 뒀어요.</span>`;
  if (!rows.length) { $('aRows').innerHTML = emptyState('조건에 맞는 기관이 없어요', '검색어나 개방성을 바꿔 보세요.'); return; }
  $('aRows').innerHTML = `<div class="board" tabindex="0" role="region" aria-label="기관 목록"><table class="lead">
    <thead><tr><th class="num rk">#</th><th>기관명</th><th>개방성</th><th class="num">새 업체 낙찰</th><th class="num">평균 참여</th><th class="num" title="낙찰된 입찰 중 한 곳만 참여한 비율">단독 참여</th><th class="num">나올 사업</th><th class="num">모은 공고</th></tr></thead><tbody>
    ${rows.slice(0, as.limit).map((x, i) => `<tr data-org="${esc(x.o)}">
      <td class="num rk">${i + 1}</td>
      <td class="company-list-name"><a class="co" href="#agency/${encodeURIComponent(x.o)}">${esc(x.o)}</a></td>
      <td data-label="개방성">${x.t ? AG_TIER[x.t] : '–'}</td>
      <td class="num" data-label="새 업체 낙찰">${x.nw ? `<b>${Math.round((x.nw[0] / x.nw[1]) * 100)}%</b><small>${x.nw[1]}건 중 ${x.nw[0]}건</small>` : '–'}</td>
      <td class="num" data-label="평균 참여">${x.avg != null ? `${x.avg}곳` : '–'}</td>
      <td class="num" data-label="단독 참여">${x.solo != null ? `${x.solo}%` : '–'}</td>
      <td class="num" data-label="나올 사업">${countText(x.nextN)}건</td>
      <td class="num" data-label="모은 공고">${countText(x.n)}건</td></tr>`).join('')}</tbody></table></div>${rows.length > as.limit ? `<button class="more-btn" id="aMore">${countText(Math.min(300, rows.length - as.limit))}곳 더 보기</button>` : ''}`;
}

// 도출한 숫자는 문장에 묻지 않고 큰 숫자 + 이름 + 견줄 기준으로 나란히 놓는다: [값, 이름, 덧붙임]
const factsHtml = (list) => ((f) => (f.length ? `<dl class="ci-facts">${f.map(([v, k, sub]) => `<div><dt>${k}</dt><dd>${v}</dd>${sub ? `<small>${sub}</small>` : ''}</div>`).join('')}</dl>` : ''))(list.filter(Boolean));
// 기술평가 탈락(scripts/tech-fail.mjs): [제안 수, 떨어진 수, 그 무렵 평균이면 떨어졌을 수]
const techFact = ([n, bad, exp], what) => [`${Math.round((bad / n) * 100)}%`, '기술평가 탈락', `${what} ${countText(n)}건 중 ${countText(bad)}건 · 같은 때 평균이면 ${countText(exp)}건`];

function drawAgency(org) {
  const el = $('aDetail');
  const { items, base, check } = data.agencies;
  const x = items.find((v) => v.o === org);
  const results = `<a class="company-back" href="#results?org=${encodeURIComponent(org)}">결과 전체 보기</a>`;
  const head = `<div class="company-header board-page-head"><div class="company-identity"><h1>${esc(org)}</h1>${x ? `<div class="company-meta"><span>모은 공고 ${countText(x.n)}건</span><span>낙찰 ${countText(x.won)}건</span><span>유찰 ${countText(x.failed)}건</span></div>` : ''}</div>
    <div class="company-identity-actions"><a class="company-back" href="#agencies">← 기관 목록</a>${x?.rn ? `<a class="company-back" href="#renew?org=${encodeURIComponent(org)}">다시 할 수의계약 ${countText(x.rn)}건</a>` : ''}${x?.fd ? `<a class="company-back" href="#failed?org=${encodeURIComponent(org)}">유찰된 사업 ${countText(x.fd)}건</a>` : ''}${results}</div></div>`;
  window.scrollTo(0, 0);
  if (!x) { el.innerHTML = head + emptyState('분석할 기록이 아직 적어요', '결과가 3건 이상 모이면 분석이 나와요.'); return; }
  const today = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
  const card = (title, sub, rows) => (rows.length ? `<div class="ci-card"><h3>${title}${sub ? `<span>${sub}</span>` : ''}</h3><ul>${rows.join('')}</ul></div>` : '');
  const li = (href, title, parts, extra = '') => `<li><a href="${href}"${extra}>${esc(title)}</a><small>${parts.filter(Boolean).join(' · ')}</small></li>`;
  const facts = factsHtml([
    x.avg != null && [`${x.avg}곳`, '한 입찰에 보통 참여', x.solo ? `${x.solo}%는 한 곳만 들어왔어요` : ''],
    x.top && x.won >= 5 && [`${countText(x.firms)}개 업체`, `낙찰 ${countText(x.won)}건을 나눠 가짐`, `가장 많이 딴 곳 ${coLink(x.top[0].b, short(x.top[0].name))} ${x.top[0].w}건`],
    x.after && (x.after[3] < 20 ? [`${countText(x.after[0] - x.after[1] - x.after[2])}건`, '다음 결과가 안 보이는 유찰', `유찰 ${countText(x.after[0])}건 중 · 넉 달 안 기준`]
      : [`${countText(x.after[1])}건`, '유찰 뒤 수의계약으로 끝남', `유찰 ${countText(x.after[0])}건 중 · 넉 달 안${x.after[2] ? ` · 다시 겨뤄 낙찰 ${x.after[2]}건` : ''}`]),
    x.tech && techFact(x.tech, '받은 제안'),
    x.peak && [`${x.peak[0]}월`, '개찰이 몰리는 달', `최근 3년 개찰의 ${x.peak[1]}%`],
  ]);
  const bids = agBids(x);
  el.innerHTML = `${head}<section class="company-insight" aria-label="기관 분석">
    ${x.t ? `<div class="ag-open"><b>${{ open: '새 업체에 열린 편', mid: '새 업체에 보통', closed: '새 업체에 닫힌 편' }[x.t]}</b><span>기존에 딴 적 없는 업체가 <b style="font-size:inherit">${x.nw[1]}건 중 ${x.nw[0]}건</b>을 가져갔어요(전체 평균 ${base}%). ${AG_TIER[x.t]}으로 나온 기관에서는 다음 낙찰도 100건 중 ${check[x.t].real}건이 새 업체였어요.</span></div>`
    : '<div class="ag-open"><b>판단 보류</b><span>새 업체가 얼마나 따는지 말하기엔 기록이 아직 적어요.</span></div>'}
    ${facts}
    <div class="ci-grid">${[
      card('지금 진행 중인 공고', '', bids.map((b) => li(`#?bid=${encodeURIComponent(b.id)}`, b.title, [`${Number(b.deadline.slice(5, 7))}.${Number(b.deadline.slice(8, 10))} ${b.open ? '개찰' : '마감'}`, b.amount && eok(b.amount)]))),
      card('앞으로 나올 사업', x.nextN > x.next.length ? `전체 ${x.nextN}건 중` : '여섯 달 안', x.next.map((n) => li(`#forecast?q=${encodeURIComponent(n.title)}`, n.title, [n.when < today ? '곧 나올 듯' : `${Number(n.when.slice(5, 7))}월 예상`, n.amount && eok(n.amount), n.name && `지난번 ${esc(short(n.name))}`, SWAP_TIER[n.tier]]))),
      card('많이 딴 업체', '', (x.top || []).map((t) => `<li class="ci-line"><span>${coLink(t.b, short(t.name))}</span><b>${t.w}건</b></li>`)),
      card('최근 새로 들어온 업체', '이 기관에서 처음 수주', x.fresh.map((f) => `<li>${coLink(f.b, short(f.name))}<small><a href="#results" data-goto="${esc(f.id)}">${esc(f.title)}</a><br>${esc(dots(f.date.slice(0, 7)))}${f.p ? ` · ${f.p}곳 참여` : ''}</small></li>`)),
    ].join('')}</div>
    <p class="note">입찰노트가 2023년 11월부터 모은 결과 기준이에요. 개방성과 참여 수는 소액 견적·최저가처럼 값만 써내는 입찰을 빼고 계산했어요.</p></section>`;
}

function drawCompanyList() {
  const el = $('cList');
  // 상세에서 돌아왔을 때 필터와 목록의 스크롤 위치를 유지한다.
  if (el.dataset.ready) return;
  el.dataset.ready = '1';
  const years = data['company-list'].years;
  el.innerHTML = `
    <div class="company-directory-head board-page-head">
      <h1>업체 분석</h1>${dirTabs('co')}
    </div>
    <div class="company-directory-tools">
      <div class="search">${SEARCH}<input type="search" id="cq" placeholder="업체명·대표자·지역 검색" title="업체명, 대표자, 사업자번호, 지역으로 검색" aria-label="업체 검색"><kbd aria-hidden="true">/</kbd></div>
      <select class="year-pick" id="companyListYear" aria-label="업체 목록 실적 연도"><option value="">전체 연도</option></select>
      <div class="chips" id="cChips" role="group" aria-label="업체 정렬">
        <button class="chip" data-s="wins">수주 많은 순</button><button class="chip" data-s="amount">수주액 순</button>
        <button class="chip" data-s="bids">참여 많은 순</button>
        <button class="chip" data-s="rate">수주율 순</button><button class="chip" data-s="recent">최근 활동 순</button>
      </div>
    </div>
    <div class="count" id="cCount" aria-live="polite"></div><div id="cRows"></div>`;
  setOptions($('companyListYear'), years.map((year) => [year, `${year}년`]));
  $('companyListYear').addEventListener('change', (e) => {
    cs.year = e.target.value;
    cs.limit = 300;
    setCompanyPeriod();
  });
  $('cq').addEventListener('input', (e) => {
    cs.q = e.target.value;
    cs.limit = 300;
    drawCompanyRows();
  });
  $('cChips').addEventListener('click', (e) => {
    const button = e.target.closest('[data-s]');
    if (!button) return;
    cs.sort = button.dataset.s;
    cs.limit = 300;
    drawCompanyRows();
  });
  $('cRows').addEventListener('click', (e) => {
    if (e.target.closest('#cMore')) {
      const board = $('cRows').querySelector('.board');
      const position = board.scrollTop;
      cs.limit += 300;
      drawCompanyRows();
      const next = $('cRows').querySelector('.board');
      next.scrollTop = position;
      next.focus({ preventScroll: true });
      return;
    }
    const tr = e.target.closest('tr[data-biz]');
    if (tr && !e.target.closest('a')) location.hash = tr.querySelector('a.co').hash;
  });
  setCompanyPeriod();
}

function setCompanyPeriod() {
  cs.companies = data['company-list'].items;
  if (cs.year) {
    cs.companies = [];
    for (const company of data['company-list'].items) {
      // 연도별 합계는 scripts/company-split.mjs 가 미리 계산해 둔다.
      const year = company.y?.[cs.year];
      if (!year) continue;
      cs.companies.push({ ...company, stats: { ...year, partners: company.stats.partners } });
    }
  }
  drawCompanyRows();
}

function drawCompanyRows() {
  document.querySelectorAll('#cChips [data-s]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.s === cs.sort));
  const rate = (c) => c.stats.bids ? c.stats.wins / c.stats.bids : 0;
  const key = {
    wins: (c) => c.stats.wins,
    amount: (c) => awardTotal(c.stats),
    bids: (c) => c.stats.bids,
    rate,
    recent: (c) => parseDeadline(c.stats.lastAt) || 0,
  }[cs.sort];
  const terms = searchTerms(cs.q.replace(/-/g, ''));
  const rows = cs.companies.filter((c) => {
    if (!terms.length) return true;
    const value = searchKey([c.name, c.ceo, c.bizno, c.basic?.region].join(' ')).replace(/-/g, '');
    return terms.every((term) => value.includes(term));
  }).sort((a, b) => key(b) - key(a) || b.stats.bids - a.stats.bids || awardTotal(b.stats) - awardTotal(a.stats));
  const winCount = rows.filter((c) => c.stats.wins > 0).length;
  $('cCount').innerHTML = `<span>업체 <b>${countText(rows.length)}곳</b> · 수주 업체 <b>${countText(winCount)}곳</b></span>
    <details class="lead-help"><summary>금액 이름 뜻</summary><b>수주액</b> 계약서로 확인한 이 업체 몫에, 계약 정보가 없는 수주의 낙찰금액을 더한 값 · <b>계약 확인</b> 그중 계약서로 확인한 몫 · <b>금액 미확인</b> 수주했지만 금액을 못 찾은 건수. 2024년까지는 계약 정보가 드물어 대부분 낙찰금액이고, 공동수급이면 실제 몫은 더 적어요.</details>`;
  if (!rows.length) {
    $('cRows').innerHTML = emptyState('조건에 맞는 업체가 없어요', '검색어나 실적 연도를 바꿔 보세요.');
    return;
  }
  const yearSuffix = cs.year ? `?year=${cs.year}` : '';
  const amountCell = (amount, count) => count
    ? `<span class="amt-t" title="${countText(amount)}원">${companyAmountText(amount)}</span><small>${countText(count)}건</small>`
    : '–';
  $('cRows').innerHTML = `<div class="board" tabindex="0" role="region" aria-label="업체 목록"><table class="lead">
    <thead><tr><th class="num rk">#</th><th>업체명</th><th class="num">참여</th><th class="num">수주</th><th>수주율</th>
    <th class="num" title="계약서로 확인한 이 업체 몫에, 계약 정보가 없는 수주의 낙찰금액을 더한 값">수주액</th>
    <th class="num" title="그중 계약서로 확인한 이 업체 몫(컨소시엄이면 지분만큼)">계약 확인</th>
    <th class="num" title="수주했지만 계약 금액도 낙찰 금액도 찾지 못한 건수">금액 미확인</th>
    <th class="num hide-s" title="컨소시엄으로 함께 입찰한 적 있는 회사 수">함께한 회사</th>
    <th class="num hide-s" title="국민연금 가입자 기준 최근 직원 수">직원 수</th></tr></thead><tbody>
    ${rows.slice(0, cs.limit).map((c, i) => {
      const { bids, wins, wonAmount, contractCount, firstBidAmount, firstBidCount, unpricedCount } = c.stats;
      const pct = Math.round(rate(c) * 100);
      const emp = c.nps?.length ? c.nps[c.nps.length - 1].cnt : c.basic?.employees;
      return `<tr data-biz="${esc(c.bizno)}">
        <td class="num rk">${i + 1}</td>
        <td class="company-list-name"><a class="co" href="#company/${esc(c.bizno)}${yearSuffix}">${esc(c.name)}</a>${['02', '03'].includes(c.status?.cd) ? ` <span class="co-closed">${c.status.cd === '03' ? '폐업' : '휴업'}</span>` : ''}<small>${esc([c.basic?.region?.split(' ').slice(0, 2).join(' '), c.ceo].filter(Boolean).join(' · '))}</small></td>
        <td class="num" data-label="참여">${countText(bids)}</td><td class="num" data-label="수주"><b>${countText(wins)}</b></td>
        <td data-label="수주율"><span class="rate"><i style="width:${pct}%"></i></span><span class="rate-t">${pct}%</span></td>
        <td class="num" data-label="수주액">${amountCell(wonAmount + firstBidAmount, contractCount + firstBidCount)}</td>
        <td class="num" data-label="계약 확인">${amountCell(wonAmount, contractCount)}</td>
        <td class="num" data-label="금액 미확인">${countText(unpricedCount)}건</td>
        <td class="num hide-s">${c.stats.partners ?? c.partners?.length ?? 0}</td><td class="num hide-s">${emp ?? '–'}</td>
      </tr>`;
    }).join('')}</tbody></table></div>${rows.length > cs.limit ? `<button class="more-btn" id="cMore">${countText(Math.min(300, rows.length - cs.limit))}곳 더 보기 (남은 ${countText(rows.length - cs.limit)}곳)</button>` : ''}`;
}

function drawCompany(bizno) {
  const shard = data[companyShard(bizno)];
  const c = shard?.items[bizno];
  const el = $('cDetail');
  if (!c) { el.innerHTML = `<p class="back"><a href="#companies">← 업체 목록</a></p>${emptyState('업체를 찾지 못했어요', '목록에서 다시 골라 주세요.')}`; return; }
  const region = c.basic?.region;
  const kinds = c.basic?.kinds?.split(',').map((kind) => kind.trim()).filter(Boolean) || [];
  const historyByYear = new Map();
  for (const bid of c.history) {
    const year = yearOf(resultDate(bid));
    if (!year) continue;
    if (!historyByYear.has(year)) historyByYear.set(year, []);
    historyByYear.get(year).push(bid);
  }
  const years = [...historyByYear.keys()].sort();
  const yearlyStats = new Map(years.map((year) => [year, companyHistoryStats(historyByYear.get(year))]));
  const snapshot = Date.parse(shard.updatedAt);
  const updatedAt = Number.isFinite(snapshot) ? dots(new Date(snapshot + 9 * 3600e3).toISOString().slice(0, 10)) : '';
  const ntsText = bizStatusText(c.status);
  // 마지막 입찰이 1년 넘었으면 머리에 표시(쉬고 있을 뿐 영업 중일 수 있다)
  const lastT = Date.parse(String(c.stats?.lastAt || '').replace(' ', 'T') + '+09:00');
  const idleText = Number.isFinite(lastT) && Date.now() - lastT > 365 * 864e5 ? `최근 1년 입찰 없음 · 마지막 ${c.stats.lastAt.slice(0, 7).replace('-', '.')}` : '';
  const emp = c.nps?.length ? c.nps[c.nps.length - 1].cnt : c.basic?.employees;
  const staffMonth = c.nps?.at(-1)?.ym;
  const staffDate = staffMonth ? `<time datetime="${esc(staffMonth.slice(0, 4))}-${esc(staffMonth.slice(4))}">${esc(staffMonth.slice(0, 4))}.${esc(staffMonth.slice(4))}</time> · ` : '';
  const info = [
    ['대표자', esc(c.ceo || '-')], ['사업자번호', bizFmt(c.bizno)],
    ntsText && ['사업자 상태', `${esc(ntsText)} <small class="nts-at">국세청 ${esc(dots(c.status.at))} 확인</small>`],
    c.basic?.opened && ['설립', esc(dots(c.basic.opened))], emp != null && ['직원', `${emp}명`], c.basic?.address && ['주소', esc(c.basic.address)],
    c.basic?.homepage && ['홈페이지', `<a href="${esc(/^https?:/.test(c.basic.homepage) ? c.basic.homepage : 'http://' + c.basic.homepage)}" target="_blank" rel="noopener">${esc(c.basic.homepage)}</a>`],
    c.industries?.length && ['등록 업종', c.industries.map((i) => `<span class="lic" title="${esc(i.name)}">${esc(window.shortIndustry ? window.shortIndustry(i.name) : i.name)}</span>`).join('')],
  ].filter(Boolean);
  el.innerHTML = `
    <div class="company-header board-page-head">
      <div class="company-identity">
        <h1 id="companyName">${esc(c.name)}${['02', '03'].includes(c.status?.cd) ? ` <span class="co-closed">${esc(ntsText)}</span>` : idleText ? ` <span class="co-idle" title="입찰노트가 모은 개찰 기록(2023년 11월~) 기준">${esc(idleText)}</span>` : ''}</h1>
        <div class="company-meta">${region ? `<span>${esc(region)}</span>` : ''}${kinds.length ? `<span>${kinds.map(esc).join(' · ')}</span>` : ''}${updatedAt ? `<span>${updatedAt} 수집</span>` : ''}</div>
      </div>
      <div class="company-identity-actions">
        <a class="company-back" href="#companies">← 업체 목록</a>
        <label class="company-period">실적 연도 <select class="year-pick" id="companyYear" aria-controls="companyPerformance companyHistoryRows companyFinance"><option value="">전체 연도</option></select></label>
      </div>
    </div>
    <section class="company-hero" aria-label="조달 실적 요약">
      <div id="companyPerformance" aria-live="polite">
        <div class="company-primary-stat">
          <p class="company-amount-label">수주액</p>
          <p class="company-amount" id="companyTotalAmount"></p>
          <p class="company-amount-basis" id="companyTotalCount"></p>
        </div>
        <div class="company-primary-stat">
          <p class="company-amount-label">그중 계약 확인</p>
          <p class="company-amount" id="companyWonAmount"></p>
          <p class="company-amount-basis" id="companyContractCount"></p>
        </div>
        <dl class="company-metrics" id="companyMetrics" aria-label="업체 실적"></dl>
      </div>
      <figure class="company-awards">
        <figcaption>
          연도별 수주액
          <span class="award-key"><i></i>계약 확인<i class="bid"></i>낙찰금액 · 억 원</span>
        </figcaption>
        <div id="companyTrend"></div>
      </figure>
    </section>
    <section class="company-insight" id="companyVersus" aria-label="우리 회사와 비교" hidden></section>
    <section class="company-insight" id="companyInsight" aria-label="회사 분석" hidden></section>
    <section class="company-insight" id="companySole" aria-label="수의계약 실적" hidden></section>
    <div class="company-workspace board-split">
        <section class="company-history" id="companyHistory">
          <div class="company-section-head board-list-head">
            <h2>참여 이력</h2><span aria-live="polite" id="companyHistoryCount"></span>
            <div class="search">${SEARCH}<input type="search" id="companyHistoryQuery" placeholder="사업명·기관명 검색" aria-label="참여 이력 검색"></div>
          </div>
          <div id="companyHistoryRows"></div>
        </section>
      <div class="company-column board-detail" aria-label="업체 정보" role="region">
        <section class="company-relations">
          <div class="company-section-head"><h2>협력·경쟁 업체</h2><span>전체 기간</span><a class="more" href="#galaxy/c:${esc(c.bizno)}">전체 관계도</a></div>
          <div class="company-relation-headings">
            <h3 id="companyPartners">협력 업체 <span>${relationCount(c.partners, c.stats.partners)}</span></h3>
            <h3 id="companyRivals">경쟁 업체 <span>${relationCount(c.rivals)}</span></h3>
          </div>
          <div class="company-relation-lists" aria-label="전체 기간 협력·경쟁 업체 목록" role="region" tabindex="0">
            ${relList(c.partners, 'companyPartners', true)}${relList(c.rivals, 'companyRivals')}
          </div>
        </section>
        <section class="company-workforce">
          <div class="company-section-head"><h2>직원 수 추이</h2><span>${staffDate}국민연금 가입자 기준</span></div>
          ${npsChart(c)}
        </section>
        <section class="company-finance" id="companyFinance">
          <div class="company-section-head"><h2>재무</h2><span id="companyFinanceSource">DART 공시 · 억 원</span></div>
          ${dartTable(c)}
        </section>
      </div>
    </div>
    <section class="company-basics"><h2>기본 정보</h2><dl class="company-facts">${info.map(([k, v]) => `<div${k === '주소' || k === '등록 업종' ? ' class="wide-fact"' : ''}><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl></section>`;
  const yearPick = $('companyYear');
  const historyQuery = $('companyHistoryQuery');
  setOptions(yearPick, years.slice().reverse().map((year) => [year, `${year}년`]));
  const requestedYear = new URLSearchParams(location.hash.split('?')[1]).get('year');
  if (historyByYear.has(requestedYear)) yearPick.value = requestedYear;

  function drawHistory() {
    const rows = historyByYear.get(yearPick.value) ?? c.history;
    const terms = searchTerms(historyQuery.value);
    const filtered = terms.length ? rows.filter((row) => {
      const key = searchKey([row.title, row.org, row.id].join(' '));
      return terms.every((term) => key.includes(term));
    }) : rows;
    $('companyHistoryCount').textContent = terms.length ? `${filtered.length}건 / 전체 ${rows.length}건` : `${rows.length}건`;
    $('companyHistoryRows').innerHTML = filtered.length ? historyTable(filtered) : '<p class="note">일치하는 참여 이력이 없어요.</p>';
  }

  function drawTrend() {
    $('companyTrend').innerHTML = companyAwardTrend(yearlyStats, yearPick.value);
  }

  function highlightFinanceYear() {
    const table = $('companyFinance');
    const headers = [...table.querySelectorAll('th[data-year]')];
    if (!headers.length) return;
    const year = yearPick.value || headers.at(-1).dataset.year;
    for (const cell of table.querySelectorAll('[data-year]')) {
      cell.classList.toggle('is-year', cell.dataset.year === year);
    }
    for (const header of headers) {
      if (header.dataset.year === year) header.setAttribute('aria-current', 'true');
      else header.removeAttribute('aria-current');
    }
    $('companyFinanceSource').textContent = table.querySelector('th.is-year')
      ? 'DART 공시 · 억 원'
      : `${year}년 자료 없음 · DART 공시 · 억 원`;
  }

  function drawPerformance() {
    const stats = yearlyStats.get(yearPick.value) ?? c.stats;
    const { bids, wins, wonAmount, contractCount, firstBidAmount, firstBidCount, unpricedCount } = stats;
    const rate = bids ? Math.round(wins / bids * 100) : null;
    const tiles = [
      ['금액 미확인', `${countText(unpricedCount)}<small>건</small>`],
      ['참여', `${countText(bids)}<small>건</small>`],
      ['수주', `${countText(wins)}<small>건</small>`],
      ['수주율', rate == null ? '–' : `${rate}<small>%</small>`],
    ];
    $('companyWonAmount').innerHTML = companyMoney(wonAmount);
    $('companyContractCount').textContent = `계약서의 이 업체 몫 ${countText(contractCount)}건`;
    $('companyTotalAmount').innerHTML = companyMoney(wonAmount + firstBidAmount);
    $('companyTotalCount').textContent = `금액을 아는 수주 ${countText(contractCount + firstBidCount)}건`;
    $('companyMetrics').innerHTML = tiles.map(([label, value]) => `<div class="company-metric"><dt>${label}</dt><dd>${value}</dd></div>`).join('');
    highlightFinanceYear();
    drawHistory();
    drawTrend();
  }
  yearPick.addEventListener('change', () => {
    const suffix = yearPick.value ? `?year=${yearPick.value}` : '';
    history.replaceState(null, '', `#company/${bizno}${suffix}`);
    drawPerformance();
  });
  historyQuery.addEventListener('input', drawHistory);
  drawPerformance();
  window.scrollTo(0, 0);
  const versus = async () => {
    const html = await window.BidStrategy?.rivalHtml?.(bizno).catch(() => ''), box = $('companyVersus');
    if (!box || !location.hash.startsWith(`#company/${bizno}`)) return;
    box.innerHTML = html || '';
    box.hidden = !html;
  };
  versus();
  drawVersus = versus;
  load('company-insight').then((ins) => {
    const box = $('companyInsight');
    if (!box || !location.hash.startsWith(`#company/${bizno}`)) return;
    const html = companyInsightHtml(ins.items[bizno], ins.keepBase);
    box.innerHTML = html;
    box.hidden = !html;
  }).catch(() => {}); // 분석은 덧붙이는 정보라, 못 받아도 업체 화면은 그대로 둔다
  load('sole/' + String(bizno).slice(-2)).then((s) => {
    const box = $('companySole');
    if (!box || !location.hash.startsWith(`#company/${bizno}`)) return;
    const html = companySoleHtml(s.items[bizno], s.check, c.stats?.wins, bizno);
    box.innerHTML = html;
    box.hidden = !html;
  }).catch(() => {});
}

// 수의계약 실적(scripts/sole-work.mjs): 입찰 결과에 안 나오는 일감
function companySoleHtml(x, check, wins, bizno) {
  if (!x) return '';
  const link = (r) => { const [no, ord, div] = String(r.u || '').split('/'); return div ? `<a href="https://www.g2b.go.kr/link/FIUA027_01/single/?ctrtNo=${esc(no)}&ctrtChgOrd=${esc(ord)}&prcmBsneSeCd=${encodeURIComponent('조')}${esc(div)}&srchName=ctrtCrst&openUrl=Y" target="_blank" rel="noopener">${esc(r.n)}</a>` : esc(r.n); };
  const row = (r) => `<li>${link(r)}${r.due ? ` <em>${Number(r.due.slice(5))}월쯤 다시 계약할 때</em>` : ''}<small>${[esc(r.o), r.y > 1 ? `${r.y}년째` : '', `${esc(dots(r.d.slice(0, 7)))} 계약`, r.a && eok(r.a)].filter(Boolean).join(' · ')}</small></li>`;
  const card = (title, sub, rows) => (rows.length ? `<div class="ci-card"><h3>${title}${sub ? `<span>${sub}</span>` : ''}</h3><ul>${rows.join('')}</ul></div>` : '');
  const facts = factsHtml([
    [`${countText(x.n)}건`, '최근 2년 남짓 맺은 수의계약', `${countText(x.orgN)}개 기관${x.med ? ` · 한 건은 보통 ${eok(x.med)}` : ''}`],
    (x.y0 >= 3 || x.y1 >= 3) && [`${countText(x.y1)}건`, '최근 1년', `그 전 1년은 ${countText(x.y0)}건`],
    x.dueN && [`${countText(x.dueN)}건`, '곧 다시 계약할 때', `석 달 안팎 · <a class="more" href="#renew?co=${bizno}">모두 보기 →</a>`],
  ]);
  return `<div class="company-section-head"><h2>수의계약 실적</h2><span>입찰 결과에는 안 나오는 일감</span></div>
    ${facts}${wins ? '' : '<p class="ci-say">입찰로 딴 기록은 없지만 일감은 있는 회사예요.</p>'}
    <div class="ci-grid">${card('해마다 이어 맡는 일', x.keepN > x.keep.length ? `전체 ${countText(x.keepN)}건 중 일부` : '', x.keep.map(row))}${card(x.keep.length ? '그 밖의 최근 계약' : '최근 계약', '', x.recent.map(row))}${card('자주 거래하는 기관', '', x.orgs.map((o) => `<li class="ci-line">${o.p ? `<a href="#agency/${encodeURIComponent(o.o)}">${esc(o.o)}</a>` : `<span>${esc(o.o)}</span>`}<b>${countText(o.n)}건</b></li>`))}</div>
    <p class="note">나라장터 계약 가운데 이름에 시스템·홈페이지·유지보수 같은 말이 든 500만원 이상만 모았고, 공동계약은 대표 업체로만 셌어요. 회사 전체 매출은 아니에요. 몇 년째인지는 모아 둔 기간 안에서만 센 거라 실제로는 더 오래됐을 수 있어요.${check ? ` 이런 수의계약은 이듬해에 100건 중 ${check.again}건이 다시 나왔고, 그중 ${check.same}%는 같은 업체가 맡았어요.` : ''}</p>`;
}

// 공고 목록이 늦게 오거나 내 회사를 바꾸면 비교를 다시 그린다
let drawVersus = null;
window.addEventListener('bids:ready', () => { if ($('companyVersus')) drawVersus?.(); });
window.addEventListener('bidstrategy:update', (e) => { if (e.detail?.reason === 'profile' && $('companyVersus')) drawVersus?.(); });

// 회사 분석(scripts/company-insight.mjs). '강한 기관'·'전승'은 과거 시험에서 다음 결과까지 맞은 조건에만 붙인다.
function companyInsightHtml(x, keepBase) {
  if (!x) return '';
  const co = (v) => coLink(v.b, short(v.name));
  const card = (title, sub, body) => (body ? `<div class="ci-card"><h3>${title}${sub ? `<span>${sub}</span>` : ''}</h3>${body}</div>` : '');
  const list = (rows) => (rows.length ? `<ul>${rows.join('')}</ul>` : '');
  const today = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);

  const next = list((x.next || []).map((n) => `<li><a href="${n.bid ? `#?bid=${encodeURIComponent(n.bid)}` : `#forecast?q=${encodeURIComponent(n.title)}`}">${esc(n.title)}</a>
    <small>${[esc(n.org), n.bid ? '공고 떴어요' : n.when < today ? '곧 나올 듯' : `${Number(n.when.slice(5, 7))}월 예상`, n.amount && eok(n.amount), SWAP_TIER[n.tier]].filter(Boolean).join(' · ')}</small></li>`));
  const org = (o) => `<li class="ci-line"><a href="#agency/${encodeURIComponent(o.org)}">${esc(o.org)}</a><b>${o.n}번 중 ${o.w}번 수주</b></li>`;
  const strong = list((x.strong || []).map(org));
  const cold = list((x.cold || []).map(org));
  const vs = list((x.vs || []).map((v) => `<li class="ci-line"><span>${co(v)}${v.l === 0 ? ' <em>전승</em>' : v.w === 0 ? ' <em>전패</em>' : ''}</span><b>${v.w}승 ${v.l}패</b></li>`));
  const moved = (rows, word) => list((rows || []).map((m) => `<li><a href="#results" data-goto="${esc(m.id)}">${esc(m.title)}</a><small>${esc(m.org)} · ${esc(dots(m.date.slice(0, 7)))} · ${word} ${co(m)}</small></li>`));
  const taken = moved(x.taken, '이전 업체'), lost = moved(x.lost, '새 업체');

  const facts = factsHtml([
    x.keep && [`${Math.round((x.keep[0] / x.keep[1]) * 100)}%`, '맡던 사업을 이듬해에도 지킴', `${x.keep[1]}번 중 ${x.keep[0]}번${keepBase ? ` · 업체 평균 ${keepBase}%` : ''}`],
    x.top && (x.top.pct >= 40 ? [`${x.top.pct}%`, '수주 금액이 한 기관에서 나옴', esc(x.top.org)] : [`${x.top.orgs}개 기관`, '수주가 나뉜 곳', `가장 큰 곳 ${esc(x.top.org)} ${x.top.pct}%`]),
    x.price && [`${x.price[0]}%`, '협상 계약에 보통 써내는 값', `배정예산 대비 · 최근 ${x.price[3]}번${x.price[2] > x.price[1] ? ` 중 대개 ${x.price[1]}~${x.price[2]}%` : ''}`],
    x.tech && techFact(x.tech, '낸 제안'),
    x.af && [`${countText(x.af[0] + x.af[1])}건`, '유찰된 공고를 이어받은 사업', `맡은 사업 ${countText(x.af[2])}건 중 · 수의계약 ${countText(x.af[0])}건${x.af[1] ? ` · 다시 입찰 ${countText(x.af[1])}건` : ''}`],
    x.nextN && [`${x.nextN}건`, '여섯 달 안에 다시 나올 사업', `지금 맡고 있는 일${x.nextAmount ? ` · ${eok(x.nextAmount)}` : ''}`],
  ]);
  const cards = [
    card('다시 나올 사업', '지난번에 이 회사가 맡은 것', next),
    card('강한 기관', '두 번 이상 수주', strong),
    card('아직 못 뚫은 기관', '3번 이상 참여', cold),
    card('맞대결 전적', '3번 이상 만난 업체', vs),
    card('새로 가져온 사업', x.takenN > 3 ? `전체 ${x.takenN}건 중 최근` : '', taken),
    card('내준 사업', '최근', lost),
  ].join('');
  if (!cards && !facts) return '';
  return `<div class="company-section-head"><h2>회사 분석</h2><span>모아 둔 개찰·계약 기록으로 계산</span></div>
    ${facts}
    ${cards ? `<div class="ci-grid">${cards}</div>` : ''}
    <p class="note">기관·맞대결 전적은 2~10곳이 겨룬 입찰만 세고, 소액 견적, 최저가, 수의시담은 뺐어요. 맞대결은 둘 중 한 곳이 낙찰된 경우만 셌어요.</p>`;
}

function companyAmountText(amount) {
  if (amount < 1e4) return `${countText(amount)}원`;
  if (amount < 1e8) return eok(amount);
  return `${(amount / 1e8).toLocaleString('ko-KR', { maximumFractionDigits: 1 })}억`;
}

function companyMoney(amount) {
  if (!(amount > 0)) return '–';
  const value = companyAmountText(amount);
  const unit = value.endsWith('원') ? '원' : value.slice(-1) + ' 원';
  return `<span title="${countText(amount)}원">${value.slice(0, -1)}<small>${unit}</small></span>`;
}

function companyAwardTrend(yearlyStats, selectedYear) {
  const values = [...yearlyStats].map(([year, stats]) => [year, awardTotal(stats), stats.firstBidAmount]);
  const maximum = Math.max(0, ...values.map(([, amount]) => amount));
  if (!maximum) return '<p class="note">금액을 아는 수주가 없어요.</p>';
  const say = (amount, bid) => (amount ? `${countText(amount)}원${bid ? ` (계약 정보가 없어 낙찰금액으로 센 것 ${countText(bid)}원)` : ''}` : '자료 없음');
  return `<div class="company-award-bars" role="img" aria-label="연도별 수주액. ${esc(values.map(([year, amount, bid]) => `${year}년 ${say(amount, bid)}`).join(', '))}" style="--award-count:${values.length}">
    ${values.map(([year, amount, bid]) => `<div class="company-award-bar${year === selectedYear ? ' is-current' : ''}" data-year="${esc(year)}" title="${year}년 수주액 ${say(amount, bid)}">
        <div class="company-award-track"><div class="company-award-fill" style="--award-height:${amount / maximum * 64}%">${bid ? `<i style="height:${bid / amount * 100}%"></i>` : ''}<b>${amount ? companyEokNumber(amount) : '–'}</b></div></div>
        <span>${esc(year)}</span></div>`).join('')}
  </div>`;
}

function companyEokNumber(amount) {
  const value = Math.abs(amount) / 1e8;
  const decimals = value >= 100 ? 0 : value >= 1 ? 1 : 4;
  return `${amount < 0 ? '−' : ''}${value.toLocaleString('ko-KR', { maximumFractionDigits: decimals })}`;
}

// 수집본은 협력·경쟁 각각 상위 20곳을 담고 전체 업체 수는 협력 업체만 제공한다.
function relationCount(list, total) {
  const count = list?.length || 0;
  const limited = total == null ? count >= 20 : total > count;
  return (limited ? '상위 ' : '') + countText(count) + '곳';
}

function relList(list, label, withShare) {
  if (!list?.length) return '<div class="note">기록 없음</div>';
  return `<ul class="company-relation-list" aria-labelledby="${label}">${list.map((p) => {
    const note = `${p.name} · ${p.count}건${withShare && p.share != null ? ` · 지분 ${p.share}%` : ''}`;
    const name = short(p.name) || p.name;
    return `<li><a href="#company/${esc(p.bizno)}" aria-label="${esc(note)}" title="${esc(note)}"><span>${esc(name)}</span><small>${countText(p.count)}건</small></a></li>`;
  }).join('')}</ul>`;
}

function historyTable(rows) {
  // 좁은 화면의 두 줄 배치에서도 각 값의 열 머리글을 보조 기술에 전달한다.
  return `<div class="company-history-scroll" tabindex="0" role="region" aria-label="업체 참여 이력 전체 목록"><table class="rank hist" role="table">
    <thead role="rowgroup"><tr role="row"><th role="columnheader" id="historyBid" scope="col">공고 및 발주기관</th><th role="columnheader" id="historyAmount" scope="col" class="num history-amount">금액 기준</th><th role="columnheader" id="historyResult" scope="col" class="num history-result">결과</th></tr></thead><tbody role="rowgroup">
    ${rows.map((h) => {
      const role = h.rank != null ? `${h.rank}위` : esc(h.role || '');
      const source = h.won ? companyWinSource(h) : 'bid';
      const amount = source === 'contract' ? h.contractAmount : h.bidAmount;
      const basis = source === 'contract' ? '계약 지분액' : source === 'firstBid' ? '낙찰금액' : '투찰액';
      const status = h.won ? '수주' : ['유찰', '재입찰'].includes(h.status) ? h.status : '참여';
      const date = shortDay(resultDate(h));
      const meta = [date && `개찰 ${date}`, esc(h.org || ''), role];
      if (h.share > 0 && h.share <= 100) {
        if (h.share < 100 || source !== 'contract') meta.push(`지분 ${h.share}%`);
        if (h.won && source !== 'contract') meta.push('총계약액 미확인');
      }
      if (source === 'unknown' && amount > 0) meta.push('합계 제외');
      return `<tr role="row">
        <td role="cell" headers="historyBid"><a class="co" href="#results?bid=${encodeURIComponent(h.id)}">${esc(h.title)}</a><small class="company-bid-meta">${meta.filter(Boolean).join(' · ')}</small></td>
        <td role="cell" headers="historyAmount" class="num history-amount">${amount > 0 ? `<strong>${companyMoney(amount)}</strong><small>${basis}</small>` : '<small>금액 미확인</small>'}</td>
        <td role="cell" headers="historyResult" class="num history-result"><small class="company-outcome${h.won ? ' is-won' : status !== '참여' ? ' is-failed' : ''}">${status}</small></td>
      </tr>`;
    }).join('')}
  </tbody></table></div>`;
}

function npsChart(c) {
  const pts = c.nps || [];
  if (pts.length < 2) {
    const one = pts[0] ? `${countText(pts[0].cnt)}명` : c.basic?.employees ? `조달청 등록 직원 수 ${c.basic.employees}명` : '';
    return `<p class="note">${one ? esc(one) + ' · ' : ''}${pts.length ? '월별 기록 1건' : '국민연금 가입자 기록 없음'}</p>`;
  }
  const W = 360, H = 70, right = W - 9, top = 10, bottom = H - 18;
  const max = Math.max(10, ...pts.map((p) => p.cnt));
  const left = Math.max(36, countText(max).length * 9 + 7);
  const x = (i) => left + i * (right - left) / (pts.length - 1);
  const y = (v) => bottom - v / max * (bottom - top);
  const line = pts.map((p, i) => `${x(i)},${y(p.cnt)}`).join(' ');
  const first = pts[0].cnt, last = pts[pts.length - 1].cnt, diff = last - first;
  const start = pts[0].ym, end = pts[pts.length - 1].ym;
  return `<div class="company-staff-body"><div class="nps-head"><b>${countText(last)}<small>명</small></b><span>${pts.length}개월간 <strong class="${diff > 0 ? 'up' : diff < 0 ? 'down' : ''}">${diff > 0 ? '+' : ''}${countText(diff)}명</strong></span></div>
    <svg class="spark" viewBox="0 0 ${W} ${H}" role="img" aria-label="${start.slice(0, 4)}년 ${Number(start.slice(4))}월 ${first}명에서 ${end.slice(0, 4)}년 ${Number(end.slice(4))}월 ${last}명으로 변화">
      ${[max, 0].map((tick) => `<line class="gridline" x1="${left}" x2="${right}" y1="${y(tick)}" y2="${y(tick)}"/><text x="${left - 6}" y="${y(tick) + 4}" text-anchor="end">${countText(tick)}</text>`).join('')}
      <polyline points="${left},${bottom} ${line} ${right},${bottom}" class="area"/>
      <polyline points="${line}" class="line"/>
      ${pts.map((p, i) => `<circle${i === pts.length - 1 ? ' class="current"' : ''} cx="${x(i)}" cy="${y(p.cnt)}" r="${i === pts.length - 1 ? 3.5 : 2}"><title>${p.ym.slice(0, 4)}.${p.ym.slice(4)} ${p.cnt}명</title></circle>`).join('')}
      <text x="${left}" y="${H - 3}">${start.slice(2, 4)}.${start.slice(4)}</text>
      <text x="${right}" y="${H - 3}" text-anchor="end">${end.slice(2, 4)}.${end.slice(4)}</text>
    </svg></div>`;
}

function dartTable(c) {
  const ys = c.dart || [];
  if (!ys.length) return '<p class="note">확인된 DART 재무 공시가 없어요.</p>';
  const rows = ['매출액', '영업이익', '당기순이익', '자산총계', '부채총계', '자본총계'];
  const sorted = [...ys].sort((a, b) => a.year - b.year);
  return `<div class="rank-wrap"><table class="rank" aria-label="연도별 공시 재무, 단위 억 원"><thead><tr><th scope="col">항목</th>${sorted.map((y) => `<th scope="col" class="num" data-year="${esc(y.year)}">${esc(y.year)}</th>`).join('')}</tr></thead><tbody>
    ${rows.map((r) => `<tr><th scope="row">${r}</th>${sorted.map((y) => {
      const value = y[r];
      return `<td class="num${value < 0 ? ' negative' : ''}" data-year="${esc(y.year)}"${value != null ? ` title="${countText(value)}원"` : ''}>${value == null ? '–' : companyEokNumber(value)}</td>`;
    }).join('')}</tr>`).join('')}</tbody></table></div>`;
}

// ---------- 메뉴 이동 ----------
// ---------- 관계도 (우주 보기) ----------
let galaxy = null;
async function renderGalaxy() {
  const root = $('view-galaxy');
  const want = decodeURIComponent((location.hash.match(/^#galaxy\/(.+)/) || [])[1] || '');
  try {
    if (!galaxy) {
      root.innerHTML = '<div class="gx-state"><div class="v-spin"></div>별을 띄우는 중이에요</div>';
      galaxy = (async () => {
        const [c, r] = await Promise.all([load('companies'), load('results')]);
        const { openGalaxy } = await import('./galaxy.js?v=20261224-detail');
        return openGalaxy(root, { companies: c.items, results: r.items });
      })();
    }
    const g = await galaxy;
    if ($('view-galaxy').hidden) { g.pause(); return; }
    g.resume();
    if (want) g.focus(want);
  } catch (e) {
    galaxy = null;
    console.error(e);
    root.innerHTML = '<div class="gx-state"><b>관계도를 열지 못했어요</b>이 브라우저에서 3D 그래픽(WebGL)을 쓸 수 없거나 데이터가 아직 없어요.<a class="gx-cta" href="#companies">업체 목록으로</a></div>';
  }
}

// 관계도는 어두운 테마에서만 우주처럼 꾸민다. 밝은 테마에서는 다른 화면과 같은 머리줄을 쓴다.
const darkTheme = () => { const t = document.documentElement.dataset.theme; return t ? t === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches; };
function syncSpace() { document.body.classList.toggle('space', document.body.classList.contains('gx-page') && darkTheme()); }
new MutationObserver(syncSpace).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', syncSpace);

// 브라우저 탭과 방문 기록에서 어느 화면인지 알아볼 수 있게 이름을 붙인다.
const TITLES = { saved: '관심 공고', targets: '노릴 사업', forecast: '발주 예측', failed: '유찰된 사업', renew: '다시 계약할 수의계약', results: '마감·결과', companies: '업체 분석', galaxy: '업체 관계도' };
function nameTab(name) { document.title = name ? `${name} · 입찰노트` : '입찰노트 · 공공사업 공고'; }

function route() {
  const h = location.hash;
  const tab = /^#saved/.test(h) ? 'saved' : /^#renew/.test(h) ? 'renew' : /^#failed/.test(h) ? 'failed' : /^#forecast/.test(h) ? 'forecast' : /^#targets/.test(h) ? 'targets' : /^#results/.test(h) ? 'results' : /^#(?:compan|agenc)/.test(h) ? 'companies' : /^#galaxy/.test(h) ? 'galaxy' : 'open';
  for (const t of ['open', 'saved', 'targets', 'forecast', 'failed', 'renew', 'results', 'companies', 'galaxy']) $('view-' + t).hidden = t !== tab;
  document.body.classList.toggle('gx-page', tab === 'galaxy');
  nameTab(/^#agencies/.test(h) ? '기관 분석' : TITLES[tab]);
  syncSpace();
  if (tab === 'galaxy') renderGalaxy(); else galaxy?.then((g) => g.pause()).catch(() => {});
  const menu = { renew: 'forecast', failed: 'forecast', galaxy: 'companies' }[tab] || tab; // 하위 화면은 윗메뉴를 켠다
  document.querySelectorAll('.tabs [data-tab]').forEach((a) => (a.dataset.tab === menu ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')));
  if (tab === 'saved') renderSaved();
  if (tab === 'forecast') window.BidStrategy?.renderForecastView?.();
  if (tab === 'renew') import('./renew.js?v=20261224-failed').then((m) => m.renderRenew());
  if (tab === 'failed') import('./failed.js?v=20261224-come').then((m) => m.renderFailed());
  if (tab === 'targets') window.BidStrategy?.renderTargetsView?.();
  if (tab === 'results') renderResults();
  if (tab === 'companies') renderCompanies();
  if (tab === 'open') {
    showOpenRoute();
    loadOrgHistory();
    window.BidStrategy?.ensureOpenData?.();
  }
}
// 업체 이력에서 공고를 누르면 결과 화면에서 그 공고를 펼친다.
document.addEventListener('click', (e) => {
  const a = e.target.closest('[data-goto]');
  if (!a) return;
  gotoResult = a.dataset.goto;
  rs.open.add(gotoResult);
  rs.sel = gotoResult;
  if (data.results && !$('view-results').hidden) {
    resetResultFilters();
    $('rq').value = gotoResult;
    drawResults();
  }
});
// 새로 연 화면은 맨 위부터, 뒤로 가기나 '← 목록'으로 돌아온 화면은 보던 자리부터 보여 준다.
const spots = new Map();
let here = location.hash, clickedAt = 0, backLink = false;
window.addEventListener('scroll', () => { if (location.hash === here) spots.set(here, window.scrollY); }, { passive: true });
document.addEventListener('click', (e) => { clickedAt = Date.now(); backLink = !!e.target.closest?.('.company-back[href="#companies"], .company-back[href="#agencies"]'); }, true);
window.addEventListener('hashchange', () => {
  const fresh = Date.now() - clickedAt < 600 && !backLink;
  here = location.hash;
  backLink = false;
  route();
  const y = fresh ? 0 : spots.get(here) || 0;
  window.scrollTo(0, y);
  if (y) requestAnimationFrame(() => window.scrollTo(0, y));
});
route();
