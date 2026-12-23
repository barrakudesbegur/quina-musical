// The outgoing song finishes its sentence (engine/src/plan/lines.ts): where its voice goes, what a landing that cuts it
// costs, and its voice alone finishing it, never over the new song's landing.
import test from 'node:test';
import assert from 'node:assert/strict';
import { LINES, PHASES } from '../engine/src/config.ts';
import { cutLine, finishLine, lineCost, voiceGoneAt, type Lines } from '../engine/src/plan/lines.ts';
import { planTransition, type Plan } from '../engine/src/plan/planner.ts';
import { ramp, type PlanEvent } from '../engine/src/plan/recipes.ts';
import { fakeAnalysis } from '../engine/src/landing-renders.ts';
import { seededRandom } from '../engine/src/rng.ts';

const lines: Lines = [[10, 14], [14.5, 18]];

test('a sentence is cut only when something of it is really lost', () => {
  assert.equal(cutLine(lines, 12)?.left, 2);
  assert.equal(cutLine(lines, 14.2), null, 'between two');
  assert.equal(cutLine(lines, 13.9), null, 'as good as over');
  assert.equal(cutLine(lines, 14.6), null, 'the next one had only just started');
  assert.equal(cutLine(null, 12), null, 'nobody knows');
});

test('a cut costs less when the voice has room to finish', () => {
  assert.deepEqual([lineCost(lines, 14.2, 0), lineCost(lines, 12.5, 3), lineCost(lines, 12.5, 1), lineCost(lines, 10.5, 9)], [0, LINES.finishCost, LINES.cutCost, LINES.cutCost]);
});

test("A's voice is gone at the first thing that takes it", () => {
  const fade = ramp('A.gain', 10, 11, 1, 0.0001);
  assert.equal(voiceGoneAt([fade], 9, 12), 10.5);
  assert.equal(voiceGoneAt([fade, ramp('A.rate', 9.5, 10.5, 1, 0.02)], 9, 12), 9.8, 'a brake');
  const out = { kind: 'stemLane', deck: 'A', part: 'vocals', at: 9.4, until: 12, direct: [[9.4, 0], [9.5, -1]] } as const;
  assert.equal(voiceGoneAt([out], 9, 12), 9.5, 'taken out of the mix');
  assert.equal(voiceGoneAt([{ ...out, solo: [[9.4, 0], [9.5, 1], [11.5, 1], [11.6, 0]] }], 9, 12), 11.5, 'but singing on alone');
});

test('its voice finishes alone, and leaves the moves that use it themselves', () => {
  const lanes = { from: 0, to: 60, parts: ['drums', 'bass', 'vocals', 'other'] as const };
  const args = { gone: 20, until: 21.5, level: 1, lanes, events: [] as PlanEvent[] };
  const [voice] = finishLine(args);
  assert.ok(voice?.kind === 'stemLane' && voice.part === 'vocals');
  assert.ok(voice.at < 20 && voice.until > 21.5 && voice.solo?.at(-1)?.[1] === 0);
  assert.equal(voiceGoneAt([ramp('A.gain', 19.5, 20.5, 1, 0.0001), voice], 19, 22), 20, 'the deck itself still leaves when it did');
  assert.deepEqual(finishLine({ ...args, lanes: null }), []);
  assert.deepEqual(finishLine({ ...args, events: [ramp('A.rate', 19, 20, 1, 0.02)] }), []);
});

/** Transitions out of a song singing sentences of `long` seconds with a breath of 0.4 s between them. */
function plans(long: number, known: boolean): Plan[] {
  const a = fakeAnalysis({ songId: 1, bpm: 120, seconds: 120, hookBar: 8 });
  const b = fakeAnalysis({ songId: 2, bpm: 104, seconds: 120, hookBar: 16 });
  const sung = Array.from({ length: Math.floor(110 / (long + 0.4)) }, (_, k): [number, number] => [k * (long + 0.4) + 0.7, k * (long + 0.4) + 0.7 + long]);
  const start = a.hooks[0].downbeatSec;
  return Object.values(PHASES).flatMap((phase, n) => Array.from({ length: 50 }, (_, seed) => {
    const plan = planTransition({
      now: 10, phase, rng: seededRandom(seed * 11 + n), hookOverride: b.hooks[0], B: { songId: 2, analysis: b },
      A: { songId: 1, analysis: a, deck: { startCtx: 0, offset: start }, landedDownbeatIndex: 8, lines: known ? sung : null, lanes: { fromSec: 0, toSec: 118, parts: ['drums', 'bass', 'vocals', 'other'] } },
    });
    assert.ok(!('error' in plan));
    // Judged on the plan itself, whether or not the planner knew the sentences.
    const gone = voiceGoneAt(plan.events, plan.spinStart + 0.41, plan.a?.stopAt ?? plan.exitAt);
    const voice = plan.events.find((e) => e.kind === 'stemLane' && e.deck === 'A' && e.part === 'vocals' && e.solo);
    const sangTo = voice?.kind === 'stemLane' ? Math.max(gone, voice.solo?.filter(([, v]) => v > 0.05).at(-1)?.[0] ?? gone) : gone;
    return { ...plan, cutsLineSec: cutLine(sung, start + sangTo)?.left ?? null };
  }));
}

test('knowing the sentences, far fewer are cut, and the voice is over before the landing', () => {
  for (const long of [2.6, 3.5]) {
    const share = (known: boolean) => { const all = plans(long, known); return all.filter((p) => p.cutsLineSec != null).length / all.length; };
    const [before, after] = [share(false), share(true)];
    assert.ok(after < before / 2, `${long} s: ${(100 * before).toFixed(0)}% cut before, ${(100 * after).toFixed(0)}% now`);
  }
  for (const plan of plans(3.5, true)) {
    for (const e of plan.events) if (e.kind === 'stemLane' && e.deck === 'A' && e.part === 'vocals') assert.ok((e.solo?.filter(([, v]) => v > 0.05).at(-1)?.[0] ?? 0) <= plan.T + 1e-6, `${plan.recipe}: A sings over B's landing`);
  }
});
