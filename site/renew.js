// "발주 예측 › 수의계약" 화면(#renew). 자료는 scripts/renew.mjs 가 만든 data/renew.json.
// 한 줄 = [계약명, 기관, 지난 계약일, 금액, 업체, 이어 맡은 햇수, 묶음, 계약번호, 진행 중 공고?]
const DAY = 86400e3;
const PAGE = 60;
export const GROUPS = { sys: '업무 시스템', web: '홈페이지·포털', infra: '서버·네트워크', data: '공간정보·데이터', site: '현장 장비(경비·주차·CCTV)' };
export const BANDS = { low: '2,200만 이하', mid: '2,200만~1.1억', high: '1.1억 넘음' };
export const bandOf = (a) => (!a ? '' : a <= 2.2e7 ? 'low' : a <= 1.1e8 ? 'mid' : 'high');
const flat = (s) => String(s || '').toLowerCase().replace(/\s+/g, '');

export function unpack(d) {
  return d.rows.map(([title, o, date, amount, w, years, group, key, bid], i) => {
    const [org, region, orgPage] = d.orgs[o], [biz, co, coPage] = d.cos[w];
    const due = new Date(Date.parse(date) + 365 * DAY).toISOString().slice(0, 10);
    return { i, title, org, region, orgPage, date, amount, biz, co, coPage, years, group, key, bid, due, month: due.slice(0, 7), band: bandOf(amount), text: flat(`${title}|${org}|${co}|${biz}`) };
  });
}

// 띄어쓰기로 나눈 낱말이 모두 들어 있어야 한다
export function pick(rows, f, today) {
  const words = String(f.q || '').toLowerCase().split(/\s+/).filter(Boolean);
  const out = rows.filter((x) => (!f.org || x.org === f.org) && (!f.biz || x.biz === f.biz)
    && (!f.region || (f.region === '-' ? !x.region : x.region === f.region))
    && (!f.group || (f.group === 'it' ? x.group !== 'site' : x.group === f.group))
    && (!f.band || x.band === f.band)
    && (!f.month || (f.month === 'past' ? x.due < today : x.due >= today && x.month === f.month))
    && words.every((w) => x.text.includes(w)));
  // 가까운 때부터. 때가 지난 것은 이미 끝났을 수 있어 뒤로 보낸다
  const late = (x) => (x.due < today ? 1 : 0);
  return out.sort(f.sort === 'amount' ? (a, b) => b.amount - a.amount : (a, b) => late(a) - late(b) || a.due.localeCompare(b.due) || b.amount - a.amount);
}

export function byOrg(rows) {
  const m = new Map();
  for (const x of rows) {
    const g = m.get(x.org) || m.set(x.org, { org: x.org, region: x.region, n: 0, mid: 0, due: x.due, cos: new Set() }).get(x.org);
    g.n++; g.cos.add(x.biz); if (x.band === 'mid') g.mid++; if (x.due < g.due) g.due = x.due;
  }
  return [...m.values()].sort((a, b) => b.n - a.n || a.org.localeCompare(b.org));
}

export function contractUrl(key) {
  const [no, ord = '00', div = '070003'] = String(key || '').split('/');
  return no ? `https://www.g2b.go.kr/link/FIUA027_01/single/?ctrtNo=${encodeURIComponent(no)}&ctrtChgOrd=${ord}&prcmBsneSeCd=${encodeURIComponent('조')}${div}&srchName=ctrtCrst&openUrl=Y` : '';
}

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
export const num = (n) => n.toLocaleString('ko-KR');
export const money = (a) => (!a ? '금액 없음' : a >= 1e8 ? `${(a / 1e8).toFixed(a >= 1e10 ? 0 : 1).replace('.0', '')}억` : `${num(Math.round(a / 1e4))}만`);
export const co = (s) => String(s || '').replace(/주식회사|유한회사|\(주\)|㈜|\(유\)/g, '').trim() || s;
const mon = (ym) => `${Number(ym.slice(5, 7))}월`;
const third = (d) => (Number(d.slice(8)) <= 10 ? '초' : Number(d.slice(8)) <= 20 ? '중순' : '말');

