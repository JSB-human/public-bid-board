import test from 'node:test';
import assert from 'node:assert/strict';
import { specSummary } from './spec-docs.mjs';
import { companySize, contractMethod, licenseCodes, onsiteCount, scoreSplit } from './rfp-rules.mjs';

test('계약 방법: 빈 체크칸에 붙은 것은 고르지 않은 것이다', () => {
  assert.equal(contractMethod('계약방법 ■ 일반(제한)경쟁 □ 수의계약 연구기간'), null);
  assert.equal(contractMethod('ㅇ 계약방법: 수의계약(국가계약법시행령 제26조)'), '수의계약');
  assert.equal(contractMethod('□ 입찰(계약)방법 : 제한경쟁입찰(협상에 의한 계약)'), '협상에 의한 계약');
  assert.equal(contractMethod('낙찰자 선정 방법 적격심사 낙찰제'), '적격심사');
});
test('배점: 합이 100일 때만', () => {
  assert.deepEqual(scoreSplit('기술평가 90%와 가격평가 10%로 하며'), [90, 10]);
  assert.deepEqual(scoreSplit('기술평가를 90점으로 하고 가격평가를 10점으로 함'), [90, 10]);
  assert.equal(scoreSplit('기술평가 85점 이상 가격평가 10점'), null);
});
test('업종 코드', () => {
  assert.deepEqual(licenseCodes('소프트웨어사업자(컴퓨터관련서비스사업, 업종코드: 1468)와 정보통신공사업(업종코드:0036)'), ['소프트웨어사업자', '정보통신공사업']);
});
test("'중.소기업'은 소기업 전용이 아니고, '5 인력'은 5명이 아니다", () => {
  assert.equal(companySize('중.소기업 및 소상공인 확인서'), '중소기업·소상공인');
  assert.equal(onsiteCount('상주인력 근무 시간(지원인력) 5 인력 요구사항'), null);
  assert.equal(onsiteCount('상주인원 : 3명 이상'), 3);
});
test('규격서 요약: 기간 표기와 권장 경력', () => {
  const s = (t) => specSummary(`<<<RFP:과업지시서.hwp>>>\n${t}`);
  assert.equal(s('(사업기간) 2027.1.1. ~ 12.31. □ (사업예산) 3억').period, '2027.1.1. ~ 12.31.');
  assert.equal(s('□ 사업기간 : 계약 후 210일 이내 □ 사 업 비').period, '계약 후 210일 이내');
  assert.equal(s('사업기간 : 2027. 1. 1. ~ 2028. 12. 31.(24개월 : 장기계속계약)').period, '2027. 1. 1. ~ 2028. 12. 31.(24개월 : 장기계속계약)');
  assert.equal(s('이 용역의 과업기간은 착수일로부터 12개월로 하고').period, '착수일로부터 12개월');
  assert.equal(s('사업관리자(PM)는 가급적 경험이 10년 이상인 자').pmYears, undefined);
  assert.equal(s('사업관리자(PM)은 해당 경력 15년 이상으로').pmYears, 15);
});
