// The Blend's plan in TypeScript (engine/src/audio/stretch/) against tools/prep/stretch.py on real songs of the 2026
// repertoire and on the synthetic song: the section, the tempo choice, the grid, the anchors, the time map, the
// request block, the stem window, and every Rubber Band call with its lengths and key frames, all to the bit.
// The expected values are stretch.py's own (tests/support/blend-fixtures.py writes blend-golden.json).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import type { StemsMeta } from '../engine/src/analysis.ts';
import {
  BlendPlanError, blendAnchors, blendPlan, checkBlendAnalysis, chooseMultiple, requestBlock, stemsWindowFor, type BlendAnalysis,
} from '../engine/src/audio/stretch/blend-plan.ts';
import { CONTEXT_SEC, SAMPLE_RATE } from '../engine/src/audio/stretch/blend-plan.ts';
import { round6, roundHalfEven } from '../engine/src/audio/stretch/numeric.ts';
import { mappedJobs, piecewiseJobs } from '../engine/src/audio/stretch/rbcore.ts';
import { synthSong } from './support/blend-synth.ts';

interface Call { channels: number; inLen: number; outLen: number; keyframes: [number, number][] | null; engine: string }
interface Case {
  song: number;
  hook: string;
  toBpm: number;
  bars: number;
  afterBars: number;
  error?: string;
  plan: Record<string, unknown> & { section: Record<string, unknown>; choice: Record<string, unknown> };
  anchors: Record<string, unknown>;
  render: {
    request: Record<string, unknown>;
    durationSec: number;
    downbeatsSec: number[];
    beatsSec: number[];
    timeMap: [number, number][];
    stemsWindow: { startSample: number; lengthSamples: number } | null;
    parts: string[];
  };
  calls: Call[];
  analysis?: BlendAnalysis;
  stemsMeta?: StemsMeta;
}
const golden = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, 'support', 'blend-golden.json'), 'utf8')) as { real: Case[]; synthetic: Case[] };
const synth = synthSong();
const cases = [
  ...golden.real.map((c) => ({ ...c, analysis: checkBlendAnalysis(c.analysis), stemsMeta: c.stemsMeta as StemsMeta })),
  ...golden.synthetic.map((c) => ({ ...c, analysis: synth.analysis, stemsMeta: synth.stemsMeta })),
];

test('the golden file covers direct, half and double time, a clamped pre-roll and post-roll, and an unreachable tempo', () => {
  const modes = new Set(cases.filter((c) => !c.error).map((c) => c.plan.choice.mode));
  assert.deepEqual([...modes].sort(), ['direct', 'double', 'half']);
  assert.ok(cases.some((c) => c.error));
  assert.ok(cases.some((c) => !c.error && c.plan.startSrc === 0), 'a pre-roll clamped at the song start');
  assert.ok(cases.some((c) => !c.error && c.plan.endSrc === c.analysis.source.durationSec), 'a post-roll clamped at the song end');
});

