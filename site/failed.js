// "발주 예측 › 유찰" 화면(#failed). 자료는 scripts/failed.mjs 가 만든 data/failed.json.
import { co, esc, forecastTabs, money, num } from './renew.js?v=20261224-failed';

const DAY = 86400e3, PAGE = 60;
const ms = (s) => Date.parse(String(s || '').replace(' ', 'T') + '+09:00');
const flat = (s) => String(s || '').toLowerCase().replace(/\s+/g, '');
export const GROUPS = { soon: '곧 재공고', open: '다시 입찰 중', sole: '수의계약 예상' };

// 유찰된 지 N일째 재공고가 없을 때 그 뒤에라도 나올 확률
export const oddsAt = (odds, days) => odds.filter(([d]) => d <= Math.max(0, days)).at(-1)[1];

export function unpack(d, nowMs) {
  return d.rows.map((x) => {
    const days = Math.floor((nowMs - ms(x.at)) / DAY);
    return { ...x, days, left: x.due ? ms(x.due) - nowMs : null, odds: x.g === 'soon' ? oddsAt(d.odds, days) : null, text: flat(`${x.t}|${x.o}|${x.inc?.n || ''}|${x.id}|${x.bid || ''}`) };
  }).filter((x) => x.g !== 'open' || x.left > 0); // 수집한 뒤 마감이 지난 재공고는 뺀다
}

export function pick(rows, f) {
  const words = String(f.q || '').toLowerCase().split(/\s+/).filter(Boolean);
  const order = f.sort === 'amount' ? (a, b) => (b.a || 0) - (a.a || 0) : f.g === 'open' ? (a, b) => a.left - b.left : (a, b) => b.at.localeCompare(a.at);
  return rows.filter((x) => (!f.g || x.g === f.g) && (!f.region || (f.region === '-' ? !x.r : x.r === f.region)) && (!f.kind || x.k === f.kind)
    && (!f.none || x.n === 0) && (!f.org || x.o === f.org) && (!f.biz || x.inc?.b === f.biz) && words.every((w) => x.text.includes(w))).sort(order);
}

const came = (n) => (n == null ? '' : n > 1 ? `${n}곳 참여` : n ? '한 곳만 응찰' : '응찰한 곳 없음');
const md = (s) => `${Number(s.slice(5, 7))}월 ${Number(s.slice(8, 10))}일`;
const kinds = () => (typeof KINDS === 'undefined' ? {} : KINDS);

// 줄을 펼치면 나오는 설명: 지금 어떤 상태이고, 비슷한 유찰은 어떻게 끝났나
export function sayOf(x, d) {
  const out = [];
  if (x.g === 'soon') {
    out.push(x.days < 3 ? '처음 유찰된 공고는 거의 다 다시 나와요. 절반은 그날, 90%는 3일 안에 재공고가 떴어요.'
      : x.odds >= 50 ? `유찰된 지 ${x.days}일째라 늦은 편이에요. 이때까지 안 뜬 공고는 ${x.odds}%쯤이 나중에라도 다시 나왔어요.`
        : `유찰된 지 ${x.days}일째인데 아직이에요. 이쯤 되면 다시 나온 일이 드물어 기관에 직접 확인하는 편이 좋아요.`);
    if (d.gap) out.push(`재공고가 뜨면 보통 ${d.gap}일 뒤에 마감돼요.`);
  } else if (x.g === 'open') {
    out.push(`${md(x.due)} ${x.due.slice(11, 16)}에 마감돼요.${x.p != null ? ` 이번에도 유찰될 가능성은 ${x.p}%예요.` : ''}`);
  } else if (x.bid) out.push(`한 곳과 협의하는 수의시담이 떴어요. ${md(x.due)}에 끝나요.`);
  else {
    const s = x.n === 0 ? d.zero : x.n === 1 ? d.one : null, who = x.n === 0 ? '재공고에도 응찰한 곳이 없던' : '재공고에 한 곳만 들어온';
    if (s) out.push(`지난 1년 동안 ${who} ${num(s.n)}건 중 ${s.sole}%는 수의계약으로 끝났고, ${s.re}%는 다시 입찰에 나왔어요.${x.n === 0 ? ' 기관이 업체를 찾고 있을 수 있어요.' : ''}`);
  }
  if (x.n === 1 && x.inc && d.keep) out.push(`한 곳만 들어온 유찰은 ${d.keep.pct}%를 직전 수행사가 다시 맡았어요(지난 1년 ${num(d.keep.n)}건).`);
  return out;
}

const blank = () => ({ g: '', q: '', region: '', kind: '', sort: 'near', none: false, org: '', biz: '' });
const me = () => window.BidStrategy?.getProfile?.() || {};
let f = blank(), all = [], data = null, limit = PAGE, loading = null;
const $ = (id) => document.getElementById(id);

