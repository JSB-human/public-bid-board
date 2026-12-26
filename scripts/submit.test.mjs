// 제출 준비 칸(site/submit.js)과 용어 풀이(site/terms.js) 시험
import test from 'node:test';
import assert from 'node:assert/strict';
import { PAPERS } from './submit-rules.mjs';
import { PAPER, span, dueMs, wayOf, paperKeys } from '../site/submit.js';
import { TERMS, term, awardTerm, methodTerm } from '../site/terms.js';

test('읽어 내는 서류마다 화면 이름과 준비 방법이 있다', () => {
  for (const [k] of PAPERS) { assert.ok(PAPER[k], k); assert.match(PAPER[k][1], /^(get|form|make)$/); }
  assert.deepEqual(paperKeys({ papers: [{ from: 'notice', list: [{ k: 'biz' }, { k: '모름' }] }] }), ['biz']);
});
test('날짜 표시: 같은 날이면 시간대로, 시각이 없으면 날짜만', () => {
  assert.equal(span({ to: '2027-01-06 16:00', from: '2027-01-06 10:00' }), '1.6(수) 10:00~16:00');
  assert.equal(span({ to: '2027-01-04 14:00', from: '2026-12-21 09:00' }), '1.4(월) 14:00까지');
  assert.equal(span({ to: '2027-01-18' }), '1.18(월)');
  assert.equal(dueMs({ to: '2027-01-06 16:00' }), Date.parse('2027-01-06T16:00:00+09:00'));
  assert.equal(dueMs(null), null);
});
test('무엇을 내는 방식인지', () => {
  const w = (award) => wayOf({ method: '제한경쟁', detail: { award } })[0];
  assert.equal(w('협상에의한계약-협상에 의한 낙찰자 결정'), '제안서 + 가격');
  assert.equal(w('소액수의견적-소액수의견적(2인 이상 견적 제출)'), '가격만 먼저');
  assert.equal(w('수의시담-수의시담'), '수의시담');
  assert.equal(w(undefined), '');
});
test('용어: 낙찰·계약 방법마다 풀이가 있고, 모르는 말은 그대로 둔다', () => {
  for (const a of ['협상에의한계약-x', '적격심사제-x', '소액수의견적-x', '수의시담-x', '규격가격동시입찰-x', '제한적최저가(낙찰하한율)-x']) assert.ok(TERMS[awardTerm(a)], a);
  for (const m of ['제한경쟁', '일반경쟁', '수의계약']) assert.ok(TERMS[methodTerm(m)], m);
  assert.equal(term('', '처음 보는 방식'), '처음 보는 방식');
  assert.match(term('joint', '공동수급'), /data-term="joint"/);
});
