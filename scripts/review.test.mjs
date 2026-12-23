import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import * as match from '../site/match.js';
import { outlook } from '../site/outlook.js';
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
    ...match, ...rival, ...sheet, ...mates, outlook,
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
