// 입찰 전략·예측 규칙 시험.  node scripts/strategy.test.mjs
import assert from 'node:assert/strict';
import { sameWork, cyclesBefore, attachAnnual, normTitle, titleSim, predictTitle, percentile, circularMeanDoy, buildStrategy, buildForecast, newSpecs, comeSamples, comeTable, comeOf, specLead, specCome, specAward, contestType, annualGroups, sameProject, titleYears, contractYears, floorOf, floorStats, failModel, failChance, isRenotice, cycleAmount, sizeTable, sizeOf, specSize, buildCompanyIndex, rivalEvidence, rivalRates } from './strategy.mjs';

// 1. 제목 정규화 및 유사도
assert.equal(normTitle('2027년 공간정보 통합플랫폼 유지관리사업(긴급)'), normTitle('2026년 공간정보 통합플랫폼 유지관리사업'));
assert.ok(titleSim('2027년 공간정보 통합플랫폼 유지관리사업', '2026년 공간정보 통합플랫폼 유지관리 사업') > 0.9);
assert.ok(titleSim('2027년 AI 챗봇 구축', '2026년 상수도 관망 GIS 고도화') < 0.25);

// 2. 분위수 & 원형 평균(12월 말 + 1월 초)
assert.equal(percentile([80, 85, 90, 95, 100], 0.5), 90);
assert.equal(percentile([80, 85, 90, 95, 100], 0.25), 85);
const decJanMean = circularMeanDoy([360, 4]);
assert.ok(decJanMean >= 360 || decJanMean <= 5, `expected near year boundary, got ${decJanMean}`);

// 3. 전략 분석: 전작 수주사(안방 경보), 투찰률 밴드, 예상 경쟁사
const bids = [{
  id: 'B-2027', title: '2027년 스마트도시 데이터허브 유지관리 용역', org: '테스트시',
  amount: 300000000, deadline: '2026-12-28 10:00:00', method: '제한경쟁',
  detail: { award: '협상에의한계약-SW사업', category: ['운영 및 유지관리'], techRate: 90, priceRate: 10 },
}];
const results = [
  { id: 'R-2026', title: '2026년 스마트도시 데이터허브 유지관리 용역', org: '테스트시', amount: 290000000, openedAt: '2025-12-20 11:00:00', award: '협상에의한계약', category: ['운영 및 유지관리'], status: '개찰완료', participants: 4, winner: { bizno: '1111111111', name: '에이아이(주)', amount: 260000000, rate: 89.5 }, bidders: [{ bizno: '1111111111', name: '에이아이(주)', rate: 89.5 }, { bizno: '2222222222', name: '비데이터(주)', rate: 91.2 }] },
  { id: 'R-2025', title: '2025년 스마트도시 데이터허브 유지관리 용역', org: '테스트시', amount: 280000000, openedAt: '2024-12-18 11:00:00', award: '협상에의한계약', category: ['운영 및 유지관리'], status: '개찰완료', participants: 3, winner: { bizno: '1111111111', name: '에이아이(주)', amount: 250000000, rate: 88.0 }, bidders: [{ bizno: '1111111111', name: '에이아이(주)', rate: 88.0 }] },
  { id: 'R-2024', title: '2024년 교통정보 고도화 용역', org: '테스트시', amount: 310000000, openedAt: '2024-06-10 11:00:00', award: '협상에의한계약', category: ['운영 및 유지관리'], status: '개찰완료', participants: 5, winner: { bizno: '2222222222', name: '비데이터(주)', amount: 285000000, rate: 92.0 }, bidders: [{ bizno: '2222222222', name: '비데이터(주)', rate: 92.0 }] },
];
const companies = [
  { bizno: '1111111111', name: '에이아이(주)', basic: { region: '서울특별시 강남구', employees: 42 }, stats: { bids: 10, wins: 6, wonAmount: 1500000000 }, partners: [{ bizno: '2222222222', count: 1 }], history: [{ title: 'AI 데이터허브', org: '테스트시', won: true, share: 60 }] },
  { bizno: '2222222222', name: '비데이터(주)', basic: { region: '경기도 성남시', employees: 25 }, stats: { bids: 8, wins: 3, wonAmount: 800000000 }, partners: [], history: [{ title: '교통정보 고도화', org: '테스트시', won: true, share: 100 }] },
];

