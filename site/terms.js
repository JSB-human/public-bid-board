// 입찰 용어 풀이. 화면의 용어를 누르면 짧은 뜻이 뜬다. 숫자 기준처럼 공고마다 다른 것은 적지 않는다.
export const TERMS = {
  nego: ['협상에 의한 계약', '제안서(기술)와 가격을 함께 채점해서, 점수가 높은 업체부터 협상하고 계약하는 방식이에요. 제안서를 써야 하고 발표를 하는 경우가 많아요.'],
  qual: ['적격심사', '예정가격 아래로 가장 낮게 쓴 업체부터 이행 능력을 심사해요. 기준 점수를 넘으면 그 업체가 낙찰돼요. 낙찰하한율보다 낮게 쓰면 떨어져요.'],
  small: ['소액수의견적', '금액이 작은 사업에서 여러 업체의 견적을 받아 정하는 방식이에요. 정해진 비율보다 낮지 않은 견적 가운데 가장 낮은 곳이 1순위가 돼요.'],
  sole: ['수의시담', '한 업체를 정해 놓고 가격과 조건을 협의하는 방식이에요. 보통 두 번 유찰됐거나 특별한 사정이 있을 때 써요. 안내받은 업체가 아니면 참여할 수 없어요.'],
  two: ['규격가격동시입찰', '규격(기술) 자료와 가격을 함께 받아요. 규격을 통과한 업체의 가격만 열어 보고 가장 낮은 곳을 골라요.'],
  low: ['제한적최저가', '낙찰하한율 이상으로 쓴 업체 가운데 가장 낮은 가격이 낙찰돼요.'],
  limited: ['제한경쟁', '지역·업종·실적·기업 규모처럼 정해진 조건을 갖춘 업체만 들어갈 수 있어요.'],
  open: ['일반경쟁', '기본 자격만 갖추면 누구나 들어갈 수 있어요.'],
  private: ['수의계약', '경쟁입찰을 거치지 않고 업체를 정해 맺는 계약이에요. 견적을 여러 곳에서 받는 공고도 있어요.'],
  reg: ['참가등록 마감', '나라장터에 우리 회사의 입찰참가자격 등록을 마쳐야 하는 때예요. 이미 등록한 회사는 업종과 인증서가 유효한지만 확인하면 돼요.'],
  bid: ['입찰 마감', '나라장터에 가격(입찰서)을 써내는 마지막 때예요. 1분만 늦어도 받지 않아요. 제안서를 내는 곳과 때는 따로 적혀 있을 수 있어요.'],
  opening: ['개찰', '써낸 가격을 열어 보는 일이에요. 협상 계약은 제안서 평가가 끝난 뒤에 열기도 해요.'],
  est: ['추정가격', '부가가치세를 뺀 예상 계약 금액이에요.'],
  budget: ['배정예산', '기관이 이 사업에 쓸 수 있는 돈이에요. 보통 부가가치세를 포함해요. 이보다 높게 쓰면 안 돼요.'],
  direct: ['직접생산확인', '중소기업끼리만 경쟁하는 품목에서, 일을 직접 할 능력이 있는지 확인받는 증명이에요. 공공구매종합정보망(SMPP)에서 신청해요. 입찰 전에 유효한 증명서가 있어야 해요.'],
  joint: ['공동수급', '두 곳 이상이 한 팀으로 들어가는 거예요. 함께 책임지면 공동이행, 맡은 부분만 책임지면 분담이행이라고 해요.'],
  duty: ['지역업체 공동수급', '사업이 있는 지역의 업체를 정해진 비율만큼 팀에 넣어야 해요.'],
  license: ['면허·업종', '나라장터에 등록된 우리 회사 업종에 이 코드가 있어야 들어갈 수 있어요.'],
  fail: ['유찰', '들어온 업체가 없거나 한 곳뿐이어서 입찰이 이루어지지 않은 거예요. 보통 재공고가 나와요.'],
  re: ['재공고', '유찰된 사업을 다시 낸 공고예요. 조건이나 날짜가 바뀌었을 수 있어요.'],
  floor: ['낙찰하한율', '이 비율보다 낮게 쓰면 떨어지는 선이에요. 예정가격에 곱해서 계산해요.'],
  rate: ['낙찰률', '낙찰 금액이 예정가격의 몇 퍼센트인지예요.'],
  price: ['예정가격', '기관이 계약 금액의 기준으로 정해 둔 가격이에요. 적격심사 등에서는 개찰할 때 추첨으로 정해져요.'],
  bond: ['입찰보증금', '낙찰되고도 계약하지 않을 때를 대비한 돈이에요. 지급각서로 대신하게 하는 공고가 많아요.'],
  quant: ['정량평가', '실적·인력·경영상태처럼 숫자로 정해진 표에 따라 매기는 점수예요.'],
  qualt: ['정성평가', '심사위원이 제안서와 발표를 보고 매기는 점수예요.'],
  spec: ['사전규격', '공고를 내기 전에 규격을 먼저 공개하고 의견을 받는 단계예요. 곧 공고가 나온다는 신호예요.'],
  sub: ['하도급', '맡은 일의 일부를 다른 업체에 맡기는 거예요. 미리 승인을 받아야 하는 공고가 많아요.'],
};
const AWARD = [[/^협상/, 'nego'], [/^적격심사/, 'qual'], [/^소액수의/, 'small'], [/^수의시담/, 'sole'], [/^규격가격/, 'two'], [/^제한적최저가/, 'low']];
const METHOD = [[/^제한경쟁/, 'limited'], [/^일반경쟁/, 'open'], [/^수의계약/, 'private']];
const pick = (list, v) => list.find(([re]) => re.test(v || ''))?.[1] || '';
export const awardTerm = (v) => pick(AWARD, v), methodTerm = (v) => pick(METHOD, v);
// 글자를 누를 수 있는 용어로 감싼다. html 은 이미 안전하게 만든 글자
export const term = (key, html) => (TERMS[key] ? `<button type="button" class="term" data-term="${key}" aria-label="${TERMS[key][0]} 뜻 보기">${html ?? TERMS[key][0]}</button>` : html);

