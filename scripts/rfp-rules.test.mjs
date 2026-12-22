import test from 'node:test';
import assert from 'node:assert/strict';
import { bigFirms, companySize, jointRule, onsiteCount, pmGrade, quantScore, subcontract } from './rfp-rules.mjs';

// 문장은 실제 공고에서 옮긴 것이다.
test('기업 규모: 중·소기업·소상공인 확인서는 중기업도 된다', () => {
  for (const t of [
    '「중소기업 범위 및 확인에 관한 규정」에 따라 발급된 중·소기업·소상공인 확인서(용도 : 공공기관 입찰용)를 소지한 자.',
    '④ 직접생산확인증명서 ⑤ 중ㆍ소기업ㆍ소상공인확인서',
    '「중소기업법」제2조에 따른 중․소기업 및「소상공인 보호 및 지원에 관한 법률」 제2조에 따른 소상공인으로서',
    '제2조에 따른 중소기업자 및 『소상공인 보호 및 지원에 관한 법률』제2조에 따른 소기업 또는 소상공인으로서 「중소기업 범위 및 확인에 관한 규정」에 따라',
    '발급된 중기업·소기업·소상공인확인서를 소지한 자이어야 합니다.',
  ]) assert.equal(companySize(t), '중소기업·소상공인', t);
});
test('기업 규모: 소기업·소상공인만', () => {
  for (const t of [
    '「소상공인기본법」 제2조에 따른 소기업 또는 소상공인으로서 발급한 ‘소기업·소상공인 확인서’',
    '발급된 “소기업·소상공인 확인서(용도: 공공기관 입찰용)”를 소지한 자',
  ]) assert.equal(companySize(t), '소기업·소상공인', t);
  assert.equal(companySize('정보시스템 유지관리 용역'), null);
});
test('하도급: 분명한 금지만 불가', () => {
  for (const t of ['- 제안요청 설명회 : 없음 - 하도급 : 불허 - 차등점수제', '본 사업은 하도급을 허용하지 않는 사업으로', '공동수급 및 하도급은 불가합니다. 5. 현장설명', '본 사업은 하도급 계약을 불허함. 5. 제안서 평가'])
    assert.equal(subcontract(t), '불가', t);
});
test('하도급: 다시 하도급·승인 없는 하도급 금지, 적정성 평가는 불가가 아니다', () => {
  assert.equal(subcontract('사업금액의 100분의 50을 초과할 수 없으며, 같은 법 제3항에 따라 다시 하도급은 원칙적으로 불허함. 다만, 같은 법 제51조'), null);
  assert.equal(subcontract('하도급하려는 경우 발주기관의 사전 승인을 받아야 한다. 재하도급은 금지한다.'), '사전승인');
  assert.equal(subcontract('동의 없이 과업의 이행을 제3자에게 하도급할 수 없음'), '사전승인');
  assert.equal(subcontract('하도급 대금지급 방식의 적정성(30점) 대금지급 불가 시 0점'), null);
  assert.equal(subcontract('※ 공동수급 및 하도급 : 공동수급 불허, 하도급 허용 3. 입찰참가자격'), '가능');
});

test('대기업·중견기업 제한', () => {
  assert.deepEqual(bigFirms('지침에 따라 대기업 및 중견기업인 소프트웨어사업자는 본 입찰에 참여할 수 없으며,'), { large: true, mid: true });
  assert.deepEqual(bigFirms('대기업인 소프트웨어 사업자의 입찰 참여 제한'), { large: true, mid: false });
  assert.deepEqual(bigFirms('대기업 및 중견기업의 참여가 불가함'), { large: true, mid: true });
  assert.deepEqual(bigFirms('제48조 제3항 1호에 의거 대기업 및 중견기업인 소프트웨어사업자의 입찰 참여가 가능합니다.'), { large: false, mid: false });
});
test('공동수급: 불허와 구성 조건을 가린다', () => {
  assert.equal(jointRule('5. 공동계약 : 불가 6. 하도급'), '불가');
  assert.equal(jointRule('품질보증을 위해 공동수급 및 하도급을 허용하지 않음'), '불가');
  assert.equal(jointRule('공동수급체 중복 결성 참가 불가, 공동수급체 구성원은 대표사를 포함하여 5개사 이하로 구성하여야 하며, 구성원별 계약참여 최소 지분율은 10% 이상으로'), '5개사 이내 · 최소 10%');
  assert.equal(jointRule('공동수급체를 구성하지 못하는 불가피한 사정이 있는 경우'), null);
  assert.equal(jointRule('불가피한 사유로 공동수급체 구성 불가시 반드시 사유서를 제출할 것'), null);
  assert.equal(jointRule('공동계약을 허용하지 않는 경우(소프트웨어 사업의 분담부분'), null);
  assert.equal(jointRule('공동수급가능, 하도급 불가능'), null);
});
test('PM 등급: 빈 서식은 요건이 아니다', () => {
  assert.equal(pmGrade('사업관리자(PM) 이력사항 성 명 소 속 직 책 기술 □특급 □고급 □중급 □초급'), null);
  assert.equal(pmGrade('사업관리자(PM) 특급 명 책 임 명 고급 명 중급 명 초급 명 계'), null);
  assert.equal(pmGrade('사업총괄(PM): 고급기술자 이상 1인 응용SW 유지보수: 중급기술자 이상 2인'), '고급');
});
test('상주 인원', () => {
  assert.equal(onsiteCount('사. 상주인력 : 전문인력 1명 상주'), 1);
  assert.equal(onsiteCount('홈페이지 유지보수 상주인력(초급개발자 이상) 1명 지원'), 1);
  assert.equal(onsiteCount('비상주인력 1인 지원 및 유지관리'), null);
  assert.equal(onsiteCount('상주인력 중 1명을 보안 관리책임자로 지정'), null);
  assert.equal(onsiteCount('직무 / 투입인원 / 자격 PM / 1명 /'), null);
});
test('정량 배점 합계', () => {
  assert.equal(quantScore('- 기술능력 평가(90점) = 정량적 평가점수(20점) + 정성적 평가점수(70점)'), 20);
  assert.equal(quantScore('□ 정량적 기술능력평가 세부기준 (20점)'), 20);
  assert.equal(quantScore('정량적 평가 사업수행 일반사항 소 계 20'), 20);
  assert.equal(quantScore('2. 정량적 지표 평가기준 57'), null);
  assert.equal(quantScore('정량 경영상태 ㆍ제안업체 경영상태 ㆍ신용평가등급 5'), null);
});