const strat = buildStrategy(bids, results, companies);
const s = strat.byBid['B-2027'];
assert.equal(s.incumbent.bizno, '1111111111');
assert.equal(s.incumbent.type, 'prev');
assert.equal(s.pricing.n, 3);
assert.equal(s.pricing.median, 89.5);
assert.equal(s.pricing.swFloor80, true);
assert.equal(s.rivals[0].bizno, '1111111111');
assert.equal(s.rivals[0].times, 2);
assert.equal(s.rivals[0].won, 2);
assert.ok(s.rivals[0].p > s.rivals[1].p, '비슷한 사업을 땄던 업체가 참여만 한 업체보다 확률이 높다');
// 비슷한 사업에 나온 적 없는 업체는 이 기관에 이력이 있어도 후보가 아니다
assert.equal(rivalEvidence('2027년 교통정보 고도화 용역', results.slice(0, 2)).size, 0);
// 참여율은 그 개찰 '전' 이력으로만 센다: R-2026 개찰 시점에 후보는 에이아이 하나, 실제로 참여
assert.deepEqual(rivalRates(results, Date.parse('2026-06-01')), { wh1: [1, 1] });

// 3-1. 투찰률: 소액 견적(여러 곳 경쟁)에 수의시담(한 곳과 협의) 투찰률이 섞이면 안 된다
const rateRow = (i, award, rate) => ({ id: `Q${i}`, title: `사업 ${i}`, org: '섞인시', amount: 50000000, openedAt: '2025-05-01 11:00:00', method: '수의계약', award, status: '개찰완료', participants: rate > 95 ? 1 : 15, winner: { bizno: '3333333333', name: '다', rate } });
const mixed = [...Array(10)].flatMap((_, i) => [rateRow(i, '소액수의견적-소액수의견적(2인 이상 견적 제출)', 88), rateRow(100 + i, '수의시담-일반경쟁->수의', 99)]);
const small = buildStrategy([{ id: 'S', title: '새 용역', org: '섞인시', amount: 50000000, deadline: '2026-12-28 10:00:00', method: '수의계약', detail: { award: '소액수의견적-소액수의견적(2인 이상 견적 제출)' } }], mixed, []).byBid.S.pricing;
assert.equal(small.median, 88);
assert.equal(small.max, 88);
assert.equal(small.parts.mid, 15);

// 4. 연례 공고 예측: 이미 진행 중인 사업은 빼지 않고 실제 공고(posted)를 붙이고, 2년 반복된 다른 사업은 예측
const resultsForForecast = [
  ...results,
  { id: 'F-2024', title: '2024년 도시계획정보시스템 유지관리 용역', org: '예측시', amount: 400000000, openedAt: '2024-02-10 11:00:00', status: '개찰완료', participants: 3, winner: { bizno: '1111111111', name: '에이아이(주)', rate: 90.1 } },
  { id: 'F-2025', title: '2025년 도시계획정보시스템 유지관리 용역', org: '예측시', amount: 420000000, openedAt: '2025-02-12 11:00:00', status: '개찰완료', participants: 4, winner: { bizno: '1111111111', name: '에이아이(주)', rate: 89.8 } },
  { id: 'F-2026', title: '2026년 도시계획정보시스템 유지관리 용역', org: '예측시', amount: 430000000, openedAt: '2026-02-11 11:00:00', status: '개찰완료', participants: 2, winner: { bizno: '1111111111', name: '에이아이(주)', rate: 91.0 } },
];
const fc = buildForecast(bids, resultsForForecast, Date.parse('2026-12-18T09:00:00+09:00'));
assert.equal(fc.items.length, 2);
const posted = fc.items.filter((x) => x.posted);
assert.equal(posted.length, 1);
assert.equal(posted[0].posted.id, 'B-2027');
const pred = fc.items.find((x) => x.org === '예측시');
assert.ok(!pred.posted);
assert.equal(pred.confidence, 'high');
assert.equal(pred.incumbent.streak, 3);
// 개찰은 해마다 2월 10~12일 → 공고는 그보다 보통 12일 먼저(1월 말)
assert.ok(pred.expectedOpen.startsWith('2027-02-'));
assert.ok(pred.expectedDate < pred.expectedOpen);
assert.equal(pred.acc.bucket, 'tight');
assert.ok(pred.rangeFrom < pred.expectedDate && pred.expectedDate < pred.rangeTo);
assert.equal(pred.trend, 2); // 4.2억 → 4.3억
assert.ok(fc.accuracy.all.n > 0);
// 4-0. 사전규격이 뜨면 '곧 공고'(prespec)로 이어 붙고 '늦어지는 중'은 아니다
const fcSpec = buildForecast(bids, resultsForForecast, Date.parse('2026-12-18T09:00:00+09:00'), [
  { no: 'S-1', title: '2027년 도시계획정보시스템 유지관리 용역', org: '예측시', openedAt: '2026-12-10 10:00', closeAt: '2026-12-15 18:00' },
  { no: 'S-2', title: '전혀 다른 사업', org: '예측시', openedAt: '2026-12-10 10:00' },
]);
const predSpec = fcSpec.items.find((x) => x.org === '예측시');
assert.equal(predSpec.prespec?.no, 'S-1');
assert.equal(predSpec.late, false);
assert.equal(predSpec.title, '2027년 도시계획정보시스템 유지관리 용역');
assert.equal(predSpec.expectedDate, '2026-12-19'); // 규격 공개 12.10 + 보통 9일
// 규격에 공고 번호가 있으면: 진행 중 공고면 이어 붙이고, 목록에 없으면 이미 끝난 것이라 예측에서 뺀다
const specWith = (extra) => buildForecast(bids, resultsForForecast, Date.parse('2026-12-18T09:00:00+09:00'), [
  { no: 'S-1', title: '2027년 도시계획정보시스템 유지관리 용역', org: '예측시', openedAt: '2026-12-10 10:00', ...extra }]);
