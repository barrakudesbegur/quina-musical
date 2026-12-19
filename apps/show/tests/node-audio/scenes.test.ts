// The night's scenes in Node, beyond their peaks (limiter.test.ts): a Spin's ticks each sound on their time, 8 ms later
// (the limiter's look-ahead, which every screen's timestamp includes), and a Check's reveals, the ✗'s broken tape
// included, each start on time and play on until the next.
import test from 'node:test';
import assert from 'node:assert/strict';
import type { BlendRenderer } from '../../engine/src/audio/blend.ts';
import { FLOW } from '../../engine/src/config.ts';
import { NODE_GRAPH, SKIP_WITHOUT_NIGHT, SR, peakOf, rmsOf, useNightMedia } from '../support/node-audio.ts';
import { renderWithSuspends } from '../support/offline.ts';
import { SPIN_SCENE, checkScene, transitionScene } from '../support/scenes.ts';

const db = (x: number) => 20 * Math.log10(Math.max(x, 1e-12));
const noBlend: BlendRenderer = { render: () => Promise.reject(new Error('no Blend in this scene')) };

test("a Spin's ticks sound on their times, 8 ms later", { skip: SKIP_WITHOUT_NIGHT, timeout: 120_000 }, async () => {
  useNightMedia();
  const { result } = await renderWithSuspends(() => transitionScene({ ...SPIN_SCENE, renderer: noBlend, cuts: { ticksOnly: true } }));
  const lag = NODE_GRAPH.processingLatencySec;
  // The ticks far enough from the one before that its tail has died down (the slow ones, near the landing).
  const isolated = result.ticks.filter((t, i) => i > 0 && t - result.ticks[i - 1] > 0.12);
  assert.ok(isolated.length >= 5, `isolated ticks: ${isolated.length} of ${result.ticks.length}`);
  for (const t of isolated) {
    const at = Math.round((t + lag) * SR);
    const before = rmsOf(result.channels, at - Math.round(0.006 * SR), at - 2);
    const onset = rmsOf(result.channels, at, at + Math.round(0.006 * SR));
    assert.ok(db(onset) - db(before) > 20, `tick at ${t.toFixed(4)} s: ${db(before).toFixed(1)} dB before, ${db(onset).toFixed(1)} dB from T + 8 ms`);
    // Nothing of it 1 ms early: the sound starts with the look-ahead, not before.
    const early = rmsOf(result.channels, at - Math.round(0.0015 * SR), at - Math.round(0.0005 * SR));
    assert.ok(db(early) < db(onset) - 20, `tick at ${t.toFixed(4)} s starts before T + 8 ms (${db(early).toFixed(1)} dB)`);
  }
});

test("a Check's reveals start on time and play on, the ✗'s through its broken tape", { skip: SKIP_WITHOUT_NIGHT, timeout: 120_000 }, async () => {
  useNightMedia();
  const { result, races } = await renderWithSuspends(() => checkScene());
  const lag = NODE_GRAPH.processingLatencySec;
  const { peakDb } = peakOf(result.channels);
  assert.ok(peakDb <= -1 + 1e-3, `peak ${peakDb.toFixed(2)} dBFS`);
  const first = result.steps[0];
  assert.ok(db(rmsOf(result.channels, 0, Math.round((first.at + lag - 0.01) * SR))) < -80, 'silent before the first reveal');
  result.steps.forEach((step, i) => {
    const from = step.at + lag;
    const until = result.steps[i + 1]?.at ?? result.endAt;
    // It sounds within 50 ms of its time, and every half second until the next reveal.
    assert.ok(db(rmsOf(result.channels, Math.round(from * SR), Math.round((from + 0.05) * SR))) > -50, `reveal ${i + 1} (${step.sound}) starts at ${step.at} s`);
    for (let t = from + 0.1; t + 0.5 <= until; t += 0.5) {
      assert.ok(db(rmsOf(result.channels, Math.round(t * SR), Math.round((t + 0.5) * SR))) > -45, `reveal ${i + 1} (${step.sound}) plays at ${t.toFixed(1)} s`);
    }
  });
  // The ✗ breaks: its tape's filters take the top off (the 8–16 kHz band falls against the song before the break).
  const miss = result.steps.find((s) => s.sound === 'miss')!;
  const band = (from: number, to: number) => highBand(result.channels[0], Math.round(from * SR), Math.round(to * SR));
  const whole = band(miss.at + 0.1, miss.at + FLOW.check.missBreakAfterSec - 0.1);
  const broken = band(miss.at + FLOW.check.missBreakAfterSec + 1.2, miss.at + FLOW.check.missBreakAfterSec + 2.4);
  console.log(`check: peak ${peakDb.toFixed(2)} dBFS; the ✗'s top band ${db(whole).toFixed(1)} dB before its tape breaks, ${db(broken).toFixed(1)} dB after; suspend races ${races}`);
  assert.ok(db(broken) < db(whole) - 6, `the ✗'s tape breaks: ${db(whole).toFixed(1)} → ${db(broken).toFixed(1)} dB above 8 kHz`);
});

/** RMS above ~8 kHz: the signal minus a 6-frame moving average of itself (a crude high-pass), over [from, to). */
function highBand(data: Float32Array, from: number, to: number): number {
  let sum = 0;
  let n = 0;
  for (let i = Math.max(3, from); i < Math.min(to, data.length - 3); i++) {
    let avg = 0;
    for (let k = -3; k < 3; k++) avg += data[i + k];
    const hi = data[i] - avg / 6;
    sum += hi * hi;
    n++;
  }
  return n ? Math.sqrt(sum / n) : 0;
}

test('Desgraciat plays the song that knocked the card out without breaking its tape', { skip: SKIP_WITHOUT_NIGHT }, async () => {
  useNightMedia();
  const render = (sound: 'miss' | 'snippet') => renderWithSuspends(() => checkScene({
    steps: [{ songId: 26, landed: true, at: 0.3, durationSec: 2.5, sound }],
    endAt: 4.5,
  }));
  const clean = (await render('snippet')).result.channels;
  const lost = (await render('miss')).result.channels;
  assert.ok(rmsOf(lost, 3 * SR, 4 * SR) > 0.001);
  for (const [i, channel] of lost.entries()) {
    assert.ok(channel.every((v, t) => v === clean[i][t]), 'the same clean hook, including after two seconds');
  }
});
