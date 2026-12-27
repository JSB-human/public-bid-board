// 제출 안내 읽기 규칙 시험. 문장은 실제 공고문의 모양을 따랐다(기관·전화는 바꿈).
import test from 'node:test';
import assert from 'node:assert/strict';
import { subPlan, paperList, papersIn, whenIn, submitWay, earlyPapers, askTels, presentAt, bidBond, submitInfo, realDue } from './submit-rules.mjs';

const near = '2027-01-14 12:00';

test('서류 이름: 한 줄에 여러 서류가 있으면 모두 읽고 겹쳐 세지 않는다', () => {
  assert.deepEqual(papersIn('사업자등록증 사본, 법인등기부등본, 사용인감계 각 1부').sort(), ['biz', 'corp', 'sealuse']);
  assert.deepEqual(papersIn('정성적 제안서 1식'), ['qualp']);
  assert.deepEqual(papersIn('사용인감계 1부'), ['sealuse']); // 인감증명서로 다시 세지 않는다
});

test('서류 목록: 제출서류 묶음만 읽고 설명·평가 기준·계약 뒤 서류는 뺀다', () => {
  const r = paperList(`1. 사업 개요
라. 제출서류
 1) 입찰참가신청서 1부
 2) 정성적평가 제안서(증빙자료 포함) 1식
 3) 정량적평가 제안서(정량평가항목이 있는 경우에 한함) 1식
 4) 법인등기부등본 1부 (개인사업자는 사업자등록증 1부)
 5) 직접생산확인증명서 1부
제안서 평가항목 및 배점기준 41
계약 체결 시 제출서류
 - 청렴계약 이행각서 1부`);
  assert.deepEqual(r.papers.map((p) => p.k).sort(), ['apply', 'corp', 'direct', 'qualp', 'quantp']);
});

test('서류 목록이 없으면 지어내지 않는다', () => {
  assert.equal(paperList('본 사업은 정보시스템을 유지보수하는 용역이다.\n제안서는 평가위원회에서 평가한다.'), null);
});

test('날짜: 뒤쪽 시각은 앞 날짜를 잇고, 점심시간과 절 번호는 읽지 않는다', () => {
  assert.deepEqual(whenIn('제출기간: 2027. 1. 12.(화) 14:00 ~ 17:00', near), ['2027-01-12 14:00', '2027-01-12 17:00']);
  assert.deepEqual(whenIn('접수 2027. 1. 4.(월) 10:00 ~ 17:00 (12:00~13:00 중식시간 제외)', near).at(-1), '2027-01-04 17:00');
  assert.deepEqual(whenIn("마감 '27. 1. 19(화), 10:00", near), ['2027-01-19 10:00']);
  assert.deepEqual(whenIn('6-1. 제출 방법', near), []);
  assert.deepEqual(whenIn('2025. 1. 12.(일) 14:00', near), []); // 마감에서 너무 먼 옛 날짜
});

const VISIT = `5. 제안서 제출
가. 참가등록 및 제안서 접수 : 2027. 1. 6.(수) 10:00 ∼ 16:00 [직접방문 등록·제출]
나. 제출장소: 가나시 다라로 61, 본관 3층 계약팀 (담당 홍길동 ☎ 032-111-2222)
다. 제출방법: 직접 접수(우편 접수 불가)
6. 가격입찰서 제출
가. 제출기간: 2027. 1. 12.(화) 10:00 ~ 2027. 1. 14.(목) 12:00 (전자입찰서)`;

test('방문 제출: 제안서 접수일을 가격 입찰 마감과 헷갈리지 않는다', () => {
  const w = submitWay(VISIT, near);
  assert.equal(w.way, 'visit');
  assert.equal(w.to, '2027-01-06 16:00');
  assert.equal(w.from, '2027-01-06 10:00');
  assert.equal(w.noMail, true);
  assert.match(w.place, /본관 3층/);
  assert.doesNotMatch(w.place, /홍길동|032/); // 담당자 이름과 전화는 장소에 싣지 않는다
});

test('온라인 제출과 과업 이야기는 방문 제출로 보지 않는다', () => {
  assert.equal(submitWay('제안서 제출방법: 나라장터(e-발주시스템)를 통한 온라인 제출', near).way, 'online');
  assert.equal(submitWay('유지보수 요원은 발주기관을 직접 방문하여 보고서를 제출한다.', near), null);
});

test('나라장터 이야기가 함께 있어도 제안서를 방문해서 내면 방문 제출이다', () => {
  const w = submitWay(`○ 공동수급협정서 제출방법: 나라장터
○ 제안서 제출 (직접제출)
▸ 개시 : 2027. 1. 11.(월) 10:00
▸ 마감 : 2027. 1. 14.(목) 11:00까지
▸ 제출장소 : 구매계약부(가나군 다라로 8, 336호)
▸ 제출방법 : 방문 제출(우편 접수 불가)`, near);
  assert.deepEqual([w.way, w.to], ['visit', '2027-01-14 11:00']);
  assert.equal(submitWay('제안서는 나라장터를 통해 접수하며 우편·이메일·직접방문 접수 불가', near).way, 'online');
});

test('이메일이나 우편으로 받는 공고', () => {
  assert.deepEqual(submitWay('제안서 전자우편 또는 우편 제출\n가격제안서 나라장터 전자입찰로 제출', near), { way: 'mail', post: true });
});

