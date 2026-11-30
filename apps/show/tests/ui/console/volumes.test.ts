// The volume sliders in the menu (D139, D157–D159): every key once, its value and default, and what a drag sends: at
// most one `setVolume` every 100 ms, the latest value, and the last one when the finger lifts (a drag used to send every
// 1 % step at once, 60 to 120 a second).
import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { VOLUME_DEFAULTS, VOLUME_KEYS, VOLUME_MAX } from '@quina/protocol';
import { FIXTURES } from '../../../../../packages/ui/fixtures/states.ts';
import { LatestEvery, VOLUME_GROUPS, VOLUME_SEND_EVERY_MS, sliderPercent, volumeRow } from '../../../../console/logic/volumes.ts';
import { S } from '../../../../console/strings.ts';

const NOW = 1_800_000_000_000;

test('the menu lists every key of the protocol exactly once (but holdMusic, silent since D366), each with its Catalan label', () => {
  const order = VOLUME_GROUPS.flatMap((g) => g.keys);
  const shown = VOLUME_KEYS.filter((k) => k !== 'holdMusic');
  assert.equal(order.length, shown.length);
  assert.deepEqual([...order].sort(), [...shown].sort());
  for (const key of VOLUME_KEYS) assert.ok(S.volumes.keys[key].label, `missing label for ${key}`);
  for (const g of VOLUME_GROUPS) assert.ok(S.volumes.groups[g.group], `missing group ${g.group}`);
  assert.deepEqual(VOLUME_GROUPS.find((g) => g.keys.includes('throws'))?.keys.filter((k) => k === 'throws'), ['throws'], 'one slider for both chaotic moments (D159)');
});

test('a slider shows the engine value, its default until the Game has one, and the finger while it drags', () => {
  const none = volumeRow('throws', undefined);
  assert.deepEqual(none, { key: 'throws', percent: VOLUME_DEFAULTS.throws, defaultPercent: 141, max: VOLUME_MAX.throws, atDefault: true, defaultAt: 141 / 150 });
  const volumes = FIXTURES.volumes(NOW).state.game.volumes;
  assert.equal(volumeRow('master', volumes).percent, 92);
  assert.equal(volumeRow('master', volumes).atDefault, false);
  assert.equal(volumeRow('songsParlem', volumes).defaultPercent, 45, "today's Parlem duck");
  assert.equal(volumeRow('throws', volumes).atDefault, true);
  assert.equal(volumeRow('master', volumes, 120).percent, 120, 'the draft wins while dragging');
  assert.equal(volumeRow('master', { master: 400 }).percent, 150, 'a value out of range is drawn at the end of the track');
  assert.equal(volumeRow('master', { master: Number.NaN }).percent, 100);
  assert.equal(volumeRow('songs', undefined).defaultAt, 100 / 150, 'the default mark two thirds along');
});

test("a slider's value is sent as a whole percent from 0 to its max", () => {
  assert.equal(sliderPercent('master', '87'), 87);
  assert.equal(sliderPercent('master', '87.6'), 88);
  assert.equal(sliderPercent('master', '151'), 150);
  assert.equal(sliderPercent('master', '-3'), 0);
  assert.equal(sliderPercent('throws', 141), 141);
  assert.equal(sliderPercent('master', ''), null);
  assert.equal(sliderPercent('master', 'abc'), null);
});

/** A LatestEvery on mocked timers from 0; `sent` is [ms, value] for each send. `tick` lets time pass 1 ms at a time
 * (a mocked tick runs a timer with the clock at the tick's end). */
function sender(t: TestContext) {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 0 });
  const sent: [number, number][] = [];
  const s = new LatestEvery<number>((value) => sent.push([Date.now(), value]));
  return { s, sent, tick: (ms: number) => { for (let i = 0; i < ms; i++) t.mock.timers.tick(1); } };
}

test('a drag at 120 Hz sends its first step at once, then at most one every 100 ms with the newest value, and the last on release', (t) => {
  const { s, sent, tick } = sender(t);
  assert.equal(VOLUME_SEND_EVERY_MS, 100);
  // From 40 % to 140 %, 1 % every 8 ms (a 120 Hz screen: one input event a frame), then the finger lifts.
  for (let v = 40; v <= 140; v++) {
    s.push(v);
    if (v < 140) tick(8);
  }
  s.flush();
  assert.deepEqual(sent[0], [0, 40], 'the first step at once');
  const gaps = sent.slice(1, -1).map(([at], i) => at - sent[i]![0]);
  assert.ok(gaps.every((ms) => ms === 100), `then one every 100 ms: ${gaps.join(', ')}`);
  // The step pushed last before it (a step every 8 ms from 0).
  assert.ok(sent.slice(1, -1).every(([at, v]) => v === 40 + Math.ceil(at / 8) - 1), `each the newest value when it went: ${JSON.stringify(sent)}`);
  assert.deepEqual(sent.at(-1), [800, 140], 'the release sends the last value at once');
  assert.equal(sent.length, 10, '10 sends for 101 steps (it sent all 101)');
});

test('the release sends nothing more when the last value already went; a step after a still moment goes at once', (t) => {
  const { s, sent, tick } = sender(t);
  s.push(50);
  s.flush();
  assert.deepEqual(sent, [[0, 50]]);
  tick(30);
  s.push(51);
  assert.equal(sent.length, 1, 'within 100 ms of the last: it waits');
  tick(70);
  assert.deepEqual(sent.at(-1), [100, 51], 'and goes when the 100 ms are up');
  s.flush();
  assert.equal(sent.length, 2, 'nothing was waiting');
  tick(500);
  s.push(52);
  assert.deepEqual(sent.at(-1), [600, 52], 'after a still moment, at once');
});

test('− and + (a step and its change at once) always send at once', (t) => {
  const { s, sent, tick } = sender(t);
  for (const v of [61, 62, 63]) {
    s.push(v);
    s.flush();
    tick(20);
  }
  assert.deepEqual(sent, [[0, 61], [20, 62], [40, 63]]);
});

test('every volume slider sends through LatestEvery, flushed on release and when it goes', () => {
  const source = fs.readFileSync(path.join(import.meta.dirname, '../../../../console/components/VolumeSlider.svelte'), 'utf8');
  assert.match(source, /new LatestEvery<number>\(\(percent\) => onvolume\(key, percent\)\)/);
  assert.match(source, /sender\.push\(percent\)/);
  assert.match(source, /onDestroy\(\(\) => sender\.flush\(\)\)/);
  assert.match(source, /function onchange\(\): void \{\s*sender\.flush\(\);/);
  assert.doesNotMatch(source, /onvolume\(key, percent\);\s*\}/, 'no step sent straight from oninput');
});
