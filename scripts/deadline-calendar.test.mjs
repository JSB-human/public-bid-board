import assert from 'node:assert/strict';
import test from 'node:test';
import { deadlineCalendar } from '../site/deadline-calendar.js';

const kst = (local) => Date.parse(local + '+09:00');

test('한국 시각 자정과 연말을 기준으로 오늘부터 14일간의 마감을 센다', () => {
  const now = kst('2026-12-31T23:59:59.999');
  const { days, total, later } = deadlineCalendar([
    now - 1, now, now + 1,
    kst('2027-01-13T23:59:59.999'),
    kst('2027-01-14T00:00:00'),
    kst('2027-01-14T09:00:00'),
  ], now);
  assert.equal(days.length, 14);
  assert.deepEqual(days[0], { key: '2026-12-31', month: 12, date: 31, weekday: 4, count: 1 });
  assert.deepEqual(days[1], { key: '2027-01-01', month: 1, date: 1, weekday: 5, count: 1 });
  assert.deepEqual(days[13], { key: '2027-01-13', month: 1, date: 13, weekday: 3, count: 1 });
  assert.equal(total, 3);
  assert.equal(later, 2);
});

test('윤일을 포함한 월 경계에서 날짜와 요일을 빠짐없이 표시한다', () => {
  const { days } = deadlineCalendar([kst('2024-02-29T09:00:00')], kst('2024-02-28T00:00:00'));
  assert.deepEqual(days[1], { key: '2024-02-29', month: 2, date: 29, weekday: 4, count: 1 });
  assert.deepEqual(days[2], { key: '2024-03-01', month: 3, date: 1, weekday: 5, count: 0 });
  assert.equal(days[4].weekday, 0);
  assert.equal(new Set(days.map(day => day.key)).size, 14);
});

test('같은 시각에 마감하는 공고를 모두 세고 14일 이후 건수는 최댓값에서 제외한다', () => {
  const now = kst('2026-12-18T12:00:00');
  const { days, total, later, max } = deadlineCalendar([
    ...Array(123).fill(kst('2026-12-18T14:00:00')),
    kst('2026-12-19T00:00:00'),
    ...Array(150).fill(kst('2027-01-01T00:00:00')),
  ], now);
  assert.equal(days[0].count, 123);
  assert.equal(max, 123);
  assert.equal(total, 124);
  assert.equal(later, 150);
});

test('이미 지났거나 유효하지 않은 마감 시각은 집계에서 제외한다', () => {
  const now = kst('2026-12-18T12:00:00');
  const { days, total, later, max } = deadlineCalendar([now - 1, null, NaN, Infinity, -Infinity, 8.65e15], now);
  assert.equal(days.length, 14);
  assert.ok(days.every(day => day.count === 0));
  assert.deepEqual({ total, later, max }, { total: 0, later: 0, max: 0 });
});
