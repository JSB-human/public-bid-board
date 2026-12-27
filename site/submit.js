// 제출 준비: 공고문·제안요청서에서 읽은 '무엇을 언제까지 어떻게 내는지'를 보여 준다.
// 자료는 site/data/submit.json (scripts/submit-rules.mjs 가 만든다). 글에 없는 것은 없다고 적는다.
const E = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const KEY = 'bidPapers:v1';

// 서류 이름, 준비하는 방법(get 발급 · form 서식 · make 작성), 어디서 받거나 어떻게 쓰는지
export const PAPER = {
  applyreg: ['입찰참가자격등록증', 'get', '나라장터에서 출력해요. 입찰 전날까지 등록이 끝나 있어야 해요'],
  biz: ['사업자등록증', 'get', '사본으로 내요. 잃어버렸으면 홈택스나 세무서에서 다시 받아요'],
  bizcert: ['사업자등록증명', 'get', '홈택스에서 발급해요'],
  corp: ['법인등기사항증명서', 'get', '인터넷등기소에서 발급해요. 흔히 등기부등본이라고 불러요'],
  seal: ['인감증명서', 'get', '법인은 등기소, 개인사업자는 주민센터에서 받아요'],
  direct: ['직접생산확인증명서', 'get', '공공구매종합정보망(SMPP)에서 신청해요. 심사를 거치므로 미리 받아 두세요'],
  sme: ['중소기업·소상공인 확인서', 'get', '중소기업현황정보시스템에서 신청해요'],
  swcert: ['소프트웨어사업자 확인서', 'get', '한국소프트웨어산업협회 SW산업정보종합시스템에서 발급해요'],
  credit: ['신용평가등급 확인서', 'get', '신용평가회사에서 공공기관 제출용으로 받아요'],
  record: ['실적증명서', 'get', '예전에 일한 발주기관에 요청해요. 답을 받는 데 시간이 걸릴 수 있어요'],
  tax: ['납세증명서', 'get', '국세는 홈택스, 지방세는 위택스나 정부24에서 발급해요'],
  insure: ['4대보험 가입 확인 서류', 'get', '4대사회보험 정보연계센터에서 발급해요'],
  bondpay: ['입찰보증보험증권', 'get', '보증보험사나 가입한 공제조합에서 발급해요'],
  idcard: ['신분증', 'get', '방문하는 사람 것을 챙겨요'],
  employ: ['재직증명서', 'form', '우리 회사가 만들어 도장을 찍어요'],
  apply: ['입찰참가신청서', 'form', ''],
  bondnote: ['입찰보증금 지급각서', 'form', '보증금을 내는 대신 쓰는 약속이에요'],
  sealuse: ['사용인감계', 'form', '법인인감 대신 쓸 도장을 신고하는 서식이에요'],
  proxy: ['위임장', 'form', '대표자가 아닌 사람이 갈 때 필요해요'],
  joint: ['공동수급협정서', 'form', '다른 회사와 함께 들어갈 때만 필요해요'],
  clean: ['청렴계약 서약서', 'form', ''],
  secure: ['보안 서약서', 'form', ''],
  privacy: ['개인정보 동의서', 'form', '투입 인력마다 받아야 하는지 확인하세요'],
  subcon: ['하도급 서류', 'form', '일부를 다른 업체에 맡길 때 필요해요'],
  pledge: ['서약서·확약서', 'form', ''],
  qualp: ['정성 제안서', 'make', '심사위원이 읽고 점수를 매기는 본문이에요'],
  quantp: ['정량 제안서', 'make', '실적·인력·경영상태처럼 숫자로 점수가 정해지는 자료예요'],
  proposal: ['제안서', 'make', '어떻게 일할지 적는 본문이에요'],
  summary: ['제안요약서', 'make', '제안서를 줄여 만든 문서예요'],
  deck: ['발표자료', 'make', '제안 발표 때 써요'],
  pricebid: ['가격제안서', 'make', '나라장터에 써내는 것으로 대신하는 공고가 많아요. 원문을 확인하세요'],
  cost: ['산출내역서', 'make', '써낸 금액이 어떻게 나왔는지 적어요'],
  people: ['투입 인력 자료', 'make', '이력·경력·자격을 증빙과 함께 모아요'],
  usb: ['전자파일(USB·CD)', 'make', '낼 문서를 파일로 담아요'],
};
const GROUPS = [['make', '새로 써야 하는 문서'], ['form', '서식에 쓰고 도장 찍는 서류'], ['get', '발급받는 서류']];
const FROM = { notice: '공고문', rfp: '제안요청서' };
const DAY = 864e5, WEEK = '일월화수목금토';
const ms = (s) => Date.parse(s.replace(' ', 'T') + (s.length > 10 ? ':00+09:00' : 'T23:59:00+09:00'));