const gone = specWith({ bidNos: ['X-1'] });
assert.ok(!gone.items.some((x) => x.org === '예측시'));
assert.equal(gone.issued, 1);
assert.equal(specWith({ bidNos: ['B-2027'] }).items.find((x) => x.org === '예측시').posted.id, 'B-2027');
assert.ok(!specWith({ openedAt: '2026-09-01 10:00' }).items.find((x) => x.org === '예측시').prespec); // 오래된 규격
assert.ok(!specWith({ title: '2027년 도시계획 사무기기 유지관리 용역', budget: 30000000 }).items.find((x) => x.org === '예측시').prespec); // 다른 사업
const fresh = newSpecs([
  { no: 'N-1', title: '챗봇 시스템 구축', org: '새기관', openedAt: '2026-12-10 10:00', budget: 110000000 },
  { no: 'N-2', title: '챗봇 시스템 구축', org: '딴기관', openedAt: '2026-12-10 10:00', bidNos: ['Z'] },
  { no: 'N-3', title: '녹지대 관리', org: '새기관', openedAt: '2026-12-10 10:00' },
], fcSpec, bids, Date.parse('2026-12-18T09:00:00+09:00'));
assert.deepEqual(fresh.map((x) => [x.no, x.amount]), [['N-1', 100000000]]);

// 4-1. 예상 사업명: 앞의 연도·연도 범위를 떼고 예상 연도를 붙인다
assert.equal(predictTitle('2026년-2027년 홈페이지 유지보수', 2027), '2027년 홈페이지 유지보수');
assert.equal(predictTitle('26~27년 통계누리 위탁운영', 2027), '2027년 통계누리 위탁운영');
assert.equal(predictTitle('2026년~2027년도 산림재해 유지관리', 2027), '2027년 산림재해 유지관리');
assert.equal(predictTitle('2026년 도시계획정보시스템 유지관리', 2027), '2027년 도시계획정보시스템 유지관리');
assert.equal(predictTitle('2026~7년 경찰청 IP 교환기 유지관리', 2027), '2027년 경찰청 IP 교환기 유지관리');
assert.equal(predictTitle('ITS 유지관리 용역(2026~2027년)', 2027), '2027년 ITS 유지관리 용역');
assert.equal(predictTitle('26년 핵더챌린지 운영', 2027), '2027년 핵더챌린지 운영');
assert.equal(predictTitle('20년사 편찬', 2027), '2027년 20년사 편찬');

