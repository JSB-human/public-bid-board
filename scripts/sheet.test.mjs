import test from 'node:test';
import assert from 'node:assert/strict';
import { when, sheetHtml, sheetText } from '../site/sheet.js';

const now = Date.parse('2026-12-23T16:00:00+09:00');
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
const d = { title: '<시험> 사업', org: '기관', id: 'R1', url: 'https://x', made: '12.23', company: '', verdict: { tone: 'warn', text: '확인 1가지' }, tiles: [['수주 가능성', '21%', '보통'], ['하한율', '']], groups: [{ h: '자격', rows: [['지역', '서울', 'warn'], ['빈칸', '']] }, { h: '빈 묶음', rows: [null, ['a', '']] }], good: ['가'], bad: [] };

test('날짜는 한국 시각으로 남은 날을 센다', () => {
  assert.equal(when('2026-12-29 10:00:00', now), '12.29(화) 10:00 · 6일 남음');
  assert.equal(when('2026-12-23 18:00', now), '12.23(수) 18:00 · 오늘');
  assert.equal(when('2026-12-23 15:00', now), '12.23(수) 15:00 · 지남');
  assert.equal(when('2027-01-04', now), '1.4(월) · 12일 남음');
  assert.equal(when(null, now), '');
});
test('빈 항목과 빈 묶음은 나오지 않고, 글자는 안전하게 바꾼다', () => {
  const h = sheetHtml(d, esc), t = sheetText(d);
  for (const x of [h, t]) assert.ok(!/빈칸|빈 묶음|하한율|불리한 점|undefined|null/.test(x));
  assert.ok(h.includes('&lt;시험> 사업') && !h.includes('<시험>'));
  assert.ok(t.startsWith('[참가 판단] <시험> 사업') && t.includes('- 지역: 서울 [확인]') && t.endsWith('https://x'));
});