let box = null, from = null;
function close(back) { if (!box || box.hidden) return; box.hidden = true; if (back) from?.focus?.(); from = null; }
function show(el) {
  const [name, text] = TERMS[el.dataset.term] || []; if (!name) return;
  if (from === el && !box.hidden) return close();
  if (!box) { box = document.createElement('div'); box.className = 'term-pop'; box.setAttribute('role', 'dialog'); box.tabIndex = -1; }
  const host = el.closest('dialog') || document.body; if (box.parentElement !== host) host.append(box);
  from = el; box.hidden = false; box.setAttribute('aria-label', name + ' 뜻');
  box.innerHTML = `<b>${name}</b><p>${text}</p><button type="button" class="linkish" data-term-all>용어 모두 보기</button>`;
  const r = el.getBoundingClientRect(), w = Math.min(320, innerWidth - 32); box.style.width = w + 'px';
  const h = box.offsetHeight, below = r.bottom + 8 + h < innerHeight - 70;
  box.style.left = Math.max(16, Math.min(r.left, innerWidth - w - 16)) + 'px';
  box.style.top = (below ? r.bottom + 8 : Math.max(12, r.top - h - 8)) + 'px';
}
let all = null;
function showAll() {
  close();
  if (!all) {
    all = document.createElement('dialog'); all.className = 'term-all'; all.setAttribute('aria-label', '입찰 용어 풀이');
    all.innerHTML = `<div class="ta-h"><b>입찰 용어 풀이</b><button type="button" data-ta-close aria-label="닫기">닫기</button></div><dl>${Object.values(TERMS).map(([n, t]) => `<div><dt>${n}</dt><dd>${t}</dd></div>`).join('')}</dl>`;
    all.addEventListener('click', (e) => { if (e.target === all || e.target.closest('[data-ta-close]')) all.close(); });
    document.body.append(all);
    addEventListener('hashchange', () => all.open && all.close());
  }
  all.showModal(); all.querySelector('dl').scrollTop = 0;
}
if (typeof document !== 'undefined') {
  window.BidTerms = { term, awardTerm, methodTerm, showAll };
  document.addEventListener('click', (e) => {
    const t = e.target.closest?.('[data-term]');
    if (t) { e.preventDefault(); e.stopPropagation(); return show(t); }
    if (e.target.closest?.('[data-term-all]')) return showAll();
    if (box && !box.contains(e.target)) close();
  }, true);
  document.addEventListener('scroll', (e) => { if (e.target !== all && !all?.contains(e.target)) close(); }, true);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && box && !box.hidden) { e.stopPropagation(); close(true); } }, true);
  window.dispatchEvent(new Event('bidterms:ready'));
}