function frame(root) {
  root.innerHTML = `
    <div class="board-page-head sub-head"><h1>발주 예측</h1>${forecastTabs('failed')}</div>
    <p class="page-lead">최근 유찰돼 아직 맡은 업체가 없는 사업이에요. 지금 어디로 가고 있는지 나눠 모았어요.</p>
    <div class="rn-bands" id="fdBands" role="group" aria-label="지금 상태"></div>
    <div class="rn-tools">
      <div class="search"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.8-3.8"/></svg><input type="search" id="fdQ" placeholder="사업명·기관·직전 수행사 검색" aria-label="유찰된 사업 검색"></div>
      <div class="rn-picks"><select id="fdRegion" aria-label="지역"></select>
      <select id="fdKind" aria-label="분야"></select>
      <select id="fdSort" aria-label="정렬"><option value="near">가까운 때 순</option><option value="amount">금액 큰 순</option></select></div>
    </div>
    <div class="rn-bar"><span id="fdCount" aria-live="polite"></span><button type="button" class="mini-act" id="fdReset">조건 초기화</button></div>
    <div class="rn-on" id="fdOn"></div>
    <div id="fdList"></div>
    <details class="how"><summary>어떻게 나눴나요</summary><p id="fdHow"></p></details>`;
  const redraw = () => { limit = PAGE; draw(); };
  $('fdQ').addEventListener('input', (e) => { f.q = e.target.value; redraw(); });
  for (const [id, k] of [['fdRegion', 'region'], ['fdKind', 'kind'], ['fdSort', 'sort']]) $(id).addEventListener('change', (e) => { f[k] = e.target.value; redraw(); });
  root.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.group) { f.g = b.dataset.group; f.none = false; }
    else if (b.dataset.none !== undefined) f.none = !f.none;
    else if (b.dataset.mine) f.biz = f.biz === b.dataset.mine ? '' : b.dataset.mine;
    else if (b.dataset.near) f.region = f.region === b.dataset.near ? '' : b.dataset.near;
    else if (b.dataset.drop) { f[b.dataset.drop] = ''; history.replaceState(null, '', '#failed'); }
    else if (b.id === 'fdReset') { f = { ...blank(), g: f.g }; history.replaceState(null, '', '#failed'); }
    else if (b.id === 'fdMore') { limit += PAGE; draw(); return; }
    else return;
    redraw();
  });
}

function fill(id, options, value) {
  $(id).innerHTML = options.map(([v, t]) => `<option value="${esc(v)}"${v === value ? ' selected' : ''}>${esc(t)}</option>`).join('');
}
const tally = (rows, of) => [...rows.reduce((m, x) => m.set(of(x), (m.get(of(x)) || 0) + 1), new Map())].sort((a, b) => b[1] - a[1]);

function rowHtml(x) {
  const left = x.left != null && Math.max(0, Math.round((ms(x.due.slice(0, 10) + ' 00:00:00') - ms(new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10) + ' 00:00:00')) / DAY));
  const when = x.g === 'soon' ? [`${x.odds}%`, '나올 확률'] : x.g === 'open' ? [left ? `D-${left}` : '오늘', `${x.due.slice(5, 10).replace('-', '.')} 마감`] : [x.at.slice(5, 10).replace('-', '.'), '재유찰'];
  const facts = [x.g === 'sole' ? '' : `${md(x.at)} 유찰`, x.n === 0 ? `<em>${came(0)}</em>` : came(x.n), x.g === 'sole' && x.bid ? '<em>수의시담 떴어요</em>' : '', x.inc ? `직전 수행사 <strong>${esc(co(x.inc.n))}</strong>` : ''].filter(Boolean).join(' · ');
  return `<li><details class="rn-item"><summary class="rn-row">
      <span class="rn-when"><b>${when[0]}</b><small>${when[1]}</small></span>
      <span class="rn-body"><b>${esc(x.t)}</b><small>${[esc(x.o), kinds()[x.k]].filter(Boolean).join(' · ')}</small><small>${facts}</small></span>
      <span class="rn-amt"><b>${money(x.a)}</b><small>추정가격</small></span>
    </summary><div class="rn-more">
      ${sayOf(x, data).map((s) => `<p>${esc(s)}</p>`).join('')}
      <div class="rn-links">${x.bid ? `<a class="chip on" href="#?bid=${encodeURIComponent(x.bid)}">${x.g === 'open' ? '재공고 보기' : '수의시담 보기'}</a>` : ''}<a class="chip" href="#results?bid=${encodeURIComponent(x.id)}">유찰된 공고 보기</a>${x.inc?.p ? `<a class="chip" href="#company/${esc(x.inc.b)}">직전 수행사 보기</a>` : ''}</div>
    </div></details></li>`;
}

