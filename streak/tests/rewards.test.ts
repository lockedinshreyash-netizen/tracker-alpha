import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluate, isUnlocked, rewardProgress } from '../../rewards/engine';
import { DEFAULT_REWARDS } from '../../state';
import { addDays } from '../../utils';
import type { DailyLog, LogSource } from '../../types';

const run = (from: string, n: number, source: LogSource, skip: number[] = []): DailyLog[] =>
  Array.from({ length: n }, (_, i) => i)
    .filter(i => !skip.includes(i))
    .map(i => ({ id: `${i}`, date: addDays(from, i), hours: 1, source }) as unknown as DailyLog);

const START = '2026-10-19'; // a Monday, after firewood launched
const last = (n: number) => addDays(START, n - 1);

test('a typed-in streak of 100 unlocks the book, and 99 does not', () => {
  assert.equal(isUnlocked(evaluate(run(START, 99, 'manual'), DEFAULT_REWARDS, last(99)), 'book-100'), false);
  assert.equal(isUnlocked(evaluate(run(START, 100, 'manual'), DEFAULT_REWARDS, last(100)), 'book-100'), true);
});

test('a streak held by firewood still unlocks the book at 100', () => {
  const logs = run(START, 102, 'manual', [20, 50]);
  assert.equal(isUnlocked(evaluate(logs, DEFAULT_REWARDS, last(102)), 'book-100'), true);
});

test('a stored best of 100 or more unlocks the book for existing students', () => {
  assert.equal(isUnlocked(evaluate([], { ...DEFAULT_REWARDS, bestStreak: 120 }, START), 'book-100'), true);
});

test('day 365 needs 365 timed days in a row', () => {
  const got = (logs: DailyLog[], n: number) => isUnlocked(evaluate(logs, DEFAULT_REWARDS, last(n)), 'hamper-365');
  assert.equal(got(run(START, 365, 'manual'), 365), false);
  assert.equal(got(run(START, 366, 'timer', [200]), 366), false);
  assert.equal(got(run(START, 365, 'timer'), 365), true);
});

test('the bars follow the same rule', () => {
  const p = rewardProgress(DEFAULT_REWARDS, 60, 10);
  assert.equal(p.find(x => x.def.id === 'book-100')!.daysLeft, 40);
  assert.equal(p.find(x => x.def.id === 'hamper-365')!.daysLeft, 355);
});
