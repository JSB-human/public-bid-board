// 관심 공고는 이 브라우저에서 관리한다. 공유 주소에는 화면과 공고번호만 넣는다.
const byId = (id) => document.getElementById(id);
let stage = '';
let displayed = [];
let noticeTimer;

function notifyUser(message) {
  const node = byId('boardNotice');
  node.textContent = message;
  node.hidden = false;
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => { node.hidden = true; }, 2600);
}

function bidHref(id, result) {
  return '#' + (result ? 'results' : 'open') + '?bid=' + encodeURIComponent(id);
}

export function shareButton(id, result = false) {
  const label = result ? '결과 링크 복사' : '공고 링크 복사';
  return `<button class="share-bid" type="button" data-share-bid="${esc(bidHref(id, result))}" aria-label="${label}" title="${label}">
    <svg width="16" height="16" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round" aria-hidden="true">
      <path d="m9 15 6-6m-4-2 2.5-2.5a4.95 4.95 0 1 1 7 7L18 14M6 10l-2.5 2.5a4.95 4.95 0 0 0 7 7L13 17"/>
    </svg>링크 복사</button>`;
}
window.shareButton = shareButton;

document.addEventListener('click', async (event) => {
  const button = event.target.closest('[data-share-bid]');
  if (!button) return;
  const url = new URL(location.pathname + button.dataset.shareBid, location.origin).href;
  try {
    await navigator.clipboard.writeText(url);
    notifyUser('링크를 복사했어요.');
  } catch {
    window.prompt('이 주소를 복사하세요.', url);
  }
});

function updateCount() {
  const count = window.BidStrategy?.savedCount() || 0;
  byId('savedCount').hidden = !count;
  byId('savedCount').textContent = countText(count);
  // 바뀐 공고가 있으면 탭 숫자 옆에 점을 찍는다
  const bs = window.BidStrategy;
  const changed = bs && window.state?.loaded ? bs.getSavedEntries().filter(([id]) => bs.savedChanges(id).length).length : 0;
  byId('savedCount').classList.toggle('has-change', changed > 0);
  byId('savedCount').title = changed ? `바뀐 공고 ${changed}건` : '';
}

// 챙긴 서류 수: 체크를 시작한 공고에만 보인다
const paperChip = (id, href, over) => { const p = !over && window.BidSubmit?.progress(id); return p ? `<a class="saved-papers" href="${href}">서류 ${p.done}/${p.all}</a>` : ''; };
function savedRow({ x, saved, archived, closed }, now) {
  const options = Object.entries(window.BidStrategy.STAGES).map(([value, entry]) =>
    `<option value="${value}" ${value === saved.stage ? 'selected' : ''}>${entry.label}</option>`
  ).join('');
  const href = bidHref(x.id, archived || closed);
  const date = (ms, label) => {
    if (ms == null) return '';
    const tone = ms < now ? 'ended' : imminent(ms, now) ? 'near' : '';
    return `<span class="${tone}">${label} ${dayKey(ms).slice(0, 4) === dayKey(now).slice(0, 4) ? '' : dayKey(ms).slice(0, 4) + '.'}${shortDate(ms)}</span>`;
  };
  const changes = archived ? [] : window.BidStrategy.savedChanges(x.id);
  return `<article class="saved-entry${changes.length ? ' changed' : ''}">
    <div class="saved-name">
      <span>${esc(x.org || x.id)}${x.amount ? ' · 추정 ' + eokS(x.amount) + ' 원' : ''}</span>
      <a href="${href}">${esc(x.title || x.id)}</a>
      ${changes.length ? `<div class="saved-changes"><b>바뀜</b>${changes.map((c) => `<span>${esc(c)}</span>`).join('')}<button type="button" data-ack-saved="${esc(x.id)}">확인했어요</button></div>` : ''}
    </div>
    <div class="saved-deadlines">
      ${closed || archived ? `<a href="${href}">${closed ? '마감·결과 확인' : '목록에서 제외 · 결과 확인'} ↗</a>` : date(x._regDeadline, '등록')}
      ${date(x._bidDeadline, x._dlWord === '방문 제출' ? '방문 제출' : '입찰') || (!archived && !closed ? '<span>입찰 마감 미정</span>' : '')}
      ${paperChip(x.id, href, closed || archived)}
    </div>
    <select aria-label="${esc(x.title || x.id)} 검토 단계" data-save-stage="${esc(x.id)}">${options}</select>
    <input class="save-memo" type="text" maxlength="200" data-save-memo="${esc(x.id)}" aria-label="${esc(x.title || x.id)} 검토 메모" placeholder="검토 메모" value="${esc(saved.memo)}">
    <button type="button" class="unsave" data-toggle-save="${esc(x.id)}" aria-label="${esc(x.title || x.id)} 관심 해제" title="관심 해제">★</button>
  </article>`;
}