test('제안요청서의 방문 제출은 공고문이 온라인이라고 분명히 적지 않았을 때만 따른다', () => {
  const rfp = { kind: 'rfp', name: 'b', text: '다. 제출방법 : 방문 제출(※우편 및 이메일 접수 불가)\n제안서 접수' };
  assert.equal(submitInfo([{ kind: 'notice', name: 'a', text: '제안서는 e-발주시스템으로 온라인 제출' }, rfp], near).how.way, 'online');
  assert.equal(submitInfo([{ kind: 'notice', name: 'a', text: '제안서 평가는 추후 알림' }, rfp], near).how.way, 'visit');
});

test('목록 안의 입찰보증금 줄에서 목록을 끊지 않고, 제목과 같은 줄에 적힌 서류도 읽는다', () => {
  const r = paperList(`6. 입찰등록 및 제출서류
제출서류 • 입찰참가신청서 1부 서식3
② 사업자등록증
③ 법인등기부등본
④ 국세/지방세 납세증명서 각 1부
⑤ 입찰보증금 또는 보증서(입찰금액의 100분의5이상)
⑥ 실적증명서
⑦ 정성적평가 제안서 5부`).papers.map((p) => p.k);
  for (const k of ['apply', 'biz', 'corp', 'tax', 'bondpay', 'record', 'qualp']) assert.ok(r.includes(k), k);
});

test('세금완납증명서와 세금·보험을 한 줄에 적은 서류', () => {
  assert.deepEqual(papersIn('가. 세금완납증명서'), ['tax']);
  assert.deepEqual(papersIn('국세 및 지방세, 건강보험·국민연금 완납증명서 각1부').sort(), ['insure', 'tax']);
});

test('하도급 계획서: 입찰할 때 내라는 문장만 쓴다', () => {
  assert.ok(subPlan('본 사업의 일부를 하도급하려는 경우 입찰 시 및 계약체결 시 소프트웨어사업 하도급계획서를 제출하여야 함'));
  assert.equal(subPlan('하도급하려는 경우 계약체결 후 소프트웨어사업 하도급 계획서(입찰 시)를 제출하여야 함\n위와 같이 소프트웨어사업 하도급 계획서를 제출하며 지침을 지킨다'), null);
  assert.equal(subPlan('하도급 계획서의 적정성을 평가한다'), null);
  assert.equal(subPlan('제안사는 하도급 계획이 없더라도 소프트웨어사업 하도급 계획서를 반드시 제출').always, true);
  assert.equal(subPlan('하도급하려는 경우 입찰 시 하도급계획서를 제출하여야 함').always, undefined);
  assert.equal(subPlan('반드시 제안요청서의 소프트웨어사업 하도급 계획서 등\n해당 평가자료를 하도급 계획서 제출항목에 각각 제출하여 주시기 바랍니다.(하도급이\n없는 경우에도 ‘없음’으로 표시하여 반드시 제출)').always, true);
});

test('참가 자격 서류를 먼저 내는 공고', () => {
  const r = earlyPapers('□ 참가자격 확인서류 제출 안내\n○ 제출기한: 2027. 1. 13.(수) 18:00까지\n○ 제출방법: 이메일 제출', near);
  assert.deepEqual(r, { to: '2027-01-13 18:00', by: 'email' });
});

test('문의 전화: 부서와 번호만 싣고 이름·팩스·고객센터는 뺀다', () => {
  const r = askTels('입찰 문의: 정보기술계약과 홍길동 ☎ 042-111-2222, FAX 0505-333-4444\n나라장터 콜센터 문의 1588-0800');
  assert.equal(r.length, 1);
  assert.deepEqual([r[0].t, r[0].d], ['042-111-2222', '정보기술계약과']);
  assert.doesNotMatch(JSON.stringify(r), /홍길동/);
});

test('발표와 입찰보증금', () => {
  assert.equal(presentAt('제안서 평가일시: 2027/01/18 09:30', near).at, '2027-01-18 09:30');
  assert.equal(presentAt('제안서 발표는 사업책임자(PM)가 직접 하여야 한다', near).pm, true);
  assert.equal(bidBond('입찰보증금은 입찰서의 지급각서로 갈음한다'), 'note');
  assert.equal(bidBond('입찰보증금: 입찰금액의 5% 이상을 현금 또는 보증보험증권으로 납부'), 'pay');
  assert.equal(bidBond('계약보증금은 10%'), null);
});

test('재공고는 제안요청서의 옛 발표 날짜를 쓰지 않는다', () => {
  const parts = [{ kind: 'rfp', name: 'a', text: '제안서 평가일시: 2027/01/18 09:30' }];
  assert.equal(submitInfo(parts, near).show?.at, '2027-01-18 09:30');
  assert.equal(submitInfo(parts, near, { again: true }).show?.at, undefined);
});

test('실제 제출일: 나라장터 마감과 다를 때만 싣는다', () => {
  const how = { way: 'visit', to: '2027-01-06 16:00', from: '2027-01-06 10:00' };
  assert.deepEqual(realDue({ how }, { deadline: '2027-01-14 12:00', posted: '2026-12-20 10:00' }), { to: how.to, from: how.from });
  assert.equal(realDue({ how }, { deadline: '2027-01-06 16:00:00' }), null);
  assert.equal(realDue({ how }, { deadline: '2027-01-14 12:00', posted: '2027-01-08 10:00' }), null); // 공고보다 앞선 날짜
  assert.equal(realDue({ how: { way: 'online' } }, { deadline: '2027-01-14 12:00' }), null);
});
