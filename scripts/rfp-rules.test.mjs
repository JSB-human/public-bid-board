import test from 'node:test';
import assert from 'node:assert/strict';
import { bigFirms, briefingRequired, companySize, jointRule, licenseNeed, onsiteCount, pickPeriod, pmGrade, pmYears, presentationAbsent, presentMinutes, proposalPages, quantScore, regionLimit, subcontract } from './rfp-rules.mjs';
import { techTags } from './tech-tags.mjs';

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

test('상주 인원: 다른 표기', () => {
  assert.equal(onsiteCount('ㅇ 유지관리요원(상주 2명 : 상시 1명, 주3일 1명)'), 2);
  assert.equal(onsiteCount('기술인력 : 상주(센터 상주) 1명, 비상주 2명 이상'), 1);
  assert.equal(onsiteCount('○ 운영인력 5명이상 상주지원(상담원 5명이상)'), 5);
  assert.equal(onsiteCount('참여인원 상주:00명/비상주:00명'), null);
  assert.equal(onsiteCount('MHR 003 상주 인력 및 전담인력 지원 계획'), null);
});
test('본점 소재지 제한', () => {
  const r = (t) => regionLimit(t).regions;
  assert.deepEqual(r('까지 주된 영업소가 ’서울특별시‘에 소재한 업체이어야 합니다.'), ['서울']);
  assert.deepEqual(r('서류에 기재된 사업장의 소재지)를 계속 경상남도에 소재한 자.'), ['경남']);
  assert.deepEqual(r('기준으로 사업장이 수도권(서울, 경기)에 소재하는 업체'), ['서울', '경기']);
  assert.deepEqual(r('본점(개인사업자는 사업장)】가 경기도 및 서울특별시에 있는 업체(지사 투찰 불허)'), ['서울', '경기']);
  assert.deepEqual(r('업체로 주된 사무소가 서울특별시 내 소재해야하며 입찰일까지'), ['서울']);
  assert.deepEqual(r('본 사업은 서울특별시에 있는 사업장에서 수행한다. 업체는 사업장에 위치하여야 함'), []);
});
test('사업기간: 빈 서식과 잘린 값은 다시 찾는다', () => {
  assert.equal(pickPeriod('년 월 일 ~ 년 월 일 제5조', '사업기간 : 2027. 1. 1. ~ 2027. 12. 31.(12개월)'), '2027. 1. 1. ~ 2027. 12. 31.(12개월)');
  assert.equal(pickPeriod('20 년 월 일 ~ 20 년 월 일 제5조', ''), '');
  assert.equal(pickPeriod('계약체결일로부터 10개월 제6조', ''), '계약체결일로부터 10개월');
  assert.equal(pickPeriod('2027년 1월 1일 ~ 12월 31일(12개월)', ''), '2027년 1월 1일 ~ 12월 31일(12개월)');
  assert.equal(pickPeriod('계약 후 120일', ''), '계약 후 120일');
  assert.equal(pickPeriod('1.2.2.', ''), '');
  assert.equal(pickPeriod('계약일로부터 2028. 12. 31.(2년, 장기계속계약*) *「지방', ''), '계약일로부터 2028. 12. 31.(2년, 장기계속계약)');
  assert.equal(pickPeriod('효력발생일부터 2027.12.31. 까지', '사업기간 : 2027. 1. 1. ~ 2027. 6. 30.'), '효력발생일부터 2027.12.31. 까지');
});

