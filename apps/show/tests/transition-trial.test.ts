// A transition tried in the hook editor (engine/src/transitions/): its press and its plan are the show machine's own, for
// the same pair, Pace, Phase and draw; hearing it again keeps the draw; and its picture says what sounds, where.
import test from 'node:test';
import assert from 'node:assert/strict';
import { PHASE_NAMES, firstPlaySec } from '@quina/protocol';
import { planTransition, type Plan } from '../engine/src/plan/planner.ts';
import { ramp, set, sfx, synth, type PlanEvent } from '../engine/src/plan/events.ts';
import type { RecipeId } from '../engine/src/plan/recipes.ts';
import { drawPlan, firstChange, pressAfterLanding, previewStart, tryRequest, type Decoded } from '../engine/src/transitions/trial.ts';
import { blocksOf, rowsOf, type Block } from '../engine/src/transitions/blocks.ts';
import type { ShowPlan } from '../engine/src/show/show.ts';
import { HAS_DATA } from './support/data.ts';
import { analyses, setup, songs } from './support/harness.ts';

const skip = !HAS_DATA && 'no prepared songs here';
const NOTHING: Decoded = { stems: () => null, signatures: () => [], blend: () => null };

test('the press and the plan are the show machine’s, for the same pair, Pace, Phase and draw', { skip }, () => {
  let compared = 0;
  for (const [k, phase] of PHASE_NAMES.entries()) {
    for (const pace of [11, 14]) {
      const [a, b] = [songs[(k * 7 + pace) % songs.length].id, songs[(k * 13 + pace + 5) % songs.length].id];
      if (a === b) continue;
      const h = setup({ seed: k * 10 + pace, fixedQueue: [a, b, ...songs.map((s) => s.id).filter((id) => id !== a && id !== b)], settings: { pace, paceLocked: true, autoAdvance: true } });
      h.show.phaseName = () => phase;
      h.send('unlock');
      h.send('next');
      h.until(() => h.show.current?.songId === a && h.show.status === 'playing');
      const cur = h.show.current;
      const landedAt = h.show.landings.at(-1)?.T ?? NaN;
      const autoAt = h.show.timers.autoAt;
      const analysis = analyses.get(a);
      const hook = analysis?.hooks.find((x) => x.id === cur?.hookId);
      if (!cur || !analysis || !hook || autoAt == null) continue;
      // A song's first play in the Game has the longer slot (D174), as every song of a first round.
      const slot = firstPlaySec(pace);
      const press = pressAfterLanding(analysis, hook, { pace: slot, phase });
      assert.ok(Math.abs(landedAt + press - autoAt) < 1e-3, `${a} → ${b}, ${phase} ${pace}: ${press.toFixed(3)} against ${(autoAt - landedAt).toFixed(3)}`);
      const history = [...h.show.history];
      const out = h.until(() => h.show.transition != null);
      const theirs = out.flatMap((e) => (e.type === 'startTransition' ? [e.plan] : []))[0] as ShowPlan;
      const bAnalysis = analyses.get(b);
      const bHook = bAnalysis?.hooks.find((x) => x.id === theirs.hook.id);
      assert.ok(bAnalysis && bHook);
      const ours = planTransition(tryRequest({ id: a, analysis, hook }, { id: b, analysis: bAnalysis, hook: bHook }, { asked: null, phase, pace: slot, seed: theirs.seed, history }, { startCtx: cur.startCtx, offset: cur.offset }, theirs.now, NOTHING));
      assert.ok(!('error' in ours));
      assert.deepEqual([ours.recipe, ours.T, ours.b.startCtx, ours.landing, ours.impact, ours.events.length], [theirs.recipe, theirs.T, theirs.b.startCtx, theirs.landing, theirs.impact, theirs.events.length]);
      compared++;
    }
  }
  assert.ok(compared >= 6, `${compared} pairs compared`);
});

const plan = (over: Partial<Plan>): Plan => ({ spinStart: 5, T: 14, exitAt: 12, a: { songId: 1, exitStart: 11, stopAt: 14 }, b: { startCtx: 13 }, events: [], ...over }) as Plan;

test('a try starts 4 s before the first thing that changes, never before A’s own hook', () => {
  assert.equal(firstChange(plan({})), 11);
  assert.equal(previewStart(plan({})), 7);
  assert.equal(previewStart(plan({ events: [{ kind: 'stems', deck: 'B', at: 9, until: 11, parts: {} }] })), 5, 'a layer of B');
  assert.equal(previewStart(plan({ events: [synth('claps', { times: [8, 9], level: 1 })] })), 4, 'a build');
  assert.equal(previewStart(plan({ events: [sfx('whoosh', 5)] })), 7, 'the drum starting isn’t the transition');
  assert.equal(previewStart(plan({ a: { songId: 1, exitStart: 2, stopAt: 3 } })), 0);
});

