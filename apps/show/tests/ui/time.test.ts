// Clock times on every screen: 12-hour with am/pm, as the user asked ("10:14 pm", "12:35 am").
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { RoundTripClock, clockParts, formatClock } from '../../../../packages/rules/time.ts';

const TIME_TS = fileURLToPath(new URL('../../../../packages/rules/time.ts', import.meta.url));

/** h:m on 19 Dec 2026 in Begur (CET, UTC+1): the screens show the night's place's time, whatever the device's zone. */
const at = (h: number, m: number) => Date.UTC(2026, 11, 19, h, m) - 3600_000;

test('evening and after-midnight times read as pm and am', () => {
  assert.equal(formatClock(at(22, 14)), '10:14 pm');
  assert.equal(formatClock(at(0, 35)), '12:35 am');
  assert.equal(formatClock(at(1, 5)), '1:05 am');
});

test("a clock time is the night's place's (Europe/Madrid), never the device's zone: summer time too", () => {
  assert.equal(formatClock(Date.UTC(2026, 11, 26, 20, 0)), '9:00 pm', '21:00 CET');
  assert.equal(formatClock(Date.UTC(2026, 6, 4, 19, 0)), '9:00 pm', '21:00 CEST');
  for (const tz of ['UTC', 'America/New_York', 'Asia/Tokyo', 'Europe/Athens']) {
    const out = execFileSync(process.execPath, ['--input-type=module', '-e', `import { formatClock } from ${JSON.stringify(TIME_TS)}; process.stdout.write(formatClock(${Date.UTC(2026, 11, 26, 20, 0)}));`], { env: { ...process.env, TZ: tz } });
    assert.equal(String(out), '9:00 pm', tz);
  }
});

test('noon is 12 pm and midnight is 12 am', () => {
  assert.equal(formatClock(at(12, 0)), '12:00 pm');
  assert.equal(formatClock(at(0, 0)), '12:00 am');
});

test('the parts let a screen draw the time big and the period small', () => {
  assert.deepEqual(clockParts(at(22, 14)), { time: '10:14', period: 'pm' });
  assert.equal(clockParts(null), null);
});

test('no time reads as a dash', () => {
  assert.equal(formatClock(null), '—');
  assert.equal(formatClock(undefined), '—');
});

test('RoundTripClock: the shortest round trip of the last few pins the relay\'s clock (the projector page, D277)', () => {
  const clock = new RoundTripClock(4);
  assert.equal(clock.offsetMs, 0, 'no sample: the same clock');
  // The relay's clock is 500 ms ahead; it reads it a third of the way through each round trip.
  const sample = (sentMs: number, rttMs: number) => clock.add(sentMs, sentMs + rttMs / 3 + 500, sentMs + rttMs);
  sample(1000, 40);
  assert.ok(Math.abs(clock.offsetMs - (500 - 40 / 6)) < 1e-9, 'off by at most half the round trip');
  sample(2000, 2);
  assert.ok(Math.abs(clock.offsetMs - 500) < 1, 'a quick round trip wins');
  sample(3000, 30);
  assert.equal(clock.best?.rttMs, 2);
  for (const t of [4000, 5000, 6000, 7000]) sample(t, 20);
  assert.equal(clock.best?.rttMs, 20, 'only the last few are kept');
  assert.equal(clock.count, 4);
  clock.add(9000, 1, 8999);
  assert.equal(clock.count, 4, 'an answer before its question is no sample');
  assert.ok(Math.abs(clock.now(10_000) - (10_000 + clock.offsetMs)) < 1e-9);
});