// '1.6(수) 10:00~16:00' 처럼 짧게. 시각이 없으면 날짜만
export function span(h) {
  const d = new Date(Date.parse(h.to.slice(0, 10))), day = `${d.getUTCMonth() + 1}.${d.getUTCDate()}(${WEEK[d.getUTCDay()]})`;
  const t = h.to.slice(11), f = h.from && h.from.slice(0, 10) === h.to.slice(0, 10) ? h.from.slice(11) : '';
  return f && t ? `${day} ${f}~${t}` : t ? `${day} ${t}까지` : `${day}`;
}
export const dueMs = (due) => (due?.to ? ms(due.to) : null);

let data = null, loading = null, ticks = {};
try { ticks = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch {}
export const paperKeys = (info) => (info?.papers || []).flatMap((g) => g.list.map((p) => p.k)).filter((k) => PAPER[k]);
// 준비한 서류 수: 체크한 적이 있을 때만 돌려준다
function progress(id) { const t = ticks[id]; return t?.k?.length ? { done: t.k.length, all: Math.max(t.n || 0, t.k.length) } : null; }
function saveTick(id, k, on, n) {
  const set = new Set(ticks[id]?.k || []); on ? set.add(k) : set.delete(k);
  if (set.size) ticks[id] = { k: [...set], n }; else delete ticks[id];
  try { localStorage.setItem(KEY, JSON.stringify(ticks)); return true; } catch { return false; }
}
function load() {
  return loading ||= fetch('data/submit.json', { cache: 'no-cache' }).then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); })
    .then((j) => { data = j.bids || {}; }).catch(() => { data = {}; data.failed = true; }).then(() => window.dispatchEvent(new CustomEvent('bidstrategy:update', { detail: { reason: 'submit' } })));
}

const line = (k, v, tone = '') => `<div class="sb-row ${tone}"><span>${k}</span><div>${v}</div></div>`;
// 어떻게 들어가는 사업인가: 처음 하는 사람은 제안서를 쓰는지 가격만 쓰는지부터 헷갈린다
export function wayOf(bid) {
  const a = bid.detail?.award || '', m = bid.method || '';
  if (/^수의시담/.test(a) || /시담/.test(bid.detail?.bidMethod || '')) return ['수의시담', '정해진 한 업체와 협의하는 공고예요. 안내를 받은 업체가 아니면 참여할 수 없어요.'];
  if (/^협상/.test(a)) return ['제안서 + 가격', '제안서와 가격을 모두 내야 해요. 하나라도 빠지면 무효예요.'];
  if (/^소액수의/.test(a)) return ['가격만 먼저', '견적 금액을 나라장터에 써내요. 서류는 보통 1순위가 된 업체만 내요.'];
  if (/^적격심사|^제한적최저가/.test(a)) return ['가격 먼저', '금액을 나라장터에 써내요. 가격 순서대로 서류를 심사해요.'];
  if (/^규격가격/.test(a)) return ['제안서 + 가격', '제안서로 먼저 거르고, 통과한 업체 가운데 가장 낮은 가격이 이겨요.'];
  return m ? ['', ''] : ['', ''];
}

// 서류가 많으면 폰에서는 첫 묶음만 펼친다. 사용자가 여닫은 것은 화면을 다시 그려도 그대로 둔다
const folds = new Map();
const openGroup = (id, kind, n) => folds.get(`${id}:${kind}`) ?? (n <= 8 || kind === 'make' || !!window.wide?.());