test('발표 불참과 설명회 참석 의무', () => {
  assert.equal(presentationAbsent('제안설명회 불참업체는 가격입찰 여부와 무관하게 기술능력 평가점수의 정성적 평가항목을 0점 처리한다'), 'zero');
  assert.equal(presentationAbsent('정해진 제안 설명회에 참석하지 않은 업체는 평가 대상에서 제외한다.'), 'out');
  assert.equal(presentationAbsent('발표에 참석하지 않는 경우, 제출한 제안서만으로 기술평가 실시'), 'paper');
  assert.equal(presentationAbsent('제안서 평가에 참석한다.'), null);
  assert.equal(briefingRequired('현장설명회는 개최하지 않으며, 제안요청서로 갈음합니다.'), false);
  assert.equal(briefingRequired('제안설명회 불참하는 경우는 제안발표를 제외하고 서류만으로 평가합니다.'), false);
  assert.equal(briefingRequired('현장설명회에 참석하지 않은 업체는 입찰에 참가할 수 없음'), true);
});
test('기술 태그: 서식에 든 말은 세지 않는다', () => {
  assert.deepEqual(techTags('나. 개인정보·신상정보 목록 유출 다. 비공개 항공사진·공간정보 등 비공개 정보 유출'), []);
  assert.deepEqual(techTags('ｏ 개발프레임워크: 전자정부 표준프레임워크 ○ 프로그래밍 - C ○ - C++ ○ - Java ○ - C# ｏ 동적표현 - JSP 2.x ○ - ASP.net'), []);
  assert.deepEqual(techTags('클라우드 서비스 보안인증(CSAP)을 받은 서비스 / 상용 생성형AI 입력·전송 금지 / JAVA 시큐어코딩 가이드'), []);
  assert.deepEqual(techTags('프레임워크 전자정부 표준프레임워크 4.3(Spring Boot 2.7), 드론 촬영 영상 DB 처리'), ['전자정부프레임워크', 'Java/Spring', '드론/LiDAR']);
});

test('두 업종이 모두 필요한지', () => {
  assert.equal(licenseNeed('다음의 분야 모두를 입찰참가자격으로 등록한 자 ㉮ 소프트웨어사업자(컴퓨터관련서비스사업, 업종코드 : 1468) ㉯ 정보통신공사업(업종코드 : 0036)'), 'all');
  assert.equal(licenseNeed('정보통신공사업자(업종코드: 0036) 또는 소프트웨어사업자(컴퓨터관련 서비스 사업, 업종코드: 1468)로 입찰참가자격을 등록한 자'), 'any');
  assert.equal(licenseNeed('주요사업내용 소프트웨어사업 또는 정보통신공사업 인증기관'), null);
});
test('발표 시간은 질의응답을 뺀다', () => {
  assert.equal(presentMinutes('발표시간 : 20분(제안발표 10분, 질의응답 10분)'), 10);
  assert.equal(presentMinutes('□ 발표시간 : 40분 내외(발표 20분, 질의응답 20분)'), 20);
  assert.equal(presentMinutes('발표시간 : 총 30분(20분 발표, 10분 Q&A)'), 20);
  assert.equal(presentMinutes('- 발표시간: 제안사별 20분 이내, 질의응답 15분 이내'), 20);
  assert.equal(presentMinutes('제안서 발표: 15 분, 질의응답: 10 분'), 15);
});
test('제안서 분량', () => {
  assert.equal(proposalPages('제안서 본문 내용은 200페이지(100장) 이내로 작성'), 200);
  assert.equal(proposalPages('제안서는 200페이지(100장, 표지, 목차, 간지 등 포함) 이내로 작성'), 200);
  assert.equal(proposalPages('제안서 본문 내용은 양면인쇄기준 100장 이내로 작성 권장 - 발표 자료는 40페이지 이내'), 200);
  assert.equal(proposalPages('제안서 본문 내용은 300면(150장), 요약본은 60면(30장)'), 300);
  assert.equal(proposalPages('본문 내용(별지 제외)은 가급적 200페이지(요약본 30장) 이내로 작성'), 200);
  assert.equal(proposalPages('정성적 제안서: A4, 가급적 200매(양면 100매) 이내'), 200);
  assert.equal(proposalPages('제안서는 가급적 100페이지 이내, 발표 자료는 30쪽 이내'), 100);
  assert.equal(proposalPages('제안서의 요약서 제출이 필요한 경우 가급적 50페이지 이내로 작성'), null);
});
test('PM 경력', () => {
  assert.equal(pmYears('사업관리자(PM)는 관련분야 및 중급기술자 5년 이상, 기술자는 각 분야별 관리경력 3년 이상'), 5);
  assert.equal(pmYears('사업총괄인력(PM)은 해당 분야에서 3년 이상 업무를 수행한 자로'), 3);
  assert.equal(pmYears('ㅇ 인력은 PM을 포함하여 3명 이상으로 한다'), null);
});
