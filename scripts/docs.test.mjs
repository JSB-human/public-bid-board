// 발췌 규칙 시험.  node scripts/docs.test.mjs
import assert from 'node:assert/strict';
import { conditions, parse, deepAnalyze, floorRate, hwpParaText, blocksToText } from './docs.mjs';

// kordoc 블록 → 줄: 번호 상자 제목은 한 줄로, 칸 안 목록은 줄마다, 마크다운 표시는 걷어 낸다
const cell = (text) => ({ text, colSpan: 1, rowSpan: 1 });
const lines = blocksToText([
  { type: 'table', table: { rows: 1, cols: 3, cells: [[cell('1'), cell(''), cell('사업일반')]] } },
  { type: 'paragraph', text: 'ㅇ 사업대상 : 4종<sup>*</sup> 34식 ![image](a.png)' },
  { type: 'table', table: { rows: 1, cols: 2, cells: [[cell('플랫폼 공통 기능'), cell('· 권한관리\n· 코드 관리')]] } },
  { type: 'table', table: { rows: 1, cols: 1, cells: [[cell('글상자 첫 줄\n글상자 둘째 줄')]] } },
]).split('\n');
assert.deepEqual(lines, ['1 사업일반', 'ㅇ 사업대상 : 4종* 34식', '플랫폼 공통 기능 · 권한관리', '· 코드 관리', '글상자 첫 줄', '글상자 둘째 줄']);
assert.deepEqual(conditions('직접생산확인증명서 (정보시스템유지관리서비스-8111189901)를 소지한 업체').direct.map((x) => x.name), ['정보시스템유지관리서비스']);

// HWP 문단 레코드: 글자 + 탭(9, 8글자 자리) + 확장 제어문자(11, 8글자 자리) + 문단 끝(13)
const u16 = (...codes) => Buffer.from(Uint16Array.from(codes).buffer);
const rec = Buffer.concat([
  Buffer.from('사업', 'utf16le'), u16(9, 0, 0, 0, 0, 0, 0, 9),
  Buffer.from('범위', 'utf16le'), u16(11, 0x6c74, 0x6274, 0, 0, 0, 0, 11),
  Buffer.from('끝', 'utf16le'), u16(13),
]);
assert.equal(hwpParaText(rec), '사업 범위끝\n');

const region = (t) => conditions(t).regionReq;

// 본문에 적힌 소재지 제한
assert.deepEqual(region('입찰공고일 180일 전부터 주된 영업소 소재지가 경기도 내 업체로 입찰일까지 자격을 유지한 업체'), ['경기']);
assert.deepEqual(region('법인등기부등본상 본점소재지(개인사업자인 경우에는 사업자등록증에 기재된 사업장의 소재지)가 경상남도인 업체'), ['경남']);
assert.deepEqual(region('서울특별시 관내 업체로서 소프트웨어사업자로 등록한 자'), ['서울']);
// 지역 제한이 아닌 문구는 잡지 않는다
assert.deepEqual(region('공동수급체의 명칭, 사업소의 소재지, 대표자는 다음과 같다. 1. 명 칭 : ○○○ 2. 주사무소소재지 :'), []);
assert.deepEqual(region('분쟁이 있을 경우 관할 법원은 충청남도의 소재지를 관할하는 법원으로 한다.'), []);
assert.deepEqual(region('공동수급체 구성원 중 1인 이상은 주된 영업소 소재지가 경기도 내 업체이어야 함'), []);
assert.equal(conditions('공동수급체 구성원 중 1인 이상은 지역업체를 포함하여야 함').regionDuty, true);

// 직접생산 품목
const d = conditions('직접생산확인증명서【정보시스템개발서비스(8111159901)】및【정보시스템유지관리서비스(8111189901)】를 소지한 업체').direct;
assert.deepEqual(d.map((x) => x.name), ['정보시스템개발서비스', '정보시스템유지관리서비스']);

// 사업 범위 발췌: 목차는 건너뛰고 본문 제목 아래 내용을 가져온다
const text = [
  '목 차', '1. 사업개요 ······ 1', '3. 사업범위 ······ 2',
  '1. 사업개요', '가. 사 업 명 : 시험 사업', '나. 사업기간 : 2027. 1. 1. ~ 12. 31.',
  '2. 추진배경 및 필요성', '가. 데이터 기반 행정 수요가 늘고 있음', '나. 분석 체계 마련 필요',
  '3. 사업범위', '가. 생활인구 분석', '- 월별, 성별, 연령별 생활인구 규모', '나. 관광객 유입 분석',
  '※ 세부 내용은 협의', '조정될 수 있음', '다. 대시보드 구축',
  '4. 기대효과', '가. 행정 신뢰도 향상',
].join('\n');
const p = parse(text);
assert.deepEqual(p.scope, ['가. 생활인구 분석', '- 월별, 성별, 연령별 생활인구 규모', '나. 관광객 유입 분석', '다. 대시보드 구축']);
assert.deepEqual(p.background, ['가. 데이터 기반 행정 수요가 늘고 있음', '나. 분석 체계 마련 필요']);
assert.equal(p.period, '2027. 1. 1. ~ 12. 31.');