export function renderSaved() {
  updateCount();
  if (byId('view-saved').hidden || !window.BidStrategy) return;
  const bs = window.BidStrategy;
  const entries = bs.getSavedEntries();
  if (entries.length && !state.loaded) {
    byId('savedCsv').disabled = true;
    byId('savedRows').innerHTML = state.loadFailed
      ? '<div class="empty">공고를 불러오지 못했어요. 저장한 메모는 그대로 있어요.<button type="button" class="mini-act">다시 불러오기</button></div>'
      : '<div class="empty">저장한 공고의 마감 일정을 확인하고 있어요.</div>';
    if (state.loadFailed) byId('savedRows').querySelector('button').onclick = () => location.reload();
    return;
  }
  byId('view-saved').classList.toggle('none', !entries.length); // 저장한 공고가 없으면 찾기 도구를 숨긴다
  const now = Date.now();
  const period = byId('savedPeriod').value;
  const terms = searchTerms(byId('savedQuery').value);
  const bids = new Map(state.items.map((x) => [x.id, x]));
  const rows = [];
  for (const [id, saved] of entries) {
    const archived = !bids.has(id);
    const x = bids.get(id) || {
      id, title: saved.title, org: saved.org, amount: saved.amount, deadline: saved.deadline,
      detail: { regDeadline: saved.regDeadline }, _bidDeadline: parseDeadline(saved.deadline),
      _regDeadline: parseDeadline(saved.regDeadline),
    };
    const closed = archived ? x._bidDeadline != null && x._bidDeadline < now : !isOpen(x, now);
    if (period === 'open' && (closed || archived) || period === 'closed' && !closed && !archived) continue;
    if (period === 'soon' && (closed || archived || !imminent(x._regDeadline, now) && !imminent(x._bidDeadline, now))) continue;
    const text = searchKey([x.title, x.org, x.id, saved.memo].join(' '));
    if (!terms.every((term) => text.includes(term))) continue;
    const nextDate = x._regDeadline >= now ? x._regDeadline : x._bidDeadline;
    rows.push({ x, saved, archived, closed, nextDate: nextDate ?? Infinity });
  }
  rows.sort((a, b) => Number(a.closed) - Number(b.closed) || (a.closed ? b.nextDate - a.nextDate : a.nextDate - b.nextDate));
  const options = [['', { label: '전체' }], ...Object.entries(bs.STAGES)];
  byId('savedStages').innerHTML = options.map(([key, item]) => {
    const n = key ? rows.filter(({saved}) => saved.stage === key).length : rows.length;
    return `<button type="button" data-stage-filter="${key}" aria-pressed="${stage === key}">${item.label} <b>${n}</b></button>`;
  }).join('');
  const changedN = rows.filter(({ x, archived }) => !archived && bs.savedChanges(x.id).length).length;
  const selected = rows.filter(({saved}) => !stage || saved.stage === stage);
  displayed = selected.map(({x}) => x);
  byId('savedCsv').disabled = !selected.length;
  const empty = entries.length
    ? '<div class="empty"><b>조건에 맞는 관심 공고가 없어요.</b><button class="mini-act" data-reset-saved>조건 초기화</button></div>'
    : '<div class="empty"><b>다시 볼 공고에 별표를 눌러 두세요.</b>마감 일정과 검토 메모를 한곳에서 볼 수 있어요.<a href="#">진행 중 공고 보기 ›</a></div>';
  byId('savedRows').innerHTML = (changedN ? `<div class="saved-changed-banner">저장한 뒤 내용이 바뀐 공고가 <b>${changedN}건</b> 있어요. 마감일·첨부를 다시 확인하세요.</div>` : '')
    + (selected.map(row => savedRow(row, now)).join('') || empty);
}

byId('savedQuery').addEventListener('input', renderSaved);
byId('savedPeriod').addEventListener('change', renderSaved);
byId('savedCsv').addEventListener('click', () => window.BidStrategy.exportCsv(displayed, '관심공고.csv'));
byId('view-saved').addEventListener('click', (event) => {
  const button = event.target.closest('[data-stage-filter], [data-reset-saved]');
  if (!button) return;
  if (button.hasAttribute('data-reset-saved')) {
    byId('savedQuery').value = '';
    byId('savedPeriod').value = '';
  }
  stage = button.dataset.stageFilter || '';
  renderSaved();
});
byId('savedRows').addEventListener('click', (event) => {
  const b = event.target.closest('[data-ack-saved]');
  if (b) { window.BidStrategy.ackSaved(b.dataset.ackSaved); renderSaved(); }
});
byId('savedRows').addEventListener('change', (event) => {
  if (event.target.matches('[data-save-memo]') && byId('savedQuery').value) renderSaved();
});
window.addEventListener('bidstrategy:update', (event) => {
  if (event.detail.reason === 'saved') renderSaved();
});
window.addEventListener('bidmemo:update', (event) => {
  const { id, memo } = event.detail;
  for (const input of document.querySelectorAll('[data-save-memo]')) {
    if (input.dataset.saveMemo === id && document.activeElement !== input) input.value = memo;
  }
});
window.addEventListener('bids:ready', renderSaved);
window.addEventListener('bidpapers:change', renderSaved);
updateCount();

