// How the music playing leaves under a quick start (audio/leave.ts): as loud as it was until the press, nothing left of it
// once its move is over, and the move is heard (never a hole where it should be).
import '../support/node-audio.ts';
import assert from 'node:assert/strict';
import test from 'node:test';
import { leaveWith } from '../../engine/src/audio/leave.ts';
import { maxAbs } from '../../engine/src/landing-renders.ts';
import { renderSuspended } from '../../engine/src/offline-render.ts';

const SR = 48000;
for (const [move, sec] of [['stop', 0.5], ['rewind', 0.5], ['cut', 0.04]] as const) {
  test(`a ${move} takes the music away in ${sec} s`, async () => {
    const ctx = new OfflineAudioContext(1, 3 * SR, SR);
    const music = ctx.createBuffer(1, 2 * SR, SR);
    music.copyToChannel(Float32Array.from({ length: 2 * SR }, (_, i) => 0.5 * Math.sin((2 * Math.PI * 330 * i) / SR)), 0);
    const source = ctx.createBufferSource();
    source.buffer = music;
    source.loop = true;
    const gain = ctx.createGain();
    gain.gain.value = 0.8;
    source.connect(gain).connect(ctx.destination);
    source.start(0);
    const at = 1.5;
    const out = (await renderSuspended(ctx, [{ at, run: () => leaveWith(ctx, { source, gain: gain.gain, input: gain, posSec: at }, { move, at, sec }) }])).getChannelData(0);
    const peak = (from: number, to: number) => maxAbs(out, Math.round(from * SR), Math.round(to * SR));
    assert.ok(Math.abs(peak(1, 1.4) - 0.4) < 0.01, 'as it was until the press');
    if (move !== 'cut') assert.ok(peak(at + 0.1, at + 0.25) > 0.25, 'the move is heard');
    assert.ok(peak(at + sec + 0.01, 3) < 1e-4, `${peak(at + sec + 0.01, 3)} left after it`);
  });
}
