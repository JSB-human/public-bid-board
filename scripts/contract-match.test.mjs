import test from 'node:test';
import assert from 'node:assert/strict';
import { leadOf, normContract, contractIndex, contractBefore, contractAfter } from './contract-match.mjs';

const raw = (o = {}) => ({ untyCntrctNo: 'U1', dcsnCntrctNo: 'R25TA0117980200', cntrctNm: '2026년 도시정보시스템 유지관리 용역', cntrctCnclsDate: '2025-12-24', cntrctCnclsMthdNm: '수의계약', totCntrctAmt: '0', thtmCntrctAmt: '200000000',
  dminsttList: '[1^3780000^경기도 성남시^지방자치단체^^^]', corpList: '[1^도급업체^공동^(주)가^갑^대한민국^60^(주)가^^1111111111],[2^주계약업체^공동^나^을^대한민국^40^나^^2222222222]',
  cntrctDtlInfoUrl: 'https://www.g2b.go.kr/link/FIUA027_01/single/?ctrtNo=R25TA01179802&ctrtChgOrd=00&prcmBsneSeCd=조070002&srchName=ctrtCrst', ...o });
const bid = { id: 'B', title: '2027년 도시정보시스템 유지관리 용역', org: '경기도 성남시', amount: 210000000 };
const at = Date.parse('2026-12-24');
const find = (o, b = {}) => contractBefore({ ...bid, ...b }, contractIndex([normContract(raw(o))].filter(Boolean)), at);

test('대표 업체를 고르고, 총액이 0이면 올해 금액을 쓴다', () => {
  assert.equal(leadOf(raw().corpList).bizno, '2222222222');
  const c = normContract(raw());
  assert.equal(c.a, 200000000);
  assert.equal(c.k, 'R25TA01179802/00/070002');
});
test('같은 기관의 앞선 계약만 직전 수행사로 본다', () => {
  assert.equal(find().b, '2222222222');
  assert.equal(find({}, { org: '경기도 수원시' }), null);
  assert.equal(find({ cntrctCnclsDate: '2026-12-20' }), null); // 이번 입찰의 결과일 수 있다
  assert.equal(find({ ntceNo: 'B' }), null);
});
test('성격이 다르거나 금액이 너무 작은 계약은 쓰지 않는다', () => {
  assert.equal(find({ cntrctNm: '2026년 도시정보시스템 유지관리 용역 감리' }), null);
  assert.equal(find({ thtmCntrctAmt: '30000000' }), null);
  assert.equal(find({ cntrctNm: '2026년 버스정보시스템 구축' }), null);
});

test('유찰 뒤 백 일 안에 같은 이름으로 맺은 계약만 그 회차의 수행사로 본다', () => {
  const k = (no, d, n, b) => ({ no, d, n, o: ['가기관'], b, w: b, m: '수의계약', a: 5e7 }), from = Date.parse('2025-12-02');
  const ix = contractIndex([k('1', '2025-11-20', '2026년 물정보시스템 유지관리', 'A'), k('2', '2025-12-29', '2026년 물정보시스템 유지관리 용역', 'B'), k('3', '2025-12-20', '2026년 물정보시스템 고도화', 'C'), k('4', '2026-05-01', '2026년 물정보시스템 유지관리', 'D')]);
  assert.equal(contractAfter('가기관', '2026년 물정보시스템 유지관리 용역(긴급)', from, ix).b, 'B');
  assert.equal(contractAfter('나기관', '2026년 물정보시스템 유지관리', from, ix), null);
});