test('heard again, the draw stays; its type is asked for only when the show would now choose another', () => {
  const asks: (RecipeId | null)[] = [];
  const show = (chosen: RecipeId) => (asked: RecipeId | null) => {
    asks.push(asked);
    return plan({ recipe: asked ?? chosen });
  };
  assert.equal(drawPlan(show('R1'), null).recipe, 'R1');
  assert.equal(drawPlan(show('R1'), 'R1').recipe, 'R1');
  assert.deepEqual(asks, [null, null]);
  assert.equal(drawPlan(show('R7'), 'R1').recipe, 'R1');
  assert.deepEqual(asks.slice(2), [null, 'R1']);
  assert.throws(() => drawPlan(() => ({ error: 'noHook' }), null), /too near the end/);
});

const names = (blocks: readonly Block[]) => blocks.map((b) => `${b.track} ${b.name} ${b.from}–${Math.round(b.to * 100) / 100}`);

test('a transition’s blocks: what happens to each song and the effects, each for as long as it sounds', () => {
  const events: PlanEvent[] = [
    ramp('A.gain', 5, 5.4, 1, 1),
    ramp('A.hpf', 10, 12, 20, 450, 'exp'), set('A.hpf', 12, 20),
    { kind: 'stemLane', deck: 'A', part: 'vocals', at: 11, until: 12, direct: [[11, 0], [11.01, -1]], echo: [[11, 0], [11.01, 1]] },
    { kind: 'stemLane', deck: 'B', part: 'drums', at: 13, until: 14, direct: [[13, -1], [14, -1]] },
    { kind: 'blend', deck: 'B', at: 9, until: 13, fileAt: 0, parts: { drums: { from: 0, to: 1, t0: 9, t1: 10 }, bass: { from: 0, to: 1, t0: 9, t1: 10 } } },
    synth('kicks', { times: [10, 10.5, 11], level: 1 }), sfx('boom', 14), synth('impact', { at: 14, level: 1 }),
  ];
  assert.deepEqual(names(blocksOf(plan({ events }), () => 2)), [
    'b Drums + bass, tempo-matched 9–13', 'a Bass fades away 10–12', 'fx Kicks 10–11.35', 'a Voice into an echo 11.01–12', 'b No drums 13–14', 'fx Boom 14–16', 'fx Impact 14–15.2',
  ]);
});

test('a send lasts until it’s shut or the song is gone, and a part heard alone isn’t also missing', () => {
  const lane = { kind: 'stemLane', deck: 'A', part: 'vocals', at: 10, until: 12 } as const;
  const events: PlanEvent[] = [
    ramp('A.echoSend', 10, 10.25, 0, 0.5), ramp('A.reverbSend', 11, 11.5, 0, 0.5), set('A.reverbSend', 12, 0),
    { ...lane, direct: [[10, 0], [10.05, -1]] }, { ...lane, direct: [[10, 0]], solo: [[10, 0], [10.05, 1]] },
  ];
  assert.deepEqual(names(blocksOf(plan({ events }), () => 1)), ['a Echo 10–14', 'a Voice alone 10.05–12', 'a Reverb 11–12']);
});

test('blocks that overlap, or whose names would, go on rows of their own', () => {
  const at = (from: number, to: number): Block => ({ track: 'fx', name: 'x', from, to });
  assert.deepEqual(rowsOf([at(0, 4), at(1, 2), at(4, 5), at(2, 3)], () => 0), [0, 1, 0, 1]);
  assert.deepEqual(rowsOf([at(0, 1), at(1.5, 2)], () => 2), [0, 1], 'a short block’s name needs its room');
});

test('every plan of the show has a picture, and every block of it sounds before B plays alone', { skip }, () => {
  let blocks = 0;
  for (const [k, phase] of PHASE_NAMES.entries()) {
    for (let seed = 0; seed < 25; seed++) {
      const [a, b] = [songs[(k * 7 + seed) % songs.length], songs[(k * 13 + seed * 3 + 5) % songs.length]].map(({ id }) => {
        const analysis = analyses.get(id);
        const hook = analysis?.hooks.find((h) => h.valid && h.downbeatSec > 10 && h.downbeatSec < analysis.source.durationSec - 60);
        return analysis && hook && { id, analysis, hook: { ...hook, leadInSec: 1.5 } };
      });
      if (!a || !b || a.id === b.id) continue;
      const now = pressAfterLanding(a.analysis, a.hook, { pace: 14, phase });
      const drawn = planTransition(tryRequest(a, b, { asked: null, phase, pace: 14, seed, history: [] }, { startCtx: 0, offset: a.hook.downbeatSec }, now, NOTHING));
      if ('error' in drawn) continue;
      assert.ok(previewStart(drawn) < drawn.T);
      for (const block of blocksOf(drawn, () => 1)) {
        blocks++;
        assert.ok(block.to > block.from && block.from >= drawn.spinStart - 0.01 && block.from <= drawn.T + 2, `${drawn.recipe}: ${names([block])}`);
      }
    }
  }
  assert.ok(blocks > 200, `${blocks} blocks`);
});