// 5. 경량 업체 색인
const idx = buildCompanyIndex(companies);
assert.equal(idx.items.length, 2);
assert.equal(idx.items[0].r, '서울');
assert.equal(idx.items[0].j, 1);
assert.deepEqual(idx.items[0].p, ['2222222222']);

// 예측한 사업이 정말 공고로 나오는가: 다시 나온 것·안 나온 것·그때 이미 떠 있던 것·아직 모르는 것을 가른다
{
  const T = Date.parse('2025-12-01T09:00:00+09:00'), D = 864e5;
  const row = (id, org, openedAt) => ({ id, org, title: `${org} 행정정보시스템 유지관리 용역`, status: '개찰완료', openedAt, amount: 1e8, winner: { bizno: '1111111111', name: '가' } });
  const past = ['가시', '나시', '다시'].map((o) => row(`P${o}`, o, '2024-12-20 11:00:00'));
  const later = [row('N1', '가시', '2026-01-05 11:00:00'), row('N2', '다시', '2025-12-03 11:00:00')];
  const got = comeSamples([...past, ...later], [T], T + 200 * D);
  assert.deepEqual(got.map((x) => x.hit).sort(), [false, true]); // 다시는 그때 이미 공고 중이라 세지 않는다
  assert.equal(comeSamples([...past, ...later], [T], T + 10 * D).length, 0); // 두 달이 안 지났으면 세지 않는다
  const s = (n, hit, again) => Array.from({ length: n }, () => ({ stage: 'over30', again, hit }));
  const table = comeTable([...s(5, true, false), ...s(95, false, false), ...s(49, true, true).map((x) => ({ ...x, stage: 'far' }))]);
  assert.equal(table.over30.one, 5);
  assert.equal(table.far, undefined); // 50건이 안 되면 말하지 않는다
  assert.equal(comeOf(table, -20, 1), 5);
  assert.equal(comeOf(table, 90, 2, 3), null);
  const season = comeTable([...s(60, true, true).map((x) => ({ ...x, stage: 'far-12월' })), ...s(60, false, true).map((x) => ({ ...x, stage: 'far-여름' }))]);
  assert.ok(comeOf(season, 90, 2, 12) > 90 && comeOf(season, 90, 2, 7) < 10); // 나올 시기를 따로 센다
  // 규격: 오래 공고가 없을수록 확률이 낮아진다
  const spec = (d, hit) => ({ title: '시스템 구축', openedAt: new Date(T - d * D + 9 * 36e5).toISOString().slice(0, 16).replace('T', ' '), bidNos: hit ? ['B'] : [] });
  const specs = Array.from({ length: 1200 }, (_, i) => { const d = (i % 120) + 0.5; return spec(d, d > 5 && Math.floor(i / 120) < Math.min(9, d - 5)); });
  assert.equal(specLead(specs.slice(0, 100), T), null);
  const lead = specLead(specs, T);
  assert.equal(lead.all, 90);
  assert.ok(lead.p10 < lead.p50 && lead.p50 < lead.p90 && lead.p90 <= 16, JSON.stringify(lead));
  assert.equal(specCome(lead, 0), 90);
  assert.ok(specCome(lead, 9) < 90 && specCome(lead, 9) > specCome(lead, 13));
  assert.equal(specCome(lead, 40), 0);
}

// 규격서의 계약 방법 → 경쟁 방식
{
  const type = (doc) => contestType({ award: specAward(doc) });
  assert.equal(type({ method: '협상에 의한 계약' }), 'nego');
  assert.equal(type({ method: '적격심사' }), 'price');
  assert.equal(type({ method: '2단계 입찰' }), 'price');
  assert.equal(type({ method: '최저가 낙찰' }), 'price');
  assert.equal(type({ method: '수의계약' }), 'small');
  assert.equal(type({ method: '협상에 의한 계약', files: ['특정사유서 1부.pdf'] }), 'sole');
  assert.equal(type({ none: ['수의계약 사유서.pdf'] }), 'sole');
  assert.equal(type({ method: '협상에 의한 계약', files: ['긴급입찰 사유서.hwpx'] }), 'nego');
  assert.equal(type(undefined), 'ref');
}