function draw() {
  const base = { ...f, g: '', none: false }, n = Object.fromEntries(Object.keys(GROUPS).map((g) => [g, pick(all, { ...base, g }).length]));
  const sub = { soon: '아직 안 떴음', open: '지금 참여 가능', sole: '재공고도 유찰' };
  $('fdBands').innerHTML = Object.entries(GROUPS).map(([g, t]) => `<button type="button" data-group="${g}" aria-pressed="${f.g === g}"><span>${t}</span><strong>${num(n[g])}건</strong><small>${sub[g]}</small></button>`).join('');
  const inGroup = all.filter((x) => x.g === f.g);
  fill('fdRegion', [['', '전체 지역'], ...tally(inGroup, (x) => x.r || '-').map(([r, c]) => [r, `${r === '-' ? '전국 기관' : r} ${num(c)}`])], f.region);
  fill('fdKind', [['', '전체 분야'], ...tally(inGroup, (x) => x.k).map(([k, c]) => [k, `${kinds()[k] || k} ${num(c)}`])], f.kind);
  if (f.region && $('fdRegion').value !== f.region) f.region = '';
  if (f.kind && $('fdKind').value !== f.kind) f.kind = '';
  $('fdSort').value = f.sort;
  if ($('fdQ').value !== f.q) $('fdQ').value = f.q;
  const none = pick(all, { ...f, none: true }).length, shown = pick(all, f), mine = me();
  const own = mine.bizno ? pick(all, { ...f, biz: mine.bizno }).length : 0, near = inGroup.some((x) => x.r === mine.region) ? mine.region : '';
  $('fdOn').innerHTML = [
    f.org ? `<button type="button" class="chip" data-drop="org" aria-pressed="true">${esc(f.org)} ✕</button>` : '',
    own || (f.biz && f.biz === mine.bizno) ? `<button type="button" class="chip" data-mine="${esc(mine.bizno)}" aria-pressed="${f.biz === mine.bizno}">우리가 하던 사업 ${num(own)}건</button>` : '',
    near ? `<button type="button" class="chip" data-near="${esc(near)}" aria-pressed="${f.region === near}">우리 지역(${esc(near)})</button>` : '',
    none || f.none ? `<button type="button" class="chip" data-none aria-pressed="${f.none}">응찰한 곳 없음 ${num(none)}건</button>` : '',
  ].join('');
  $('fdCount').textContent = `${num(shown.length)}건`;
  $('fdList').innerHTML = shown.length ? `<ul class="rn-list">${shown.slice(0, limit).map(rowHtml).join('')}</ul>
    ${shown.length > limit ? `<button type="button" class="more-rows" id="fdMore">더 보기 (남은 ${num(shown.length - limit)}건)</button>` : ''}`
    : `<div class="empty"><b>${inGroup.length ? '조건에 맞는 사업이 없어요' : '지금은 없어요'}</b>${inGroup.length ? '지역이나 분야를 넓혀 보세요.' : f.g === 'soon' ? '재공고는 대개 유찰된 날 바로 떠요. ‘다시 입찰 중’을 확인해 보세요.' : ''}</div>`;
}

export async function renderFailed() {
  const root = $('view-failed');
  if (!root.dataset.ready) { root.dataset.ready = '1'; frame(root); $('fdList').innerHTML = '<div class="empty">불러오는 중</div>'; }
  try {
    loading ??= fetch('data/failed.json', { cache: 'no-cache' }).then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); });
    data = await loading;
  } catch {
    loading = null;
    $('fdList').innerHTML = '<div class="empty"><b>유찰된 사업을 불러오지 못했어요</b>잠시 뒤 다시 열어 주세요.</div>';
    return;
  }
  all = unpack(data, Date.now());
  // #failed?g=갈래, ?org=기관 으로 넘어오면 그 조건만 켜고, 사업이 있는 첫 갈래를 연다
  const p = new URLSearchParams(location.hash.split('?')[1] || ''), g = p.get('g'), org = p.get('org') || '';
  if (GROUPS[g] || org) f = { ...blank(), g: GROUPS[g] ? g : '', org };
  f.g ||= Object.keys(GROUPS).find((k) => all.some((x) => x.g === k && (!org || x.o === org))) || 'soon';
  $('fdHow').textContent = '한 달 반 안에 유찰됐고 그 뒤 낙찰이나 계약이 확인되지 않은 사업이에요. 처음 유찰됐는데 재공고가 아직 없으면 ‘곧 재공고’, 재공고가 떠 있으면 ‘다시 입찰 중’, 재공고까지 유찰됐거나 수의시담이 떠 있으면 ‘수의계약 예상’이에요. '
    + '나올 확률은 2026년 11월 17일부터 12월 10일까지 처음 유찰된 469건이 며칠 만에 다시 떴는지 세어 구했어요. 연말에 센 값이라 다른 때는 조금 다를 수 있어요.';
  limit = PAGE;
  draw();
}
