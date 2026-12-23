// 폰에서 공고를 누르면 목록 사이에 펼치지 않고 온 화면으로 연다. 뒤로 가기로 목록 그 자리로 돌아온다.
// 여닫는 일은 원래 목록 코드(행 단추)가 하고, 여기서는 돌아가기 줄·뒤로 가기·스크롤만 맡는다.
const phone = matchMedia('(max-width: 779px)');
const ROOTS = ['view-open', 'view-forecast', 'view-results'].map((id) => document.getElementById(id)).filter(Boolean);
const OPEN = '.board-split .item.open';
const tops = new Map();
let from = null; // 상세를 연 목록의 주소

const current = () => { const m = ROOTS.find((r) => !r.hidden); return m?.querySelector(OPEN) || null; };
const idOf = (item) => item.querySelector(':scope > .row')?.dataset.id;

function closeAll() {
  for (const r of ROOTS) for (let i = 0, x; i < 50 && (x = r.querySelector(`${OPEN} > .row`)); i++) x.click();
  tops.clear();
}

function sync() {
  const item = phone.matches ? current() : null;
  document.body.classList.toggle('m-detail', !!item);
  for (const b of document.querySelectorAll('.board-split .item:not(.open) > .m-back')) b.remove(); // 줄을 다시 그리지 않는 목록에 남지 않게
  if (!item || item.querySelector(':scope > .m-back')) return;
  const title = item.querySelector('.rtitle')?.textContent || '';
  const bar = document.createElement('div');
  bar.className = 'm-back';
  bar.innerHTML = '<button type="button" aria-label="목록으로 돌아가기"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 5-7 7 7 7"/></svg>목록</button><span></span>';
  bar.lastElementChild.textContent = title;
  item.prepend(bar);
  // 별표·메모로 목록을 다시 그려도 읽던 자리를 지킨다
  item.scrollTop = tops.get(idOf(item)) || 0;
}

for (const r of ROOTS) new MutationObserver(sync).observe(r, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'hidden'] });
document.addEventListener('scroll', (e) => { if (e.target instanceof Element && e.target.matches(OPEN)) tops.set(idOf(e.target), e.target.scrollTop); }, true);
document.addEventListener('click', (e) => {
  if (!phone.matches) return;
  const now = current();
  if (now) tops.set(idOf(now), now.scrollTop);
  if (e.target.closest('.m-back button')) {
    if (history.state?.detail) history.back(); else closeAll();
    return;
  }
  // 사람이 누른 행만 방문 기록에 남긴다(closeAll 이 부른 click 은 isTrusted 가 아니다)
  if (!e.isTrusted || !e.target.closest('.board-split button.row')) return;
  setTimeout(() => {
    if (!current() || history.state?.detail) return;
    from = location.hash;
    history.pushState({ detail: 1 }, '');
    current().querySelector('.m-back button')?.focus({ preventScroll: true });
  });
}, true); // 목록이 다시 그려지면 누른 단추가 문서에서 빠지므로 그 전에 살핀다
// 상세 안의 업체 링크로 갔다가 돌아오면 상세가 그대로 있어야 하므로, 같은 목록 주소로 돌아왔을 때만 닫는다
window.addEventListener('popstate', (e) => { if (phone.matches && !e.state?.detail && (from === null || location.hash === from)) closeAll(); });
phone.addEventListener('change', sync);
if (history.state?.detail) history.replaceState(null, ''); // 새로 고치면 목록부터
sync();