// 이름을 조금 바꿔 이어 가는 사업은 한 묶음으로 잇는다
{
  const res = (id, title, openedAt, amount) => ({ id, org: '가시', title, openedAt, amount });
  const cyc = (list) => annualGroups(list).map((g) => g.cycles.length).sort();
  assert.deepEqual(cyc([res('a', '2025년 유도선정보시스템 유지보수', '2024-11-20', 1e8), res('b', '2026년 유·도선정보시스템 유지관리', '2025-11-10', 1.1e8), res('c', '2027년 유·도선정보시스템 유지관리', '2026-11-12', 1.1e8)]), [3]);
  assert.deepEqual(cyc([res('a', '유도선정보시스템 유지보수', '2024-11-20', 1e8), res('b', '유·도선정보시스템 유지관리', '2024-12-20', 1e8)]), [1]); // 표기만 다른 재공고
  assert.deepEqual(cyc([res('a', '교통신호시스템 유지보수', '2024-11-20', 1e8), res('b', '교통신호시스템 장비 유지보수', '2024-12-20', 1e8)]), [1, 1]); // 같은 해에 나란히 나온 닮은 사업은 잇지 않는다
  assert.deepEqual(cyc([res('a', '도서관 홈페이지 유지관리', '2024-11-20', 1e8), res('b', '버스정보시스템 고도화', '2025-11-20', 1e8)]), [1, 1]);
  // 닮은 후보가 둘이면 더 닮은 쪽 하나에만 잇는다
  assert.deepEqual(cyc([res('a', '교통신호시스템 유지보수', '2024-11-20', 1e8), res('b', '교통신호시스템 유지관리', '2025-11-20', 1e8), res('c', '교통신호시스템 장비 유지관리', '2025-11-20', 1e8)]), [1, 2]);
  // 해마다 띄어쓰기가 오락가락해도 한 묶음
  assert.deepEqual(cyc([res('a', '2025년 빅데이터플랫폼 유지관리 사업', '2024-12-17', 1e8), res('b', '2026년 빅데이터 플랫폼 유지관리', '2026-01-15', 1e8), res('c', '2027년 빅데이터플랫폼 유지관리 사업', '2026-11-26', 1e8)]), [3]);
  assert.equal(sameProject(0.7, 1e8, 3e8), false);
  assert.equal(sameProject(0.7, 1e8, 1.5e8), true);
  assert.equal(sameProject(0.6, 1e8, null), false);
}

// 몇 해짜리 계약인가
{
  for (const [t, n] of [['2026~2027년 정보시스템 통합유지관리', 2], ['(긴급)2026-2027년 전산 유지관리', 2], ['정보시스템 유지관리(`27~`29년) 사업', 3], ['2026~7년 시스템 운영', 2], ['유지보수용역(2년 장기계속계약)', 2],
    ['2026년-2027년(장기계속사업) 시스템 운영', 2], ['DB구축 5개년 사업(3년차)', 1], ['2027년 시스템 유지관리', 1], ['시스템 구축 2차', 1]]) assert.equal(titleYears(t), n, t);
  const c = (amount, thisYear) => [{ r: { title: '시스템 유지관리', contract: { amount, thisYear } } }];
  assert.equal(contractYears(c(2e8, 1e8)), 2);
  assert.equal(contractYears(c(3e8, 1e8)), 3);
  assert.equal(contractYears(c(1e8, 0.9e8)), 1);
  assert.equal(contractYears(c(1e8, 0)), 1); // 올해분을 모르면 한 해로 본다
  // 두 해 계약은 이듬해가 아니라 끝나는 해에 예측한다
  const row = (id, title, openedAt, amount) => ({ id, org: '나시', title, openedAt, amount, status: '개찰완료', winner: { bizno: '1111111111', name: '가' } });
  const list = [row('m1', '2024년 행정정보시스템 유지관리', '2023-12-15 11:00:00', 1e8), row('m2', '2025~2026년 행정정보시스템 유지관리', '2024-12-15 11:00:00', 2.2e8)];
  assert.equal(buildForecast([], list, Date.parse('2025-11-20T09:00:00+09:00')).items.length, 0);
  const f = buildForecast([], list, Date.parse('2026-11-20T09:00:00+09:00')).items[0];
  assert.equal(f.expectedDate.slice(0, 7), '2026-12');
  assert.equal(f.years, 2);
  assert.equal(f.trend, 10); // 한 해 치로 1억 → 1.1억
}

