// The cards' dances (ANIMATIONS.md `card-hop`, `cell-beat`, `win-shout`; the user's picks of 25 Dec 2026): when they start, the
// bar's own loop beside the pulse's, and what each tile does.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DANCE, barLoop, danceCue, danceStart, tileDance } from '../../../../player/logic/dance.ts';
import { pulseGrid, type BobClock } from '../../../../player/logic/beat.ts';
import { gridPhase, pulseCss } from '../../../../../packages/rules/beat-glide.ts';

/** A page opened three hours ago, its clock 250 ms behind the cloud's. */
const T = 10_800_000;
const clock: BobClock = { offsetMs: 250, localNowMs: 50_000_000, timelineNowMs: T };
const cloud = (timelineMs: number) => timelineMs - T + 50_000_000 + 250;
const song = (bpm: number, downbeatMs: number, beatsPerBar = 4) => {
  const beat = { bpm, beatsPerBar, downbeatAtMs: cloud(downbeatMs) };
  const grid = pulseGrid(beat, clock)!;
  return { beat, grid, loop: pulseCss({ phase: gridPhase(grid, T), rate: 1 / grid.periodMs }, T, 2) };
};
const near = (a: number, b: number, ms = 3) => assert.ok(Math.abs(a - b) <= ms, `${a} is not ${b}`);

test('a dance starts just before the second beat after the landing, where every loop is at rest', () => {
  const { beat, loop } = song(120, T);
  const cue = danceCue({ atMs: cloud(T) }, beat, clock, loop);
  near(cue.fromMs, T + 1000);
  near(danceStart(cue, T), T + 1000 - DANCE.lead * 500);
  // A phone whose clock reads the landing a little late still starts on that beat.
  near(danceStart({ ...cue, fromMs: cue.fromMs + 30 }, T), T + 1000 - DANCE.lead * 500);
});

test('a page opened mid-song, or a card closed, joins on the next beat that leaves the pulse time to settle', () => {
  const { beat, loop } = song(120, T - 60_000);
  const cue = danceCue({ atMs: cloud(T - 60_000) }, beat, clock, loop);
  near(danceStart(cue, T + 100), T + 500 - 50);
  near(danceStart(cue, T + 400), T + 1000 - 50, 3);
  for (let now = T; now < T + 1000; now += 37) assert.ok(danceStart(cue, now) >= now + DANCE.slackMs);
});

test("the bar's loop starts on the song's downbeat and keeps to the pulse's beats", () => {
  for (const [bpm, bar] of [[128, 4], [97.3, 3], [171, 4], [84, 2], [170.9, 4]] as const) {
    // The engine's downbeat: some bars ago, or a bar ahead.
    for (const bars of [-7, 0, 1]) {
      const barMs = (bar * 60_000) / bpm;
      const { beat, loop } = song(bpm, T + 123 + bars * barMs, bar);
      const own = barLoop(loop, beat, clock);
      assert.equal(own.periodMs, (bar * loop.periodMs) / 2);
      assert.ok(own.delayMs <= 0 && own.delayMs > -own.periodMs);
      const n = Math.round((T + 123 - own.delayMs) / own.periodMs);
      near(own.delayMs + n * own.periodMs, T + 123);
    }
  }
});

test('above the fastest pulse a side takes two beats, and the bar has half as many', () => {
  const { beat, loop } = song(200, T);
  assert.equal(barLoop(loop, beat, clock).periodMs, loop.periodMs, 'two sides a bar');
});

test('the tile that holds the song hops; its word stamps instead once it won with it; the others stay still', () => {
  assert.equal(tileDance({ holds: true, big: null }), 'hop');
  assert.equal(tileDance({ holds: true, big: 'LÍNIA!' }), 'shout');
  assert.equal(tileDance({ holds: false, big: null }), undefined);
});

test('the keyframes rest where a dance starts, and are the ones device/bob.ts pins', () => {
  const css = readFileSync(new URL('../../../../player/dance.css', import.meta.url), 'utf8');
  const names = [...css.matchAll(/@keyframes ([\w-]+)/g)].map((m) => m[1]!);
  assert.ok(names.length > 0 && names.every((name) => name.startsWith(DANCE.animations)));
  assert.ok(css.includes(`${100 - DANCE.lead * 100}% {\n    scale: 1;`), 'the beat');
  assert.ok(css.includes(`${100 - DANCE.lead * 50}% {\n    rotate: var(--dance-tilt);`), 'from side to side');
  assert.ok(css.includes(`${100 - DANCE.lead * 25}% {\n    transform: scale(1);`), 'the bar');
});