for (const c of cases) {
  const name = `song ${c.song} ${c.hook} at ${c.toBpm} BPM, ${c.bars}+${c.afterBars} bars`;
  if (c.error) {
    test(`${name}: out of reach, as in stretch.py`, () => {
      assert.throws(() => blendPlan(c.analysis, c.hook, c.toBpm, c.bars, c.afterBars), BlendPlanError);
    });
    continue;
  }
  test(`${name}: the plan is stretch.py's`, () => {
    const p = blendPlan(c.analysis, c.hook, c.toBpm, c.bars, c.afterBars);
    const { k0, k1, bars, afterBars, beatsPerBar, totalBeats, localBpm } = p.section;
    assert.deepEqual({ k0, k1, bars, afterBars, beatsPerBar, totalBeats, localBpm }, c.plan.section);
    const { multiple, ratio, ok, mode, effectiveBpm } = p.choice;
    assert.deepEqual({ multiple, ratio, ok, mode, effectiveBpm }, c.plan.choice);
    for (const key of ['effectiveBpm', 'beatOut', 'outDownbeats', 'outEnd', 'startSrc', 'endSrc', 'timeMap', 'gridBeats'] as const) {
      assert.deepEqual(p[key], c.plan[key], key);
    }
    assert.deepEqual(blendAnchors(p), c.anchors);
  });
  test(`${name}: the render's request block, grid, time map and stem window are stretch.py's`, () => {
    const p = blendPlan(c.analysis, c.hook, c.toBpm, c.bars, c.afterBars);
    const { mode, tempoMultiple, targetBeatSec, startSec, firstDownbeatSec, hookSec, endSec, durationSec } = requestBlock(p, c.toBpm);
    assert.deepEqual({ mode, tempoMultiple, targetBeatSec, startSec, firstDownbeatSec, hookSec, endSec }, c.render.request);
    assert.equal(durationSec, c.render.durationSec);
    assert.deepEqual(p.outDownbeats.map(round6), c.render.downbeatsSec);
    assert.deepEqual(p.gridBeats.map(round6), c.render.beatsSec);
    assert.deepEqual(p.timeMap.map(([o, s]) => [round6(o), round6(s)]), c.render.timeMap);
    const anchors = blendAnchors(p);
    const window = stemsWindowFor(c.stemsMeta, anchors.startSample, anchors.endSample);
    assert.deepEqual(window && { startSample: window.startSample, lengthSamples: window.lengthSamples }, c.render.stemsWindow);
  });
  test(`${name}: the Rubber Band calls are stretch.py's (lengths, key frames, engines)`, () => {
    assert.deepEqual(c.render.parts, ['mix', 'drums', 'bass', 'vocals', 'other']);
    const anchors = blendAnchors(blendPlan(c.analysis, c.hook, c.toBpm, c.bars, c.afterBars));
    const cut = () => [0, 1].map(() => new Float32Array(anchors.a1 - anchors.a0));
    const sliced = piecewiseJobs([...cut(), ...cut()], SAMPLE_RATE, anchors.src, anchors.out, 'r3short', CONTEXT_SEC).jobs;
    const smooth = mappedJobs([...cut(), ...cut()], SAMPLE_RATE, anchors.src, anchors.out, 'r3').jobs;
    const asCall = (j: (typeof sliced)[number]): Call => ({ channels: j.chans.length, inLen: j.chans[0].length, outLen: j.outLen, keyframes: j.keyframes, engine: j.engine });
    // stretch.py: the mix and drums sliced (piece by piece, a stereo pair each), then bass, vocals and other mapped.
    assert.deepEqual(sliced.map(asCall), c.calls.slice(0, sliced.length));
    assert.deepEqual(smooth.map(asCall), c.calls.slice(sliced.length, sliced.length + smooth.length));
    assert.equal(c.calls.length, sliced.length + smooth.length + 1, 'stretch.py also maps `other`');
  });
}

test('chooseMultiple: direct inside ±8%, else half or double inside it, else the closest, not ok', () => {
  assert.equal(chooseMultiple(120, 128).mode, 'direct');
  assert.equal(chooseMultiple(120, 240).mode, 'half');
  assert.equal(chooseMultiple(120, 61).mode, 'double');
  const none = chooseMultiple(120, 150);
  assert.equal(none.ok, false);
  assert.equal(none.mode, 'direct'); // 150/120 is closer than 75/120 or 300/120
});

test('roundHalfEven and round6 round as Python does', () => {
  assert.deepEqual([0.5, 1.5, 2.5, -0.5, -1.5, 2.4999, 2.5001].map(roundHalfEven), [0, 2, 2, -0, -2, 2, 3]);
  assert.equal(round6(0.0078125), 0.007812); // a true tie: Python keeps the even digit
  assert.equal(round6(0.0234375), 0.023438);
  assert.equal(round6(14.8563484), 14.856348);
});

test('checkBlendAnalysis names the field the plan cannot use', () => {
  assert.throws(() => checkBlendAnalysis({ ...synth.analysis, downbeatBeatIndex: [0] }), /downbeatBeatIndex/);
  assert.throws(() => checkBlendAnalysis({ ...synth.analysis, tempo: {} }), /tempo\.bpm/);
});

test('a hook on another beat of its bar: the render says where that beat sounds, not its downbeat', () => {
  const c = cases.find((x) => !x.error && x.bars === 8)!;
  const at = c.analysis.hooks.find((h) => h.id === c.hook)!;
  const down = c.analysis.downbeats[at.downbeatIndex!];
  const bar = c.analysis.downbeats[at.downbeatIndex! + 1] - down;
  const hookSec = (offset: number) => {
    const analysis = { ...c.analysis, hooks: [{ ...at, downbeatSec: down + offset }] };
    const plan = blendPlan(analysis, c.hook, c.toBpm, c.bars, c.afterBars);
    return { sec: requestBlock(plan, c.toBpm).hookSec, plan };
  };
  const on = hookSec(0);
  const outBar = on.plan.outDownbeats[on.plan.section.bars + 1] - on.plan.outDownbeats[on.plan.section.bars];
  assert.equal(hookSec(0.001).sec, on.sec, 'on its downbeat');
  assert.ok(Math.abs(hookSec(bar / 2).sec - on.sec - outBar / 2) < 1e-5, 'half a bar after it');
  const before = on.plan.section.downbeats[on.plan.section.bars - 1];
  assert.ok(Math.abs(hookSec((before - down) / 4).sec - (on.sec - (on.sec - on.plan.outDownbeats[on.plan.section.bars - 1]) / 4)) < 1e-5, 'a quarter of a bar before it');
});