const blank = () => ({ q: '', region: '', group: 'it', band: '', month: '', sort: 'soon', view: 'work', org: '', biz: '' });
let f = blank(), all = [], data = null, limit = PAGE, shown = [], today = '', loading = null;
const $ = (id) => document.getElementById(id);
const me = () => window.BidStrategy?.getProfile?.() || {};

export const forecastTabs = (on) => `<nav class="dir-tabs" aria-label="입찰·유찰·수의계약 전환">${[['bid', 'forecast', '입찰'], ['failed', 'failed', '유찰'], ['sole', 'renew', '수의계약']].map(([k, h, t]) => `<a href="#${h}"${on === k ? ' aria-current="page"' : ''}>${t}</a>`).join('')}</nav>`;

function frame(root) {
  root.innerHTML = `
    <div class="board-page-head sub-head"><h1>발주 예측</h1>${forecastTabs('sole')}</div>
    <p class="page-lead">입찰 공고 없이 업체 한 곳과 바로 맺는 계약이에요. 지난 계약에서 1년이 되는 때가 다가온 일을 모았어요.</p>
    <div class="rn-bands" id="rnBands" role="group" aria-label="금액대"></div>
    <div class="rn-tools">
      <div class="search"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.8-3.8"/></svg><input type="search" id="rnQ" placeholder="사업명·기관·업체 검색" aria-label="수의계약 검색"></div>
      <div class="rn-picks"><select id="rnRegion" aria-label="지역"></select>
      <select id="rnGroup" aria-label="분야"></select>
      <select id="rnMonth" aria-label="다시 계약할 때"></select>
      <select id="rnSort" aria-label="정렬"><option value="soon">가까운 때 순</option><option value="amount">금액 큰 순</option></select></div>
    </div>
    <div class="rn-bar">
      <div class="seg" role="group" aria-label="묶어 보기"><button type="button" data-view="work">사업별</button><button type="button" data-view="org">기관별</button></div>
      <span id="rnCount" aria-live="polite"></span>
      <button type="button" class="mini-act" id="rnReset">조건 초기화</button>
      <button type="button" class="mini-act" id="rnCsv">CSV</button>
    </div>
    <div class="rn-on" id="rnOn"></div>
    <div id="rnList"></div>
    <details class="how"><summary>어떻게 골랐나요</summary><p id="rnHow"></p></details>`;
  const redraw = () => { limit = PAGE; draw(); };
  $('rnQ').addEventListener('input', (e) => { f.q = e.target.value; redraw(); });
  for (const [id, k] of [['rnRegion', 'region'], ['rnGroup', 'group'], ['rnMonth', 'month'], ['rnSort', 'sort']]) $(id).addEventListener('change', (e) => { f[k] = e.target.value; redraw(); });
  root.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    const d = b.dataset;
    if (d.band !== undefined) f.band = f.band === d.band ? '' : d.band;
    else if (d.view) f.view = d.view;
    else if (d.org) { f.org = d.org; f.view = 'work'; window.scrollTo(0, 0); }
    else if (d.drop) { f[d.drop] = ''; if (location.hash !== '#renew') history.replaceState(null, '', '#renew'); }
    else if (d.mine) f.biz = f.biz === d.mine ? '' : d.mine;
    else if (d.near) f.region = f.region === d.near ? '' : d.near;
    else if (b.id === 'rnReset') { f = blank(); history.replaceState(null, '', '#renew'); }
    else if (b.id === 'rnMore') { limit += PAGE; draw(); return; }
    else if (b.id === 'rnCsv') { csv(); return; }
    else return;
    redraw();
  });
}

function fill(id, options, value) {
  $(id).innerHTML = options.map(([v, t]) => `<option value="${esc(v)}"${v === value ? ' selected' : ''}>${esc(t)}</option>`).join('');
}

