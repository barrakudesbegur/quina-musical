// The countdowns' words far away (the user, 18 Dec 2026: "if it is several days, it shows it in hours. would be nice it
// showed just days when far away (and months if even further)"): minutes and hours under a day, whole days, whole months.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { timeLeftWords, wholeMonths } from '../../../../player/logic/time-left.ts';
import { S } from '../../../../player/strings.ts';

const words = { days: S.daysLeft, months: S.monthsLeft };
const now = new Date(2026, 11, 18, 20, 0).getTime();
const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

test('under a day: the minutes and hours, as before', () => {
  assert.equal(timeLeftWords(now + 12 * MIN, now, words), '12 min');
  assert.equal(timeLeftWords(now + 80 * MIN, now, words), '1 h 20 min');
  assert.equal(timeLeftWords(now + 23 * HOUR + 59 * MIN, now, words), '23 h 59 min');
});

test('from a day: whole days, counted down', () => {
  assert.equal(timeLeftWords(now + DAY, now, words), '1 dia');
  assert.equal(timeLeftWords(now + DAY + 23 * HOUR, now, words), '1 dia');
  assert.equal(timeLeftWords(now + 8 * DAY + 21 * HOUR, now, words), '8 dies');
});

test('from a calendar month: whole months', () => {
  const nextMonth = new Date(2027, 0, 18, 20, 0).getTime();
  assert.equal(timeLeftWords(nextMonth - MIN, now, words), '30 dies');
  assert.equal(timeLeftWords(nextMonth, now, words), '1 mes');
  assert.equal(timeLeftWords(new Date(2027, 2, 20, 18, 0).getTime(), now, words), '3 mesos');
  assert.equal(wholeMonths(new Date(2027, 1, 18, 19, 59).getTime(), now), 1);
});

test('at or past the start: null, so the countdown shows its done text', () => {
  assert.equal(timeLeftWords(now, now, words), null);
  assert.equal(timeLeftWords(now - HOUR, now, words), null);
  assert.equal(timeLeftWords(null, now, words), null);
});