export function body(x, now) {
  if (!data) return '<p class="note">제출 서류를 불러오고 있어요.</p>';
  if (data.failed) return '<p class="note">제출 서류를 불러오지 못했어요. 새로고침해 주세요.</p>';
  const s = data[x.id], [way, wayText] = wayOf(x), sole = way === '수의시담';
  const rows = [], h = s?.how;
  if (way) rows.push(line('내는 것', `<b>${way}</b><small>${wayText}</small>`));
  if (s?.pre) rows.push(line('먼저 낼 것', `<b>참가 자격 확인 서류</b><strong class="near">${span(s.pre)}</strong><small>${{ email: '이메일로', fax: '팩스로', visit: '방문해서' }[s.pre.by] || '공고문에 적힌 방법으로'} 입찰 마감 전에 따로 내요.</small>`, 'visit'));
  if (!sole) {
    const portal = x._portal ?? null;
    if (h?.way === 'visit') {
      const bits = [h.noMail && '우편은 받지 않아요', !h.noMail && h.mail && '우편도 적혀 있어요. 도착 기한을 원문에서 확인하세요'].filter(Boolean).join(' · ');
      rows.push(line('제안서', `<b>직접 방문해서 내요</b>${h.to ? `<strong class="${ms(h.to) < now ? 'past' : ms(h.to) - now <= 3 * DAY ? 'near' : ''}">${span(h)}</strong>` : '<small>날짜는 원문에서 확인하세요</small>'}${h.place ? `<small>${E(h.place)}</small>` : ''}${bits ? `<small>${bits}</small>` : ''}${h.src ? `<q>${E(h.src)}</q>` : ''}`, 'visit'));
      if (portal && way !== '') rows.push(line('가격', `<b>나라장터에 써내요</b><strong>${window.shortDate(portal)}까지</strong>`));
    } else if (h?.way === 'mail') {
      rows.push(line('제안서', `<b>${h.post ? '이메일이나 우편으로 내요' : '이메일로 내요'}</b><small>받는 주소와 마감 시각은 공고문에서 확인하세요.${h.post ? ' 우편은 마감 전에 도착해야 해요.' : ''}</small>`, 'visit'));
      if (portal) rows.push(line('가격', `<b>나라장터에 써내요</b><strong>${window.shortDate(portal)}까지</strong>`));
    } else if (h?.way === 'online') rows.push(line('내는 곳', `<b>나라장터에 올려요</b>${portal ? `<strong>${window.shortDate(portal)}까지</strong>` : ''}<small>큰 파일은 올리는 데 시간이 걸려요. 마감 전에 여유를 두세요.</small>`));
    if (s?.show?.at || s?.show?.pm) rows.push(line('발표', `<b>${s.show.at ? span({ to: s.show.at }).replace('까지', '') : '발표가 있어요'}</b>${s.show.pm ? '<small>사업책임자(PM)가 직접 발표해야 해요.</small>' : ''}${s.show.at ? '<small>기관 사정으로 바뀔 수 있어요.</small>' : '<small>날짜는 원문에서 확인하세요.</small>'}`));
    if (s?.bond) rows.push(line('입찰보증금', s.bond === 'note' ? '<b>대부분 지급각서로 대신해요</b><small>제재를 받은 업체 등은 직접 내야 할 수 있어요.</small>' : '<b>내야 하는지 확인하세요</b><small>현금이나 보증보험증권 이야기가 공고문에 있어요.</small>', s.bond === 'pay' ? 'warn' : ''));
  }
  const tel = (s?.ask || []).map((a) => `<a href="tel:${a.t.replace(/\D/g, '')}">${E(a.t)}</a><small>${E([a.d, { contract: '입찰·계약', task: '사업 내용' }[a.w]].filter(Boolean).join(' · '))}</small>`).join('');
  if (tel) rows.push(line('물어볼 곳', `<div class="sb-tel">${tel}</div>`));

  const found = new Map(); for (const g of s?.papers || []) for (const p of g.list) if (PAPER[p.k]) found.set(p.k, { ...p, from: g.from });
  // 제안서로 뽑는 공고인데 목록에서 본문을 못 찾았으면 채워 둔다: 방식만으로도 꼭 내야 하는 것이 분명하다
  if (found.size && /^제안서/.test(way) && !found.has('proposal') && !found.has('qualp')) found.set('proposal', { k: 'proposal', t: '' });
  const have = new Set(ticks[x.id]?.k || []), all = found.size;
  const done = [...found.keys()].filter((k) => have.has(k)).length;
  const list = GROUPS.map(([kind, title]) => {
    const it = [...found.values()].filter((p) => PAPER[p.k][1] === kind); if (!it.length) return '';
    const got = it.filter((p) => have.has(p.k)).length;
    return `<details class="pg" data-pg="${kind}" ${openGroup(x.id, kind, all) ? 'open' : ''}><summary><b>${title}</b><span>${got ? `${got}/` : ''}${it.length}개</span></summary>${it.map((p) => `<div class="pp"><label><input type="checkbox" data-paper="${E(x.id)}:${p.k}" ${have.has(p.k) ? 'checked' : ''}><span><b>${PAPER[p.k][0]}</b>${/선택\s*사항/.test(p.t) ? '<small>꼭 내지 않아도 되는 선택 서류로 적혀 있어요</small>' : p.always ? '<small>맡길 일이 없어도 ‘없음’이라고 적어서 내야 해요</small>' : PAPER[p.k][2] ? `<small>${PAPER[p.k][2]}</small>` : ''}</span></label>${p.t ? `<details><summary>원문</summary><q>${E(p.t)}</q><small>${FROM[p.from]}</small></details>` : ''}</div>`).join('')}</details>`;
  }).join('');
  const papers = sole ? '' : list
    ? `<div class="sb-papers" data-all="${all}"><div class="sb-head"><b>챙길 서류</b><span data-paper-count>${done ? `${all}개 중 ${done}개 준비` : `${all}개`}</span></div>${list}
        <p class="note">첨부 문서에서 자동으로 찾은 목록이라 빠진 서류가 있을 수 있어요. 내기 전에 원문의 제출 서류와 한 번 더 맞춰 보세요.</p></div>`
    : `<p class="note">${/^가격/.test(way) ? '금액부터 써내는 방식이라 입찰할 때 낼 서류가 따로 없을 수 있어요. 1순위가 된 뒤 낼 서류를 공고문에서 미리 확인해 두세요.' : '첨부 문서에서 제출 서류 목록을 찾지 못했어요. 공고문의 제출 서류 항목을 확인하세요.'}</p>`;
  return `${rows.length ? `<div class="sb-rows">${rows.join('')}</div>` : ''}${papers}`;
}
// 진행 중 공고가 자주 요구하는 발급 서류. 서류 목록을 읽은 공고만 센다
export function needs(bids) {
  const count = new Map(); let n = 0;
  for (const s of Object.values(bids || {})) {
    if (!s?.papers) continue;
    n++;
    for (const k of new Set(paperKeys(s))) if (PAPER[k][1] === 'get') count.set(k, (count.get(k) || 0) + 1);
  }
  return { n, rows: [...count].filter(([k]) => k !== 'idcard').map(([k, c]) => ({ k, c, p: Math.round((c / n) * 100) })).sort((a, b) => b.c - a.c) };
}
// 처음 입찰하는 회사가 미리 받아 둘 서류. 공고가 뜬 뒤 시작하면 늦는 것이 있다
function needsHtml(top = 7) {
  const r = data && !data.failed ? needs(data) : null;
  if (!r || r.n < 30) return '';
  return `<section class="tg-card need-card"><div class="tg-h"><h2>미리 받아 둘 서류</h2><span>지금 공고 ${r.n}건이 요구하는 비율</span></div>
    <ul>${r.rows.slice(0, top).map((x) => `<li><div><b>${PAPER[x.k][0]}</b><small>${PAPER[x.k][2]}</small></div><i aria-hidden="true"><s style="width:${x.p}%"></s></i><strong>${x.p}%</strong></li>`).join('')}</ul>
    <p class="note">첨부 문서에서 서류 목록을 읽어 낸 공고만 셌어요. 유효기간이 있는 서류는 제출일에도 유효해야 해요.</p></section>`;
}
function section(x) {
  if (!data) load();
  return `<h3 class="psec" data-section="submit">제출 준비</h3><div class="submit-box" data-submit-box="${E(x.id)}">${body(x, Date.now())}</div>`;
}

