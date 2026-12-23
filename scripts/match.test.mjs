import test from 'node:test';
import assert from 'node:assert/strict';
import { titleWords, flatTitle, matchVector, matchScore, MATCH_FEATURES, newPicks, markPicks } from '../site/match.js';
import { buildShapes, companyShape } from './match.mjs';

test('제목에서 흔한 말과 연도를 빼고 붙여 쓴 꼬리를 뗀다', () => {
  assert.deepEqual([...titleWords('2027년 홈페이지유지관리 용역')], ['홈페이지']);
  assert.deepEqual([...titleWords('2026년 서울 관광포털 통합 유지보수')], ['관광포털']);
  assert.deepEqual([...titleWords('(긴급)(협상)김해시 재해복구 시스템 견적제출 안내공고')], ['재해복구', '안내공고']);
  assert.deepEqual([...titleWords('정보시스템 통합유지관리 사업')], []);
});
test('해 온 일과 같은 기관이면 더 가깝다', () => {
  const h = [1, 2, 3].map((i) => ({ title: `홈페이지 유지관리 ${i}`, org: '가기관', amount: 1e8, won: i === 1, keywords: [] }));
  const c = companyShape('1', h, '서울', () => 2);
  assert.deepEqual(c.orgs, { 가기관: [3, 1] });
  const x = (title, org, incumbent) => matchVector(c, { flat: flatTitle(title), org, kind: 'it', amount: 1e8, incumbent });
  const w = MATCH_FEATURES.map((f) => ({ word: 1, org: 2, mine: 3 }[f] || 0));
  const near = matchScore(w, x('대표 홈페이지 구축', '가기관')), far = matchScore(w, x('드론 측량', '나기관'));
  assert.ok(near > far);
  assert.equal(x('드론 측량', '나기관', '1')[MATCH_FEATURES.indexOf('mine')], 1);
  assert.equal(x('드론 측량', '나기관')[MATCH_FEATURES.indexOf('wordNone')], 1);
});
test('기록이 적거나 1년 넘게 쉰 회사는 만들지 않는다', () => {
  const r = (n, date, b) => Array.from({ length: n }, (_, i) => ({ id: `${b}${i}`, title: '홈페이지 구축', org: '가', openedAt: `${date} 10:00:00`, bidders: [{ bizno: b }], winner: { bizno: b } }));
  const items = buildShapes([...r(5, '2026-10-01', 'a'), ...r(4, '2026-10-01', 'b'), ...r(6, '2025-01-01', 'c')], new Map(), '2026-12-01');
  assert.deepEqual(Object.keys(items), ['a']);
});
test('새로 뜬 추천만 알리고, 본 뒤에는 하루만 더 보여 준다', () => {
  const D = 86400e3, t = 100 * D;
  assert.deepEqual(newPicks(undefined, ['a'], t).unseen, []); // 처음 고른 회사
  const base = markPicks(undefined, ['a', 'b'], [], t, false);
  const n = newPicks(base, ['b', 'c'], t + D);
  assert.deepEqual(n.unseen, ['c']); // 전부터 있던 b 는 이제 추천에 들어도 새 공고가 아니다
  assert.equal(markPicks(base, ['a', 'b', 'c'], n.unseen, t + D, false), base); // 열어 보기 전에는 그대로
  const seen = markPicks(base, ['a', 'b', 'c'], n.unseen, t + D, true);
  assert.deepEqual(newPicks(seen, ['b', 'c'], t + D + 1), { unseen: [], shown: ['c'] });
  assert.deepEqual(newPicks(seen, ['b', 'c'], t + 3 * D).shown, []);
  const gone = markPicks(seen, ['b'], [], t + 3 * D, true);
  assert.deepEqual(newPicks(gone, ['c'], t + 4 * D).unseen, []); // 잠깐 빠졌다 돌아온 공고
});