function rowHtml(x) {
  const c = data.check?.bands?.[x.band], late = x.due < today, url = contractUrl(x.key);
  const meta = [esc(x.org), GROUPS[x.group]].join(' · ');
  return `<li><details class="rn-item"><summary class="rn-row">
      <span class="rn-when"><b>${mon(x.month)} ${third(x.due)}</b><small>${late ? '때가 지남' : '다시 계약'}</small></span>
      <span class="rn-body"><b>${esc(x.title)}</b><small>${meta}</small><small>지금 업체 <strong>${esc(co(x.co))}</strong>${x.years > 1 ? ` · ${x.years}년째` : ''}${x.bid ? ' · <em>입찰 공고 떴어요</em>' : ''}</small></span>
      <span class="rn-amt"><b>${money(x.amount)}</b><small>지난 계약</small></span>
    </summary><div class="rn-more">
      <p>${x.date.replaceAll('-', '.')}에 계약했어요. ${late ? '1년이 지났는데 새 계약 기록이 아직 없어요. 끝난 일일 수도 있어요.' : ''}</p>
      ${c ? `<p>${BANDS[x.band]} 유지관리 계약은 이듬해에 <b>${c.again}%</b>가 다시 나왔고, 그중 <b>${c.swap}%</b>는 업체가 바뀌었어요.</p>` : ''}
      <div class="rn-links">${x.bid ? `<a class="chip on" href="#open?bid=${encodeURIComponent(x.bid)}">입찰 공고 보기</a>` : ''}${url ? `<a class="chip" href="${url}" target="_blank" rel="noopener">지난 계약 보기</a>` : ''}${x.coPage ? `<a class="chip" href="#company/${x.biz}">업체 분석</a>` : ''}${x.orgPage ? `<a class="chip" href="#agency/${encodeURIComponent(x.org)}">기관 분석</a>` : ''}<button type="button" class="chip" data-org="${esc(x.org)}">이 기관 것만</button></div>
    </div></details></li>`;
}