// 같은 조건으로 새 공고를 다시 찾을 수 있도록 결과가 아닌 검색 조건만 보관한다.
export function bindSearchLibrary(button, { scope, query, selects, extra, apply }) {
  const key = 'bidBoardSearch:' + scope + ':v1';
  function read() {
    try {
      const list = JSON.parse(localStorage.getItem(key) || '[]');
      if (Array.isArray(list)) return list.filter(item => typeof item?.name === 'string' && item.filters && item.extra);
    } catch { /* 저장소를 읽지 못한 경우 기존 데이터를 덮어쓰지 않는다. */ }
    return null;
  }
  function syncCount() {
    const count = read()?.length;
    button.textContent = count ? '내 검색 ' + count : '검색 저장';
  }
  syncCount();
  window.addEventListener('storage', e => { if (!e.key || e.key === key) syncCount(); });
  button.addEventListener('click', () => {
    const entries = read();
    if (!entries) return notifyUser('저장한 검색 조건을 읽지 못했어요. 브라우저 저장 설정을 확인하세요.');
    const { values, labels } = extra();
    const terms = query.value.trim();
    const text = [terms, ...selects.filter(s => s.selectedIndex > 0).map(s => s.selectedOptions[0].text), ...labels].filter(Boolean).join(' · ');
    const filters = Object.fromEntries(selects.map(s => [s.id, s.value]));
    const dialog = document.createElement('dialog');
    dialog.className = 'search-library';
    dialog.setAttribute('aria-labelledby', 'searchLibraryTitle');
    dialog.innerHTML = `<div class="library-title"><h2 id="searchLibraryTitle">${scope === 'open' ? '진행 중' : '마감·결과'} · 내 검색</h2>
      <button type="button" data-close aria-label="닫기">×</button></div>
      <p>${text ? esc(text) : '목록에서 검색어나 필터를 선택한 뒤 저장할 수 있어요.'}</p>
      ${text ? '<form><input type="text" required maxlength="60" aria-label="검색 이름" placeholder="검색 이름"><button type="submit">저장</button></form>' : ''}
      <div class="library-entries"></div>
      <div class="library-message" role="status"></div>
      <small>이 브라우저에 저장되며, 선택하면 최신 수집본에서 다시 검색해요.</small>`;
    const message = dialog.querySelector('.library-message');
    dialog.querySelector('[data-close]').onclick = () => dialog.close();
    dialog.onclose = () => dialog.remove();
    dialog.onkeydown = e => e.stopPropagation();
    function persist(next) {
      try {
        localStorage.setItem(key, JSON.stringify(next));
        syncCount();
        return true;
      } catch {
        message.textContent = '저장하지 못했어요. 브라우저의 저장 공간과 권한을 확인하세요.';
        return false;
      }
    }
    const form = dialog.querySelector('form');
    if (form) {
      const input = form.querySelector('input');
      input.value = text.slice(0, 60);
      form.onsubmit = event => {
        event.preventDefault();
        const name = input.value.trim();
        const latest = read();
        if (!latest) return message.textContent = '내 검색을 다시 열어 주세요.';
        if (!name || latest.some(item => item.name === name)) {
          message.textContent = name ? '이미 저장한 이름이에요. 다른 이름을 입력하세요.' : '검색 이름을 입력하세요.';
          input.select();
          return;
        }
        if (!persist([{ name, text, terms, filters, extra: values }, ...latest])) return;
        dialog.close();
        notifyUser('검색 조건을 저장했어요.');
      };
    }
    const list = dialog.querySelector('.library-entries');
    for (const item of entries) {
      const row = document.createElement('div');
      row.innerHTML = `<button type="button" data-apply><b>${esc(item.name)}</b>${item.name !== item.text ? '<span>' + esc(item.text) + '</span>' : ''}</button>
        <button type="button" data-remove aria-label="${esc(item.name)} 검색 삭제">삭제</button>`;
      row.querySelector('[data-apply]').onclick = () => {
        const missing = selects.find(s => ![...s.options].some(o => o.value === (item.filters[s.id] ?? '')));
        if (missing) return message.textContent = '현재 수집본에 없는 조건이 포함되어 있어요.';
        if (item.extra.fitOnly && !window.BidStrategy?.hasProfile()) return message.textContent = '먼저 내 회사 조건을 설정하세요.';
        if (item.extra.savedOnly && !window.BidStrategy?.savedCount()) return message.textContent = '먼저 관심 공고를 저장하세요.';
        for (const s of selects) s.value = item.filters[s.id] ?? ''; // 저장한 뒤에 새로 생긴 조건은 '전체'
        query.value = item.terms || '';
        dialog.close();
        apply(item.extra);
      };
      row.querySelector('[data-remove]').onclick = () => {
        const latest = read();
        if (!latest || !window.confirm('“' + item.name + '” 검색 조건을 삭제할까요?')) return;
        if (persist(latest.filter(other => other.name !== item.name))) {
          row.remove();
          message.textContent = '검색 조건을 삭제했어요.';
        }
      };
      list.append(row);
    }
    document.body.append(dialog);
    dialog.showModal();
    form?.querySelector('input').select();
  });
}
