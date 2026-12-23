import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import * as match from '../site/match.js';
import { outlook, reachTier } from '../site/outlook.js';
import * as rival from '../site/rival.js';
import * as sheet from '../site/sheet.js';
import * as mates from '../site/mates.js';

const source = readFileSync(new URL('../site/strategy-ui.js', import.meta.url), 'utf8').replace(/^import .*\.js.*$/gm, '');
const sample = {
  id: 'example', title: '검토용 공고', org: '발주기관',
  _bidDeadline: 30, _regDeadline: 20, regions: ['경북'],
  licenses: [{ name: '컴퓨터관련서비스사업 / 1468' }],
  doc: { direct: [{ code: '8111189901', name: '정보시스템유지관리서비스' }], checks: { smeOnly: '중소기업·소상공인' } },
};
const profile = { region: '경북', industries: ['1468'], size: 'small', directCodes: ['8111189901'] };

function board(settings, storage = new Map()) {
  const key = 'bidBoardProfile:v1';
  if (settings) storage.set(key, JSON.stringify(settings));
  const window = {
    state: { items: [sample] }, kindOf: () => 'it', parseDeadline: () => null,
    dispatchEvent() {}, addEventListener() {}, confirm: () => false,
  };
  runInNewContext(source, {
    ...match, ...rival, ...sheet, ...mates, outlook, reachTier,
    window, CustomEvent,
    document: { addEventListener() {}, getElementById: id => id === 'view-open' ? { hidden: true } : null },
    localStorage: { getItem: k => storage.get(k), setItem: (k, v) => storage.set(k, v) },
  });
  return window.BidStrategy;
}

test('참가등록 마감, 입찰 마감, 마감 미확인은 별도로 대조한다', () => {
  const { evaluateFit } = board(profile);
  assert.equal(evaluateFit(sample, 10).status, 'fit');
  assert.equal(evaluateFit(sample, 21).status, 'check');
  assert.equal(evaluateFit(sample, 31).status, 'no');
  assert.equal(evaluateFit({ ...sample, _bidDeadline: null }, 10).status, 'check');
  assert.equal(evaluateFit({ ...sample, _regDeadline: null }, 10).status, 'check');
});

test('회사 조건이 비어 있거나 충족 여부가 불명확하면 일치로 표시하지 않는다', () => {
  assert.equal(board().evaluateFit(sample, 10).active, false);
  for (const change of [{ size: '' }, { industries: [] }, { region: '서울' }, { directCodes: [] }]) {
    assert.equal(board({ ...profile, ...change }).evaluateFit(sample, 10).status, 'check');
  }
  assert.equal(board({ ...profile, size: 'large' }).evaluateFit(sample, 10).status, 'no');
});

test('여러 탭에서 수정한 검토 단계와 메모를 보존하고 삭제 취소를 처리한다', () => {
  const storage = new Map();
  const a = board(null, storage);
  const b = board(null, storage);
  a.toggleSave(sample.id);
  b.setSaveMemo(sample.id, '직접생산 확인');
  a.setSaveStage(sample.id, 'hold');
  const saved = board(null, storage).getSaved(sample.id);
  assert.equal(saved.memo, '직접생산 확인');
  assert.equal(saved.stage, 'hold');
  assert.equal(saved.title, sample.title);
  assert.equal(a.toggleSave(sample.id), false);
  assert.equal(a.savedCount(), 1);
});

test('입찰 마감일 없이 개찰일만 있는 공고가 추천에 들어도 노릴 사업이 뜬다', async () => {
  const bid = { id: 'A1', title: '2027년 민원시스템 유지관리', org: '가시', amount: 3e8, deadline: null, _dl: Date.now() + 9 * 864e5, detail: { opening: '2027-01-05 11:00:00' }, regions: [], licenses: [] };
  const files = {
    'company-shape': { model: { w: match.MATCH_FEATURES.map(() => 0), check: { won: 100, months: 9, hit: 45, top: 20, pool: 700 } }, items: { 111: { words: { 민원: 2 }, orgs: { 가시: [3, 1] }, kinds: { it: 1 }, amount: 3e8, region: '서울', pace: 3 } } },
    strategy: { byBid: { A1: { ch: { type: 'nego', x: [1] } } }, chance: { features: ['bias'], w: [0], typical: [0], n: 1000, check: { bins: [], auc: 0.8 } } },
    'company-index': { items: [{ b: '111', n: '우리', r: '서울', w: 1, t: 5 }] }, forecast: { items: [], specs: [] }, 'spec-docs': { items: {} },
  };
  const el = { dataset: {}, innerHTML: '', hidden: false, addEventListener() {}, querySelector: () => null, querySelectorAll: () => [] };
  const window = { state: { items: [bid] }, kindOf: () => 'it', parseDeadline: () => null, dispatchEvent() {}, addEventListener() {}, countText: String };
  runInNewContext(source, {
    ...match, ...rival, ...sheet, ...mates, outlook, reachTier, window, CustomEvent, setTimeout,
    fetch: async (f) => ({ ok: true, json: async () => files[f.match(/([a-z-]+)\.json/)[1]] || { items: {} } }),
    document: { addEventListener() {}, querySelector: () => null, querySelectorAll: () => [], getElementById: (id) => (id === 'view-targets' ? el : id === 'view-open' ? { hidden: true } : null) },
    localStorage: { getItem: () => JSON.stringify({ bizno: '111', name: '우리', region: '서울' }), setItem() {} },
  });
  await window.BidStrategy.renderTargetsView();
  assert.match(el.innerHTML, /민원시스템/);
  assert.match(el.innerHTML, /<small>개찰<\/small>/);
});