function draw() {
  shown = pick(all, f, today);
  const c = data.check, noBand = pick(all, { ...f, band: '' }, today), mine = me();
  $('rnBands').innerHTML = Object.entries(BANDS).map(([k, t]) => `<button type="button" data-band="${k}" aria-pressed="${f.band === k}"><span>${t}</span><strong>${num(noBand.filter((x) => x.band === k).length)}건</strong><small>${c ? `업체 교체 ${c.bands[k].swap}%` : ''}</small></button>`).join('');
  const regions = new Map();
  for (const x of pick(all, { ...f, region: '' }, today)) regions.set(x.region || '-', (regions.get(x.region || '-') || 0) + 1);
  if (f.region && !regions.has(f.region)) regions.set(f.region, 0);
  fill('rnRegion', [['', '전체 지역'], ...[...regions].sort((a, b) => (a[0] === '-') - (b[0] === '-') || b[1] - a[1]).map(([r, n]) => [r, `${r === '-' ? '전국 기관' : r} ${num(n)}`])], f.region);
  fill('rnGroup', [['it', '정보시스템 전체'], ...Object.entries(GROUPS), ['', '현장 장비까지 모두']], f.group);
  const months = [...new Set(all.filter((x) => x.due >= today).map((x) => x.month))].sort();
  fill('rnMonth', [['', '모든 시기'], ...months.map((m) => [m, `${mon(m)}에 다시 계약`]), ['past', '때가 지난 것']], f.month);
  $('rnSort').value = f.sort;
  if ($('rnQ').value !== f.q) $('rnQ').value = f.q;
  document.querySelectorAll('#view-renew [data-view]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.view === f.view));
  const near = all.some((x) => x.region === mine.region) ? mine.region : '', own = all.some((x) => x.biz === mine.bizno) ? mine.bizno : '';
  const holder = f.biz && all.find((x) => x.biz === f.biz);
  $('rnOn').innerHTML = [
    near ? `<button type="button" class="chip" data-near="${esc(near)}" aria-pressed="${f.region === near}">우리 지역(${esc(near)})</button>` : '',
    own ? `<button type="button" class="chip" data-mine="${esc(own)}" aria-pressed="${f.biz === own}">우리가 맡은 일</button>` : '',
    f.org ? `<button type="button" class="chip" data-drop="org" aria-pressed="true">${esc(f.org)} ✕</button>` : '',
    f.biz && f.biz !== own ? `<button type="button" class="chip" data-drop="biz" aria-pressed="true">${esc(holder ? co(holder.co) : f.biz)} ✕</button>` : '',
  ].join('');
  const list = $('rnList');
  if (!shown.length) {
    $('rnCount').textContent = '0건';
    list.innerHTML = '<div class="empty"><b>조건에 맞는 계약이 없어요</b>지역이나 분야를 넓혀 보세요.</div>';
    return;
  }
  const groups = f.view === 'org' ? byOrg(shown) : null, total = groups ? groups.length : shown.length;
  $('rnCount').textContent = groups ? `기관 ${num(total)}곳 · ${num(shown.length)}건` : `${num(total)}건`;
  list.innerHTML = `<ul class="rn-list">${groups ? groups.slice(0, limit).map((g) => `<li><button type="button" class="rn-row rn-org" data-org="${esc(g.org)}">
      <span class="rn-body"><b>${esc(g.org)}</b><small>${[g.region || '전국 기관', `업체 ${g.cos.size}곳`, g.mid ? `업체가 잘 바뀌는 금액대 ${g.mid}건` : ''].filter(Boolean).join(' · ')}</small></span>
      <span class="rn-amt"><b>${num(g.n)}건</b><small>모두 보기</small></span></button></li>`).join('') : shown.slice(0, limit).map(rowHtml).join('')}</ul>
    ${total > limit ? `<button type="button" class="more-rows" id="rnMore">더 보기 (남은 ${num(total - limit)}${groups ? '곳' : '건'})</button>` : ''}`;
}

function csv() {
  const cell = (v) => `"${String(v ?? '').replace(/^[=+@-]/, "'$&").replaceAll('"', '""')}"`;
  const lines = [['다시 계약할 때', '사업명', '기관', '지역', '분야', '지금 업체', '사업자번호', '이어 맡은 햇수', '지난 계약 금액', '지난 계약일', '계약 원문'],
    ...shown.map((x) => [x.due, x.title, x.org, x.region || '전국 기관', GROUPS[x.group], x.co, x.biz, x.years, x.amount || '', x.date, contractUrl(x.key)])];
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['\ufeff' + lines.map((l) => l.map(cell).join(',')).join('\r\n')], { type: 'text/csv' }));
  a.download = `다시계약할_수의계약_${today}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

export async function renderRenew() {
  const root = $('view-renew');
  today = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
  if (!root.dataset.ready) { root.dataset.ready = '1'; frame(root); $('rnList').innerHTML = '<div class="empty">불러오는 중</div>'; }
  try {
    loading ??= fetch('data/renew.json', { cache: 'no-cache' }).then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); });
    data = await loading;
  } catch {
    loading = null;
    $('rnList').innerHTML = '<div class="empty"><b>수의계약 자료를 불러오지 못했어요</b>잠시 뒤 다시 열어 주세요.</div>';
    return;
  }
  if (!all.length) {
    all = unpack(data);
    const c = data.check;
    $('rnHow').textContent = `나라장터 계약 가운데 이름에 시스템·홈페이지·유지보수 같은 말이 든 500만원 이상 수의계약에서, 해마다 되풀이되는 유지관리·운영 일만 골랐어요. ${c ? `지난 계약 ${num(c.n)}건으로 재 보니 다음 계약의 ${c.near}%가 1년째 되는 날 앞뒤 한 달 안에 나왔어요. ` : ''}이미 새로 계약한 일은 뺐어요. 기관이 그만두거나 다른 이름으로 낸 일은 가려내지 못해요. 몇 년째인지는 모아 둔 2년 남짓 안에서 센 값이에요.`;
  }
  // #renew?org=기관, ?co=사업자번호, ?q=검색어 로 넘어오면 그 조건만 켠다
  const p = new URLSearchParams(location.hash.split('?')[1] || '');
  if ([...p.keys()].length) f = { ...blank(), group: '', q: p.get('q') || '', org: p.get('org') || '', biz: p.get('co') || '' };
  limit = PAGE;
  draw();
}