if (typeof document !== 'undefined') {
  window.BidSubmit = { section, needsHtml, progress, span, dueMs, load, showAt: (id) => { const at = data?.[id]?.show?.at; return at ? (at.length > 10 ? at : at + ' 23:59') : null; } };
  document.addEventListener('toggle', (e) => { const g = e.target; if (g.matches?.('.pg')) folds.set(`${g.closest('[data-submit-box]').dataset.submitBox}:${g.dataset.pg}`, g.open); }, true);
  // 공고 목록이 오면 같이 받아 둔다: 상세를 열 때 기다리지 않게
  window.addEventListener('bids:ready', () => { if (!data) load(); });
  if (window.state?.loaded) load();
  document.addEventListener('change', (e) => {
    const box = e.target.closest?.('[data-paper]'); if (!box) return;
    const [id, k] = box.dataset.paper.split(':'), wrap = box.closest('.sb-papers'), n = +wrap.dataset.all;
    if (!saveTick(id, k, box.checked, n)) { box.checked = !box.checked; window.alert('이 브라우저에 저장하지 못했어요.'); return; }
    const done = wrap.querySelectorAll('[data-paper]:checked').length;
    const g = box.closest('.pg'), got = g.querySelectorAll('[data-paper]:checked').length;
    g.querySelector(':scope > summary span').textContent = `${got ? `${got}/` : ''}${g.querySelectorAll('[data-paper]').length}개`;
    wrap.querySelector('[data-paper-count]').textContent = done ? `${n}개 중 ${done}개 준비` : `${n}개`;
    window.dispatchEvent(new Event('bidpapers:change'));
  });
  window.dispatchEvent(new Event('bidsubmit:ready'));
}
