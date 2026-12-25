// The round's stickers land on the beats of its intro's music (apps/stage/model/sticker-beats.ts).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { STICKER_BEATS, stickerBeats } from '../../../../stage/model/sticker-beats.ts';

const NOW = 1_800_000_000_000;

test('one a beat from the first once the name is up, faster when there are many, the last on within about 4 s', () => {
  for (const bpm of [84, 120, 128, 132]) {
    const stepMs = 60_000 / bpm;
    for (const at of [0, 2.4, 7.95]) {
      for (let count = 1; count <= 16; count++) {
        const from = NOW + STICKER_BEATS.nameUpMs;
        const lands = stickerBeats(count, from, NOW, { at, stepMs });
        assert.equal(lands.length, count);
        assert.ok(lands[0]! >= from - 1e-3 && lands[0]! <= from + stepMs, 'the first beat');
        const steps = lands.map((ms) => at + (ms - NOW) / stepMs);
        assert.ok(Math.abs(steps[0]! - Math.round(steps[0]!)) < 1e-3, 'on a whole beat');
        const gaps = steps.slice(1).map((s, i) => s - steps[i]!);
        assert.ok(gaps.every((g) => [1, 0.5, 0.25].some((x) => Math.abs(g - x) < 1e-3)));
        assert.ok(lands.at(-1)! - lands[0]! <= STICKER_BEATS.withinMs + 1);
        if ((count - 1) * stepMs <= STICKER_BEATS.withinMs) assert.ok(gaps.every((g) => g > 0.99), 'a beat each when they fit');
      }
    }
  }
});

test('never sooner than it can come down', () => {
  assert.ok(stickerBeats(1, 0, NOW, { at: 3.95, stepMs: 500 })[0]! - NOW >= STICKER_BEATS.leadMs);
});