// 줄바꿈으로 잘린 글머리 항목은 한 줄로 붙인다
const wrapped = parse(['3. 사업범위', '- 시범 분석과제 결과 공유를 통한 확산 및', '활성화 지원', '- 교육 지원', '4. 기대효과'].join('\n'));
assert.deepEqual(wrapped.scope, ['- 시범 분석과제 결과 공유를 통한 확산 및 활성화 지원', '- 교육 지원']);

const period = (t) => conditions(t).period;
assert.equal(period('나. 사업기간 : 2027. 1. 1. ~ 2027. 12. 31. 다. 사업예산 : 1억'), '2027. 1. 1. ~ 2027. 12. 31.');
assert.equal(period('사업기간 : 2027. 1. 1. ~ 2028. 12. 31.(장기계속계약, 2년) 다. 사업예산'), '2027. 1. 1. ~ 2028. 12. 31.(장기계속계약, 2년)');
assert.equal(period('사업 기간 : 계약일 ~ 2027. 12. 31. 사업 예산'), '계약일 ~ 2027. 12. 31.');
assert.equal(period('나. 용역기간 : 착수일로부터 120일 다. 과업내용'), '착수일로부터 120일');

// 제안요청서 심층 분석 (배점·주의조건·요구사항·기술스택)
const deep = deepAnalyze([
  '<<<RFP:test.hwpx>>>',
  '- 기술능력 평가 : 90점(정량적 평가 20점, 정성적 평가 70점)',
  '* 기술능력평가점수가 배점한도의 85%미만인 응찰자는 협상대상에서 제외',
  '본 입찰은 SW사업으로 입찰가격이 예정가격의 100분의 80미만인 경우 가격점수 배점한도의 30% 적용',
  '- 제안설명회 불참업체는 정성적 평가항목을 0점 처리함.',
  '대기업인 소프트웨어사업자가 참여할 수 있는 사업금액의 하한 적용 대기업 사업자는 참여 불가',
  '중소기업·소상공인 확인서를 소지한 자. 하도급 사전승인. 하자보수기간은 검수일로부터 1년.',
  '공동수급체는 5개사 이내, 구성원별 최소지분율은 10% 이상으로 하며 상주 인력을 배치해야 함.',
  'SFR-001 지도 시각화 SFR-002 검색 SFR-001 중복 SER-001 암호화 DAR-001 적재 SHA-256 무시',
  '전자정부표준프레임워크, React, PostGIS, PostgreSQL, LLM 기반 RAG 적용',
].join('\n'));
assert.deepEqual(deep.eval, { quant: 20, qual: 70, cutoff: 85, priceFloor80: true, absent: 'zero' });
assert.equal(deep.checks.smeOnly, '중소기업·소상공인');
assert.equal(deep.checks.noLarge, true);
assert.equal(deep.checks.subcontract, '사전승인');
assert.equal(deep.checks.warranty, '1년');
assert.equal(deep.checks.onsite, true);
assert.equal(deep.checks.jointLimit, '5개사 이내 · 최소 10%');
assert.deepEqual(deep.reqs, { total: 4, groups: [['SFR', 2], ['SER', 1], ['DAR', 1]] });
assert.ok(deep.tech.includes('전자정부프레임워크') && deep.tech.includes('React') && deep.tech.includes('PostGIS') && deep.tech.includes('RAG'));

// 사업 내용: 제목 뒤 안내를 떼고 읽고, 목차·표 머리글은 건너뛴다
const scopeOf = (t) => parse('<<<RFP:제안요청서.hwp>>>\n' + t).scope;
assert.deepEqual(scopeOf('3. 사업 범위 ※ 세부내용은 ‘Ⅳ. 제안요청내용’ 참조\n○ 홈페이지 운영 및 유지관리 지원\n○ 노후 서버 교체 및 이전'), ['○ 홈페이지 운영 및 유지관리 지원', '○ 노후 서버 교체 및 이전']);
assert.deepEqual(scopeOf('2. 과업내용\n1. 시스템 유지관리 4\n2. 시스템 상시 모니터링 및 점검 5\n3. 시스템 현행화 6\nⅡ. 과업개요\n2. 과업내용\n○ 시스템 장애 조치 및 관리\n○ 기술지원을 통한 성능 최적화'), ['○ 시스템 장애 조치 및 관리', '○ 기술지원을 통한 성능 최적화']);
assert.deepEqual(scopeOf('○ 사업범위 : 지진화산정보시스템 유지관리, 운영 및 개선'), ['지진화산정보시스템 유지관리, 운영 및 개선']);

console.log('모든 시험 통과');

// 낙찰하한율
assert.equal(floorRate('예정가격 이하로서 낙찰하한율(86.745%) 이상으로 입찰한 자'), 86.745);
assert.equal(floorRate('예정가격 이하로서 예정가격 대비 88% 이상으로 견적서를 제출한 자'), 88);
assert.equal(floorRate('예정가격의 80% 미만으로 입찰하면'), null); // 소프트웨어 가격 하한 이야기
assert.equal(floorRate('낙찰하한율 87.745% … 2억원 이상은 낙찰하한율 86.745%'), null); // 어느 쪽인지 모르면 말하지 않는다
