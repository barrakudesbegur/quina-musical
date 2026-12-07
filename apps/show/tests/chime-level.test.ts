// «Anunci»'s chime, way louder (the user, 7 Dec 2026: "the chime is too low, should play way louder";
// engine/src/audio/chime-level.ts): the file raised by CHIME.level.gainDb, its strikes held under CHIME.level.peakDb by
// a look-ahead limiter, so «Campaneta» at its highest reaches the ceiling and no further. Heard on the real chime over a
// real song: tests/node-audio/chime.test.ts.
import test from 'node:test';
import assert from 'node:assert/strict';
import { VOLUME_MAX, volumeDb } from '@quina/protocol';
import { raiseChime, type ChimeLevel } from '../engine/src/audio/chime-level.ts';
import { CHIME, MIX } from '../engine/src/config.ts';

const SR = 48000;
const db = (x: number) => 20 * Math.log10(Math.max(x, 1e-12));
const peakOf = (channels: readonly Float32Array[], from = 0, to = Infinity) =>
  Math.max(...channels.map((c) => c.subarray(from, Math.min(to, c.length)).reduce((m, v) => Math.max(m, Math.abs(v)), 0)));

/** A hand bell like the user's: a strike every 0.4 s for 2 s (a sharp attack over a 1.2 kHz ring decaying), then the
 * last ring's tail, to 6 s; peak-normalized to −6 dBFS as tools/prep/voices.py does. Two channels, the second a little
 * quieter. */
function bell(): Float32Array[] {
  const n = 6 * SR;
  const left = new Float32Array(n);
  for (let k = 0; k < 5; k++) {
    const t0 = Math.round(k * 0.4 * SR);
    for (let i = t0; i < n; i++) {
      const t = (i - t0) / SR;
      left[i] = (left[i] ?? 0) + Math.exp(-t / 0.6) * Math.sin(2 * Math.PI * 1200 * t) + Math.exp(-t / 0.004) * Math.sin(2 * Math.PI * 3700 * t);
    }
  }
  const scale = 10 ** (-6 / 20) / peakOf([left]);
  for (let i = 0; i < n; i++) left[i] = (left[i] ?? 0) * scale;
  return [left, left.map((v) => v * 0.8)];
}

test("CHIME.level: at «Campaneta»'s highest, through the headroom, the chime's peaks reach the ceiling and no further", () => {
  assert.ok(Math.abs(CHIME.level.peakDb + volumeDb(VOLUME_MAX.chime) + MIX.headroomDb - MIX.ceilingDb) < 1e-9);
  assert.ok(CHIME.level.gainDb >= 10, `way louder: +${CHIME.level.gainDb} dB on the prepared file`);
});

test('raiseChime: no sample past the peak; the strikes flattened, the quiet ring raised by the whole gain', () => {
  const before = bell();
  const after = before.map((c) => c.slice());
  raiseChime(after, SR, CHIME.level);
  assert.ok(db(peakOf(after)) <= CHIME.level.peakDb + 1e-4, `the peak ${db(peakOf(after)).toFixed(3)} dBFS, ${CHIME.level.peakDb.toFixed(3)} at most`);
  assert.ok(db(peakOf(after)) > CHIME.level.peakDb - 0.5, 'the strikes reach it');
  // Far from any strike (the tail, 3 s on), the whole gain.
  const at = 4 * SR;
  for (const [i, c] of after.entries()) {
    const ratio = (c[at] ?? 0) / (before[i]?.[at] ?? 1);
    assert.ok(Math.abs(db(ratio) - CHIME.level.gainDb) < 0.01, `the tail +${db(ratio).toFixed(2)} dB`);
  }
  // Both channels by one gain: the image stays where it was.
  for (let i = 0; i < after[0]!.length; i += 997) {
    const l = after[0]?.[i] ?? 0;
    if (Math.abs(l) > 1e-4) assert.ok(Math.abs((after[1]?.[i] ?? 0) / l - 0.8) < 1e-3);
  }
});

test('raiseChime looks ahead: the gain is down before a strike arrives, and glides (no step past one frame in the attack)', () => {
  const level: ChimeLevel = { gainDb: 12, peakDb: -2, attackSec: 0.002, releaseSec: 0.05 };
  // Silence-quiet, then one loud frame: the gain falls over the attack before it, never in one step.
  const n = SR / 2;
  const spike = 4800;
  const quiet = 0.01;
  const signal = new Float32Array(n).fill(quiet);
  signal[spike] = 0.5;
  const out = signal.slice();
  raiseChime([out], SR, level);
  const gains = Array.from(out, (v, i) => v / (signal[i] ?? 1));
  const full = 10 ** (level.gainDb / 20);
  const attack = Math.round(level.attackSec * SR);
  assert.ok(Math.abs((gains[spike - attack - 2] ?? 0) - full) < 1e-6, 'untouched before the attack');
  assert.ok(Math.abs(db(out[spike] ?? 0) - level.peakDb) < 0.01, 'the strike at the peak');
  const steps = gains.slice(spike - attack - 2, spike).map((g, i, all) => Math.abs(g - (all[i - 1] ?? g)));
  assert.ok(Math.max(...steps) < (full - (gains[spike] ?? 0)) / attack + 1e-6, 'it glides down');
  assert.ok((gains[spike + SR / 100] ?? 0) < full, 'and comes back over the release');
  assert.ok(Math.abs((gains[n - 1] ?? 0) - full) < full * 0.01, 'all the way');
});

test('raiseChime on nothing does nothing', () => {
  assert.doesNotThrow(() => raiseChime([], SR, CHIME.level));
  assert.doesNotThrow(() => raiseChime([new Float32Array(0)], SR, CHIME.level));
});
