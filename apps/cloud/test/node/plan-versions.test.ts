// The plan's versions (domain/plan-versions.ts): what a save's `x-quina-plan-base` header may say, and a replaced plan's entry.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { historyItem, keepsReplaced, parsePlanBase, planSaver, thinnedHistory } from '../../src/domain/plan-versions.ts';
import { CLOUD } from '../../src/config.ts';

test('a base is a savedAtMs or "none"; anything else, or nothing, is no base', () => {
  assert.equal(parsePlanBase('1795895028865'), 1795895028865);
  assert.equal(parsePlanBase(' 0 '), 0, 'a plan stored before versions were kept');
  assert.equal(parsePlanBase('none'), null);
  for (const bad of [null, '', 'latest', '-1', '1.5', '1e3', 'None', '12345678901234567']) assert.equal(parsePlanBase(bad), undefined, String(bad));
});

test("a replaced plan's list entry: when, its size, and what it was; a broken one lists with nulls", () => {
  const body = JSON.stringify({ title: 'Quina Quina! 3', rounds: [{ line: [{}], bingo: [{}, {}] }, {}], sponsors: [{}] });
  assert.deepEqual(historyItem(10, 20, body, 'anna@example.org'), { savedAtMs: 10, replacedAtMs: 20, by: 'anna@example.org', bytes: new TextEncoder().encode(body).byteLength, title: 'Quina Quina! 3', rounds: 2, prizes: 3, sponsors: 1 });
  assert.deepEqual(historyItem(1, 2, '{half'), { savedAtMs: 1, replacedAtMs: 2, by: null, bytes: 5, title: null, rounds: null, prizes: null, sponsors: null });
  assert.equal(historyItem(1, 2, '"é"').bytes, 4, 'bytes, not characters');
});

test('who saved a plan: an organizer by email, else the kind of client', () => {
  assert.equal(planSaver('person:anna@example.org'), 'anna@example.org');
  assert.equal(planSaver('service:abc.access'), 'laptop');
  assert.equal(planSaver('link'), 'link');
  assert.equal(planSaver('dev'), 'dev');
});

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

test('one editing burst is one row: a save over the same person\'s plan under 5 minutes old keeps nothing', () => {
  const rule = CLOUD.planHistory;
  const at = { nowMs: 100 * HOUR, replacedSavedAtMs: 100 * HOUR - MIN, replacedBy: 'anna', by: 'anna', newestRowAtMs: 100 * HOUR - 2 * MIN, restore: false };
  assert.equal(keepsReplaced(rule, at), false, 'mid-burst');
  assert.equal(keepsReplaced(rule, { ...at, replacedSavedAtMs: 100 * HOUR - 5 * MIN }), true, 'a plan 5 minutes old starts a new burst');
  assert.equal(keepsReplaced(rule, { ...at, newestRowAtMs: 100 * HOUR - 5 * MIN }), true, 'a long burst still leaves a row every 5 minutes');
  assert.equal(keepsReplaced(rule, { ...at, by: 'link' }), true, "another saver's plan (the laptop's over Admin's) is always kept");
  assert.equal(keepsReplaced(rule, { ...at, restore: true }), true, 'a restore can always be undone');
  assert.equal(keepsReplaced(rule, { ...at, newestRowAtMs: null }), true, 'the first row');
});

test('the history thins by age: the newest 20, the oldest of each hour for 14 days, of each day for 60 days', () => {
  const rule = CLOUD.planHistory;
  const now = Date.UTC(2026, 11, 18, 12);
  // A save every 10 minutes for 90 days: 12,960 rows.
  const rows = Array.from({ length: (90 * DAY) / (10 * MIN) }, (_, i) => ({ savedAtMs: now - (i + 1) * 10 * MIN, replacedAtMs: now - i * 10 * MIN }));
  const keep = thinnedHistory(rule, rows, now);
  const kept = rows.filter((r) => keep.has(r.savedAtMs)).map((r) => r.savedAtMs);
  for (const r of rows.slice(0, 20)) assert.ok(keep.has(r.savedAtMs), 'the newest 20');
  const older = kept.filter((t) => t < rows[19]!.savedAtMs);
  const hourly = older.filter((t) => now - t < 14 * DAY);
  const daily = older.filter((t) => now - t >= 14 * DAY);
  // Each an hour's oldest, but for the hour cut by the 14-day edge (its oldest is older, in its day's bucket).
  assert.ok(hourly.filter((t) => t % HOUR !== 0).length <= 1, "an hour's oldest");
  assert.ok(hourly.length >= 14 * 24 - 4 && hourly.length <= 14 * 24, String(hourly.length));
  assert.ok(daily.filter((t) => t % DAY !== 0).length <= 1, "a day's oldest (but the day cut by the 60-day edge)");
  assert.ok(daily.length >= 60 - 14 - 1 && daily.length <= 60 - 14 + 1, String(daily.length));
  assert.ok(kept.every((t) => now - t < 60 * DAY), 'nothing older than 60 days');
  // Every day within 60 days keeps its oldest plan.
  const days = new Map<number, number>();
  for (const r of rows) if (now - r.savedAtMs < 60 * DAY) days.set(Math.floor(r.savedAtMs / DAY), Math.min(days.get(Math.floor(r.savedAtMs / DAY)) ?? Infinity, r.savedAtMs));
  for (const [day, oldest] of days) if (now - day * DAY < 60 * DAY) assert.ok(keep.has(oldest), `day ${day}`);
  // Thinning again keeps the same rows (the representatives are stable).
  const again = thinnedHistory(rule, rows.filter((r) => keep.has(r.savedAtMs)), now);
  assert.deepEqual([...again].sort(), [...keep].sort());
});

test('a plan from before versions (savedAtMs 0) thins by when it was replaced', () => {
  const now = 100 * DAY;
  const rows = [{ savedAtMs: 0, replacedAtMs: now - HOUR }, ...Array.from({ length: 20 }, (_, i) => ({ savedAtMs: now - i * MIN - 1, replacedAtMs: now - i * MIN }))];
  assert.ok(thinnedHistory(CLOUD.planHistory, rows, now).has(0));
});
