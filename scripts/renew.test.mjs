import test from 'node:test';
import assert from 'node:assert/strict';
import { buildRenew, bandOf, groupOf, isYearly } from './renew.mjs';

const now = Date.parse('2026-12-23');
const c = (no, d, n, o = {}) => ({ no, d, n, o: ['경기도 성남시'], b: '1111111111', w: '가', m: '수의계약', a: 30000000, k: `${no}/00/070003`, ...o });
test('1년 뒤가 다가온 계약만, 아직 다시 맺지 않은 것만 싣는다', () => {
  const r = buildRenew([
    c('1', '2024-12-30', '2025년 도서관 홈페이지 유지관리'), c('2', '2025-12-30', '2026년 도서관 홈페이지 유지관리'),
    c('3', '2025-12-20', '2026년 기록관리시스템 유지보수'), c('4', '2026-12-10', '2027년 기록관리시스템 유지보수'),
    c('5', '2026-06-01', '회의록 시스템 유지관리'), c('6', '2025-12-28', '버스정보시스템 유지관리', { m: '제한경쟁' }),
  ], [{ id: 'B9', deadline: '2026-12-30 10:00', before: { no: '2' } }], now);
  assert.equal(r.rows.length, 1);
  const [n, o, d, a, w, y, g, k, bid] = r.rows[0];
  assert.deepEqual([n, r.orgs[o], d, a, r.cos[w], y, g, k, bid], ['2026년 도서관 홈페이지 유지관리', ['경기도 성남시', '경기'], '2025-12-30', 30000000, ['1111111111', '가'], 2, 'web', '2', 'B9']);
});
test('금액대와 묶음을 가른다', () => {
  assert.deepEqual([bandOf(2e7), bandOf(5e7), bandOf(2e8)], ['low', 'mid', 'high']);
  assert.equal(groupOf('2026년 도서관 무인경비시스템 용역'), 'site');
  assert.equal(groupOf('2026년 회계정보시스템 유지보수'), 'sys');
  assert.deepEqual(['통합플랫폼 유지관리 감리', '회계관리시스템 구축', '연구관리시스템 데이터 이관', '회계관리시스템 유지보수', '홈페이지 구축 및 유지관리', '누리집 운영 용역'].map(isYearly), [false, false, false, true, true, true]);
});

test('화면에서 조건으로 거르고 기관별로 묶는다', async () => {
  const { unpack, pick, byOrg, contractUrl, bandOf: b2 } = await import('../site/renew.js');
  const rows = unpack(buildRenew([c('1', '2025-12-30', '2026년 홈페이지 유지관리'), c('2', '2025-12-10', '청사 무인경비시스템 유지관리', { a: 9000000 }), c('3', '2026-01-20', '회계시스템 유지보수', { o: ['한국보건의료정보원'], b: '2', w: '나' })], [], now));
  const titles = (f) => pick(rows, f, '2026-12-23').map((x) => x.title);
  assert.deepEqual(titles({}), ['2026년 홈페이지 유지관리', '회계시스템 유지보수', '청사 무인경비시스템 유지관리']); // 때가 지난 것은 뒤로
  assert.deepEqual(titles({ group: 'it', region: '-' }), ['회계시스템 유지보수']);
  assert.deepEqual(titles({ month: 'past' }), ['청사 무인경비시스템 유지관리']);
  assert.deepEqual(titles({ q: '성남 홈페이지' }), ['2026년 홈페이지 유지관리']);
  assert.deepEqual(byOrg(rows).map((g) => [g.org, g.n]), [['경기도 성남시', 2], ['한국보건의료정보원', 1]]);
  assert.match(contractUrl('R1'), /ctrtNo=R1&ctrtChgOrd=00/);
  for (const a of [0, 2.2e7, 3e7, 1.1e8, 2e8]) assert.equal(b2(a), bandOf(a));
});