// 예상 규모
{
  const cyc = (...r) => ({ rows: r.map((x) => ({ r: { title: '시스템 유지관리', ...x } })) });
  assert.equal(cycleAmount(cyc({ amount: 100, winner: { amount: 90 } }).rows), 90);
  assert.equal(cycleAmount(cyc({ amount: 100 }).rows), 107.5); // 추정가격은 부가세를 더한다
  assert.equal(cycleAmount(cyc({}).rows), null);
  const g = Array.from({ length: 40 }, (_, i) => ({ cycles: [cyc({ winner: { amount: 1000 } }), cyc({ winner: { amount: 800 + i * 10 } })] }));
  const t = sizeTable(g);
  assert.equal(t.one.n, 40);
  assert.deepEqual(sizeOf(t, [cyc({ winner: { amount: 2000 } })]), { v: 2000, lo: 1680, hi: 2320, near: t.one.near });
  assert.equal(sizeOf(t, [cyc({ winner: { amount: 500 } }), cyc({ winner: { amount: 2000 } })]).v, 2000); // 평균이 아니라 지난번
  assert.equal(sizeOf(t, [cyc({})]), null);
  const sp = specSize(Array.from({ length: 60 }, (_, i) => ({ budget: 1e7, bidNos: ['a' + i] })), Array.from({ length: 60 }, (_, i) => ({ id: 'a' + i, winner: { amount: 9.5e6 } })));
  assert.equal(sp.mid, 0.95);
  assert.equal(specSize([], []), null);
}

// 유찰 가능성
{
  const now = Date.parse('2026-12-01T00:00:00+09:00');
  const r = (i, org, title, status, reNotice = false) => ({ id: 'f' + i, org, title, status, reNotice, amount: 2e8, award: '협상에의한계약-협상에의한계약', openedAt: '2026-06-01 11:00:00' });
  const list = [...Array.from({ length: 100 }, (_, i) => r(i, '기관' + i, `사업${i} 구축`, i % 2 ? '유찰' : '개찰완료')), ...Array.from({ length: 4 }, (_, i) => r(200 + i, '나시', '행정정보시스템 유지관리', '유찰')),
    ...Array.from({ length: 40 }, (_, i) => r(300 + i, '재' + i, `재사업${i} 구축`, '유찰', true))];
  const m = failModel(list, now), bid = (o) => ({ id: 'b', org: '다시', title: '누리집 개편', amount: 2e8, award: '협상에의한계약-협상에의한계약', detail: {}, ...o });
  const plain = failChance(bid(), m), past = failChance(bid({ org: '나시', title: '2027년 행정정보시스템 유지관리' }), m), re = failChance(bid({ detail: { reNotice: true } }), m);
  assert.ok(past.p > plain.p + 10 && past.p < 100);
  assert.deepEqual(past.past, [4, 4]);
  assert.ok(re.p > plain.p && re.re === 1); // 진행 중 공고의 재공고 표시를 읽는다
  assert.equal(isRenotice({ reNotice: false, detail: { reNotice: true } }), false);
  assert.equal(failChance(bid(), failModel([], now)), null);
}

// 낙찰하한율
{
  const r = { award: '적격심사제-일반', bidders: [{ rate: 87.8, note: '정상', bizno: '1' }, { rate: 87.7, note: '낙찰하한선 미달' }], winner: { bizno: '1', rate: 87.8 } };
  assert.equal(floorOf(r), 87.745); // 미달 87.7과 정상 87.8 사이
  assert.equal(floorOf({ ...r, bidders: [r.bidders[0]] }), null);
  assert.equal(floorOf({ ...r, bidders: [{ rate: 91, note: '정상' }, { rate: 85, note: '낙찰하한선 미달' }] }), null); // 여럿이 들어맞으면 모른다
  assert.equal(floorOf({ detail: { floorRate: 88 }, doc: { floor: 87.745 } }), 88);
  assert.equal(floorOf({ detail: {}, doc: { floor: 86.745 } }), 86.745);
  const st = floorStats([...Array(30).fill(r), ...Array(30).fill({ ...r, bidders: [r.bidders[0]] })]);
  assert.equal(st.price.n, 30);
  assert.equal(st.price.miss, 33); // 미달이 없던 공고도 함께 센다
  assert.equal(floorStats([r]).price, undefined);
}

