// 유찰된 공고의 뒷이야기(scripts/aftermath.mjs → data/after.json)를 화면 말로 바꾼다.
const lead = (r) => r?.contract?.members?.find((m) => /주계약|대표/.test(m.role || '')) || r?.contract?.members?.[0] || r?.winner || null;
const amountOf = (r) => r?.contract?.amount || r?.contract?.thisYear || r?.winner?.amount || null;
const dayOf = (r) => String(r?.openedAt || r?.deadline || '').slice(0, 10);
// 한 곳과 협의해 정하는 공고(수의시담). 여러 곳이 값을 써내는 소액수의 견적은 아니다.
const isSole = (r) => !/소액수의|2인 이상/.test(r.award || '') && (/수의시담/.test(r.award || '') || r.method === '수의계약');
// 유찰된 공고는 나라장터가 참여 수를 0으로 적는다. 사유에 '단독응찰'이라고 적혀 있으면 한 곳이 들어온 것이다(2026-12-24, 8,067건).
const ONE = /단\s*[독일동]\s*(?:응|입|투|참)|단독|단일|1\s*(?:개|곳|인|개사)|한\s*(?:곳|업체)/, NONE = /무\s*응찰|(?:응찰|투찰|입찰|참여|제출|참가)\s*(?:자|업체|사)?\s*없/;
export function turnout(r) {
  if (r.participants > 0 || (r.status !== '유찰' && r.status !== '재입찰')) return { n: r.participants ?? null, text: r.participants != null ? `${r.participants.toLocaleString('ko-KR')}곳 참여` : '' };
  const note = r.note || '';
  return ONE.test(note) ? { n: 1, text: '한 곳만 응찰' } : NONE.test(note) ? { n: 0, text: '응찰 없음' } : { n: null, text: '' };
}
export const RECENT = 60; // 이보다 오래된 유찰에 소식이 없으면 '아직'이라고 하지 않는다

// kind: sole 수의계약 / re 재공고에서 낙찰 / bid 다시 입찰해 계약 / open 다시 나와 진행 중 / wait 그 결과 대기 / fail 재공고도 유찰 / none 소식 없음. talk: 다시 나온 것이 수의시담
export function fateOf(r, after, byId, nowMs = Date.now()) {
  if (!after || r.winner || r.contract || (r.status !== '유찰' && r.status !== '재입찰')) return null;
  const a = after.items?.[r.id];
  if (a?.o) return { kind: Date.parse(String(a.t || '').replace(' ', 'T') + '+09:00') > nowMs ? 'open' : 'wait', id: a.o, date: String(a.t || '').slice(0, 10), talk: !!a.c };
  if (a && !a.r) return { kind: a.s ? 'sole' : 'bid', name: a.n, biz: a.b, date: a.d, amount: a.a || null, k: a.k || '' };
  const to = a && byId.get(a.r);
  if (!to) return { kind: 'none', recent: nowMs - Date.parse(dayOf(r)) < RECENT * 864e5 };
  const w = lead(to), base = { id: to.id, date: dayOf(to) };
  if (w) return { kind: isSole(to) ? 'sole' : 're', name: w.name, biz: w.bizno, amount: amountOf(to), ...base };
  if (to.status === '유찰' || to.status === '재입찰') return { kind: 'fail', ...base, recent: nowMs - Date.parse(base.date) < RECENT * 864e5 };
  const end = Date.parse(String(to.deadline || to.openedAt || '').replace(' ', 'T') + '+09:00');
  return { kind: end > nowMs ? 'open' : 'wait', ...base, talk: isSole(to) };
}
const TEXT = { sole: '수의계약', re: '재공고 낙찰', bid: '재입찰 계약', open: '재공고 진행 중', wait: '재공고 결과 대기', fail: '재공고도 유찰' };
export const fateText = (f) => (f ? (f.talk ? TEXT[f.kind].replace('재공고', '수의시담') : TEXT[f.kind]) || '' : '');
// 목록에서 고르는 세 갈래
export const fateGroup = (f) => (!f ? '' : f.kind === 'sole' ? 'failed-sole' : f.kind === 're' || f.kind === 'bid' ? 'failed-re' : 'failed-none');

// 같은 사업의 회차들: 앞선 유찰 → … → 낙찰이나 수의계약. 유찰·낙찰 어느 쪽을 열어도 같은 줄이 나온다.
const keyOf = (id, a) => (a.o ? `o${a.o}` : a.r ? `r${a.r}` : `c${a.b}|${a.d}|${a.k || a.n}`);
export function chainIndex(after) {
  const m = new Map();
  for (const [id, a] of Object.entries(after?.items || {})) { const k = keyOf(id, a); (m.get(k) || m.set(k, []).get(k)).push(id); }
  return m;
}
const stepOf = (x, w, nowMs) => (w ? (isSole(x) ? '수의계약' : '낙찰') : x.status === '개찰완료' ? '개찰 완료' : x.status === '유찰' || x.status === '재입찰' ? x.status
  : `${isSole(x) ? '수의시담' : '재공고'} ${Date.parse(String(x.deadline || x.openedAt || '').replace(' ', 'T') + '+09:00') > nowMs ? '진행 중' : '결과 대기'}`);
export function chainOf(r, after, index, byId, nowMs = Date.now()) {
  const a = after?.items?.[r.id], ids = new Set(index.get(a ? keyOf(r.id, a) : `r${r.id}`) || []);
  if (!ids.size) return [];
  ids.add(r.id);
  if (a?.r) ids.add(a.r);
  const rows = [...ids].map((id) => byId.get(id)).filter(Boolean).sort((x, y) => dayOf(x).localeCompare(dayOf(y)) || x.id.localeCompare(y.id))
    .map((x) => { const w = lead(x); return { id: x.id, date: dayOf(x), here: x.id === r.id, status: stepOf(x, w, nowMs), name: w?.name || '', biz: w?.bizno || '', amount: w ? amountOf(x) : null, more: w ? '' : turnout(x).text || (/진행 중$/.test(stepOf(x, w, nowMs)) ? '마감 예정' : '') }; });
  if (a?.o) { const go = Date.parse(String(a.t || '').replace(' ', 'T') + '+09:00') > nowMs; rows.push({ id: a.o, date: String(a.t || '').slice(0, 10), status: `${a.c ? '수의시담' : '재공고'} ${go ? '진행 중' : '결과 대기'}`, name: '', biz: '', amount: null, more: go ? '마감 예정' : '', bid: go }); }
  else if (a && !a.r) rows.push({ date: a.d, status: a.s ? '수의계약' : '재입찰 계약', name: a.n, biz: a.b, amount: a.a || null, k: a.k || '' });
  return rows;
}
