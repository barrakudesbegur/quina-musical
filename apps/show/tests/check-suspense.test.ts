// A Check's suspense (plan/check-suspense.ts): longer when more is at stake, always in time with the music it comes out
// of, and never a hint. The machine's side, what the room and the phones are told, is in flow.test.ts.
import test from 'node:test';
import assert from 'node:assert/strict';
import { FLOW } from '../engine/src/config.ts';
import { suspenseTiming } from '../engine/src/plan/check-suspense.ts';

const T = FLOW.check.suspense;
const CARDS = [{ kind: 'line', total: 4 }, { kind: 'bingo', total: 12 }, { kind: 'standing', total: 12 }] as const;
const mean = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

test('every tempo and press: between 1.4 and 5 s, on the pulse, its last heartbeats closest and a breath before the answer', () => {
  for (const { kind, total } of CARDS) for (let index = 0; index < total; index++) for (let bpm = 60; bpm <= 200; bpm += 3) {
    for (let phase = 0; phase < 1; phase += 0.09) {
      const start = 100 + (phase * 60) / bpm;
      const { sec, heartbeats } = suspenseTiming({ index, total, kind }, { bpm, beatsPerBar: 4, downbeatAt: 100 }, start, T);
      const where = `${kind} ${index}, ${bpm} bpm, phase ${phase}`;
      assert.ok(sec > 1.4 && sec < 5, `${where}: ${sec}`);
      const gaps = [...heartbeats, sec].slice(1).map((at, i) => at - heartbeats[i]);
      const pulse = gaps.at(-1)!;
      assert.ok(pulse >= T.pulseSec[0] - 0.002 && pulse <= T.pulseSec[1] + 0.002, `${where}: pulse ${pulse}`);
      assert.ok(heartbeats[0] >= 0 && heartbeats[0] <= pulse + 0.002, `${where}: the first waits for the pulse at most`);
      assert.ok(gaps.every((gap, i) => gap <= (gaps[i - 1] ?? Infinity) + 0.032), `${where}: never slower`);
      for (const at of heartbeats) {
        const beats = ((start + at - 100) * bpm) / 30;
        assert.ok(at === 0 || Math.abs(beats - Math.round(beats)) < 0.01, `${where}: ${at} is off the music's (half) beats`);
      }
    }
  }
});

test('the closer to the prize, the longer, and the last song of a full card waits longest', () => {
  const lengths = ({ kind, total }: (typeof CARDS)[number]) => Array.from({ length: total }, (_, index) => mean(Array.from({ length: 60 }, (_, k) => suspenseTiming({ index, total, kind }, { bpm: 90 + k, beatsPerBar: 4, downbeatAt: 0 }, k * 0.137, T).sec)));
  const [line, card] = [lengths(CARDS[0]), lengths(CARDS[1])];
  for (const xs of [line, card]) xs.slice(1).forEach((x, i) => assert.ok(x > xs[i], xs.map((v) => v.toFixed(2)).join(' ')));
  assert.ok(card.at(-1)! > line.at(-1)! + 0.6);
});

test('with no music to follow it keeps its own pulse from the press on', () => {
  assert.deepEqual(suspenseTiming({ index: 0, total: 4, kind: 'line' }, null, 7, T), { sec: 2.5, heartbeats: [0, 1, 1.5, 2] });
});