// 되풀이되는 사업의 지난 이력: 유찰 뒤 재공고처럼 이번 회차가 이미 결과에 있어도 지난 해들만 붙고, 유지관리에 고도화 이력을 붙이지 않는다
{
  assert.ok(!sameWork('2027년 유가보조금관리시스템 유지보수', '2026년 유가보조금관리시스템 고도화'));
  assert.ok(!sameWork('버스정보시스템 구축사업', '버스정보시스템 구축사업 실시설계용역') && !sameWork('시스템 구축', '시스템 구축 감리') && sameWork('시스템 구축 ISP', '시스템 구축 정보화전략계획(ISP)'));
  assert.ok(sameWork('시스템 유지, 관리', '시스템 유지관리 용역') && sameWork('시스템 기능개선 및 유지관리', '시스템 고도화') && sameWork('시스템 사업', '시스템 고도화'));
  const row = (id, title, openedAt, b) => ({ id, title, org: '가기관', openedAt, amount: 1e8, participants: 3, status: b ? '개찰완료' : '유찰', ...(b ? { winner: { bizno: b, name: b } } : {}) });
  const groups = annualGroups([
    row('A1', '2025년 물정보시스템 유지관리', '2024-12-10', '1'), row('A2', '2026년 물정보시스템 유지관리', '2025-12-10', '1'), row('A3', '2027년 물정보시스템 유지관리', '2026-12-09', null),
    row('B1', '2025년 물정보시스템 고도화', '2025-04-10', '2'), row('B2', '2026년 물정보시스템 고도화', '2026-04-10', '2'),
  ]);
  const bid = { id: 'A4', title: '2027년 물정보시스템 유지관리(재공고)', org: '가기관', posted: '2026-12-12', deadline: '2026-12-22 10:00:00' };
  assert.deepEqual(cyclesBefore(bid, groups).cycles.map((c) => c.rows[0].r.id), ['A1', 'A2']);
  const st = attachAnnual({ byBid: {} }, { items: [] }, [bid], groups, () => 1.5, () => ({ tier: 'low', real: 19, rivals: [] })).byBid.A4.annual;
  assert.equal(st.incumbent.streak, 2);
  assert.equal(st.grow, 1.5);
  assert.deepEqual(st.takeover, { tier: 'low', real: 19 });
  // 유찰로 끝난 해는 그 뒤 수의계약을 맺은 업체로 채우고, 유찰되고 넉 달 만에 다시 연 것은 한 번으로 센다
  const g2 = annualGroups([row('C1', '2025년 산정보시스템 유지관리', '2024-12-10', '1'), row('C2', '2026년 산정보시스템 유지관리', '2025-12-10', null), row('C3', '2027년 산정보시스템 유지관리', '2026-12-09', null),
    row('D1', '2025년 들정보시스템 유지관리', '2025-02-01', null), row('D2', '2025년 들정보시스템 유지관리', '2025-05-01', '3'), row('D3', '2026년 들정보시스템 유지관리', '2026-05-01', '3')]);
  const after = (org, title) => (/산정보/.test(title) ? { b: '1', w: '일', d: '2025-12-29', a: 9e7 } : null);
  const run = (id, title) => attachAnnual({ byBid: {} }, { items: [] }, [{ ...bid, id, title }], g2, null, null, after).byBid[id].annual;
  const c = run('C4', '2027년 산정보시스템 유지관리'), d = run('D4', '2027년 들정보시스템 유지관리');
  assert.deepEqual([c.incumbent.streak, c.history[0].sole, c.history[0].amount, c.history[0].failed], [2, '2025-12-29', 9e7, undefined]);
  assert.deepEqual([d.cycles, d.incumbent.streak], [2, 2]);
  assert.equal(attachAnnual({ byBid: {} }, { items: [] }, [{ ...bid, id: 'C4', title: '2027년 산정보시스템 유지관리' }], g2).byBid.C4.annual.history[0].failed, 1);
  // 직전 수행사로 고른 업체가 다르면 교체 가능성은 붙이지 않는다
  assert.equal(attachAnnual({ byBid: { A4: { incumbent: { bizno: '9' } } } }, { items: [] }, [bid], groups, null, () => ({ tier: 'low', real: 19 })).byBid.A4.annual.takeover, undefined);
}

console.log('전략·예측 시험 통과');
