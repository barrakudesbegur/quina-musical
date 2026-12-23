// B's lead-in (engine/src/plan/entrance.ts) and the beat kept through every gap, on the plans themselves: when B is first
// heard, what it holds back, when A is gone, and that a type turned down into a hook never plays.
import test from 'node:test';
import assert from 'node:assert/strict';
import { ENTRANCE, PHASES } from '../engine/src/config.ts';
import { carryBeat, enterB, grooveBed, planEntrance } from '../engine/src/plan/entrance.ts';
import { chooseRecipe, planTransition, type Plan } from '../engine/src/plan/planner.ts';
import { NO_CAPS, RECIPES, type PlanEvent, type RecipeId } from '../engine/src/plan/recipes.ts';
import { fakeAnalysis } from '../engine/src/landing-renders.ts';
import { seededRandom } from '../engine/src/rng.ts';

const args = { leadInSec: 2, T: 20, floor: 10, tempoRatio: 1, beatA: 0.5, beatB: 0.5, parts: ['drums', 'bass', 'vocals'] as const, ownDrumsPlay: false };

test('B rises over A while their beats agree, and on its own when they would drift apart', () => {
  assert.deepEqual(planEntrance(args), { kind: 'over', from: 18, aOutBy: 20, hold: ['drums', 'bass'] });
  const apart = planEntrance({ ...args, tempoRatio: 1.3 });
  assert.deepEqual(apart, { kind: 'handoff', from: 18, aOutBy: 18 + ENTRANCE.overlapBeats * 0.5, hold: ['bass'] }, 'alone, it keeps its own drums');
  assert.equal(planEntrance({ ...args, tempoRatio: 1.3, leadInSec: 0.6 })?.kind, 'over', 'too short to drift');
  assert.deepEqual(planEntrance({ ...args, tempoRatio: null })?.hold, ['bass'], 'over a build with no drums of its own');
  assert.equal(planEntrance({ ...args, floor: 19 })?.from, 19, 'never before there is room');
  assert.equal(planEntrance({ ...args, leadInSec: 0 }), null);
});

test('its rise ends open on the hook, with everything held back in at once', () => {
  const events = enterB({ kind: 'over', from: 18, aOutBy: 20, hold: ['drums', 'bass'] }, 20);
  const gains = events.filter((e): e is Extract<PlanEvent, { kind: 'ramp' }> => e.kind === 'ramp' && e.target === 'B.gain');
  assert.equal(gains[0].t0, 18);
  gains.slice(1).forEach((g, k) => assert.deepEqual([g.t0, g.from], [gains[k].t1, gains[k].to], 'one line, no jumps'));
  assert.deepEqual([gains.at(-1)?.t1, gains.at(-1)?.to], [20, 1]);
  const held = events.filter((e) => e.kind === 'stemLane');
  assert.deepEqual(held.map((e) => [e.part, e.at, e.until]), [['drums', 18, 20], ['bass', 18, 20]]);
  const hpf = events.filter((e): e is Extract<PlanEvent, { kind: 'ramp' }> => e.kind === 'ramp' && e.target === 'B.hpf');
  assert.deepEqual([hpf.at(-1)?.t1, hpf.at(-1)?.to], [20, 20], 'its lows are back on the hook');
});

test("a build loops the hook's groove in whole bars back from the landing", () => {
  const bed = grooveBed({ from: 11, T: 20, hookSec: 50, gB: { bar: 2, beat: 0.5, bpb: 4 } });
  assert.deepEqual(bed?.slices.map((s) => [s.at, s.offset, s.dur]), [[11, 53, 1], [12, 52, 2], [14, 52, 2], [16, 52, 2], [18, 52, 2]]);
});

test("A's drums carry the beat only where they are separated and playing", () => {
  const carry = (over: object) => carryBeat({ from: 19, T: 20, level: 1, lanes: { from: 0, to: 30, parts: ['drums', 'bass', 'vocals', 'other'] }, bars: { drums: [-12, -12, -12] }, index: 2, ...over });
  assert.equal(carry({}).length, 1);
  assert.equal(carry({ bars: { drums: [-12, -60, -12] } }).length, 0, 'no drums in that bar');
  assert.equal(carry({ lanes: { from: 0, to: 19.5, parts: ['drums'] } }).length, 0, 'not separated up to the hook');
  assert.equal(carry({ from: 20 }).length, 0, 'no gap');
});

function plans(leadInSec: number, bpmB: number, avoid: string[] = []): Plan[] {
  const a = fakeAnalysis({ songId: 1, bpm: 120, seconds: 120, hookBar: 8 });
  const b = fakeAnalysis({ songId: 2, bpm: bpmB, seconds: 120, hookBar: 16 });
  const hook = { ...b.hooks[0], leadInSec, avoid };
  const out: Plan[] = [];
  for (const [n, phase] of Object.values(PHASES).entries()) {
    for (let seed = 0; seed < 60; seed++) {
      const plan = planTransition({
        now: 10, A: { songId: 1, analysis: a, deck: { startCtx: 0, offset: a.hooks[0].downbeatSec }, landedDownbeatIndex: 8 },
        B: { songId: 2, analysis: b, stems: { [hook.id]: { parts: ['drums', 'bass', 'vocals'], groove: true } } }, hookOverride: hook, phase, rng: seededRandom(seed * 7 + n),
      });
      assert.ok(!('error' in plan));
      out.push(plan);
    }
  }
  return out;
}

test('over random draws: B is heard at its lead-in, lands on its hook, and nothing silences the room in between', () => {
  for (const bpmB of [118, 92]) {
    for (const plan of plans(1.8, bpmB)) {
      const what = `${plan.recipe} ${plan.phase} at ${bpmB}`;
      assert.ok(Math.abs(plan.b.startCtx + (plan.hook.downbeatSec - plan.b.offset) - plan.T) < 1e-9, `${what}: B is on its hook at T`);
      const recipe = RECIPES[plan.recipe as RecipeId];
      if (recipe.ownsEntrance || recipe.shape === 'S3' || recipe.shape === 'S0') continue;
      assert.ok(plan.entrance, `${what}: no entrance`);
      assert.ok(plan.T - plan.entrance.from <= 1.8 + 1e-9 && plan.b.startCtx <= plan.entrance.from + 1e-9, what);
      if (recipe.shape === 'S1' && plan.a) {
        const hole = plan.entrance.from - plan.exitAt;
        assert.ok(hole <= 0.6, `${what}: ${hole.toFixed(2)} s between A and B`);
      }
    }
  }
});

test('without a lead-in B opens on its hook, as before', () => {
  for (const plan of plans(0, 118)) assert.equal(plan.entrance, null);
});

test('a type turned down into a hook never plays into it, and something always does', () => {
  const avoid = ['R1', 'R2', 'R7'];
  for (const plan of plans(1, 118, avoid)) assert.ok(!avoid.includes(plan.recipe), plan.recipe);
  const all = Object.keys(RECIPES);
  assert.equal(chooseRecipe({ hasA: true, phase: PHASES.mid, rng: seededRandom(1), caps: NO_CAPS, avoid: all }).id, 'R1', 'with every type turned down, the Slam cut');
});
