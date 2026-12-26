// 처음 들어가 볼 만한 사업: 그 기관에서 수주한 적 없는 업체도 딸 만했던 조건의 사업을 고른다. 회사를 고르지 않아도 볼 수 있다.
// 기준 20%는 지난 9개월 협상 계약 1,985건으로 골랐다(2026-12-27): 넘은 사업은 66~81%, 못 넘은 사업은 18~35%를 처음 따는 업체가 가져갔다.
// 지금 성적은 수집할 때마다 떼어 둔 최근 여섯 달로 다시 잰다(scripts/chance.mjs doorCheck → strategy.chance.door).
export const DOOR = { cut: 20, days: 5, come: 40, top: 20 };
const DAY = 864e5;

// 직전 수행사가 아닌 보통 업체가 참여했을 때의 낙찰 확률(%). x 는 공고 쪽 조건
export const openness = (x, m) => 100 / (1 + Math.exp(-[...x, ...m.typical.slice(x.length)].reduce((a, v, i) => a + v * m.w[i], 0)));

// chance(bid, ch) 는 화면에 쓰는 낙찰 확률, due·reg 는 입찰·참가등록 마감(ms)
export function doorRows({ bids = [], forecast, strategy, chance, due, reg, kindOf, me = '', now = Date.now() }) {
  const model = strategy?.chance, open = [], soon = [];
  const take = (list, bid, ch, row, weight = 1) => {
    if (!model || ch?.type !== 'nego' || (me && ch.inc === me)) return;
    const p = openness(ch.x, model);
    if (p < DOOR.cut) return;
    const w = chance(bid, ch);
    if (!w || w.blocked || w.score == null) return;
    list.push({ title: bid.title, org: bid.org, amount: bid.amount, inc: ch.incName || '', prevN: ch.prevN ?? null, chance: w.score, sort: (w.sort ?? w.score) * weight, ...row });
  };
  for (const b of bids) {
    const end = due(b), last = reg(b);
    if (end == null || end < now + DOOR.days * DAY || (last != null && last < now)) continue; // 제안서 쓸 시간이 없는 공고는 뺀다
    const st = strategy?.byBid?.[b.id];
    take(open, b, st?.ch, { id: b.id, href: `#?bid=${encodeURIComponent(b.id)}`, end, kind: kindOf(b), re: !!st?.fail?.re, regions: b.regions || [], was: st?.fail?.was?.n ?? null, come: st?.pricing?.come?.mid ?? null });
  }
  const ahead = (x, amount, row) => { if ((x.come ?? 100) >= DOOR.come) take(soon, { title: x.title, org: x.org, amount }, x.ch, { kind: x.kind, odds: x.come ?? null, ...row }, (x.come ?? 100) / 100); };
  for (const f of forecast?.items || []) if (!f.posted && !f.late) ahead(f, f.size?.v || f.lastAmount || f.avgAmount || null, { fc: f, href: `#forecast?q=${encodeURIComponent(f.title)}`, spec: !!f.prespec });
  for (const s of forecast?.specs || []) ahead(s, s.amount || null, { sp: s, href: `https://www.g2b.go.kr/link/PRVA004_02/?bfSpecRegNo=${encodeURIComponent(s.no)}`, out: true, spec: true });
  const by = (a, b) => b.sort - a.sort || (a.end || 0) - (b.end || 0);
  return { open: open.sort(by), soon: soon.sort(by) };
}

// 한 줄에 적을 까닭
export function doorWhy(x, short = (v) => v) {
  return [
    x.inc ? `지난번 ${short(x.inc)}${x.prevN ? ` · ${x.prevN}곳 참여` : ''}` : '맡던 업체가 기록에 없음',
    x.re ? '재공고' : '',
    x.regions?.length ? `${x.regions.join('·')} 업체만` : '',
    x.was === 0 ? '앞서 응찰 없음' : x.was === 1 ? '앞서 한 곳만 응찰' : x.come > 1 ? `${x.come}곳 참여 예상` : '',
    x.spec ? '사전규격 공개' : '',
    x.odds != null ? `공고될 확률 ${x.odds}%` : '',
  ].filter(Boolean);
}
// 떼어 둔 기간의 성적: 이런 조건의 사업과 나머지를 나란히 놓는다
export function doorFact(c) {
  if (!c) return '';
  const row = (name, v, on) => `<div class="${on ? 'on' : ''}"><span>${name}</span><i aria-hidden="true"><s style="width:${v}%"></s></i><b>${v}%</b></div>`;
  return `<div class="door-fact"><p>그 기관에서 수주한 기록이 없던 업체가 딴 비율</p>${row('이 목록 같은 조건', c.won, true)}${row('나머지 협상 계약', c.rest)}<small>최근 여섯 달에 낙찰자가 나온 협상 계약 ${(c.n + c.restN).toLocaleString('ko-KR')}건</small></div>`;
}
