// The transition playground (engine/src/transitions/): its press and its plan are the show machine's own, for the same
// pair, Pace, Phase and draw; its list is every transition the engine draws; and it says why one can't play.
import test from 'node:test';
import assert from 'node:assert/strict';
import { PHASE_NAMES, firstPlaySec } from '@quina/protocol';
import { NO_CAPS, RECIPES, type Caps } from '../engine/src/plan/recipes.ts';
import { planTransition, transitionCaps } from '../engine/src/plan/planner.ts';
import { PHASES } from '../engine/src/config.ts';
import { heardFrom, pressAfterLanding, tryRequest, type Decoded } from '../engine/src/transitions/trial.ts';
import { TYPE_IDS, chances, isTypeId, planWords, whyFellBack, whyImpossible, type PairFacts } from '../engine/src/transitions/types.ts';
import { landingOf, withLanding } from '../engine/src/audition/review.ts';
import type { AuditionAnalysis } from '../engine/src/audition/song-data.ts';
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
      const h = setup({ seed: k * 10 + pace, fixedQueue: [a, b, ...songs.map((s) => s.id).filter((id) => id !== a && id !== b)], settings: { pace, phaseOverride: phase, paceLocked: true, autoAdvance: true } });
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

test('a try starts a few seconds before the press, or at A’s landing', () => {
  assert.equal(heardFrom(9, 'short'), 5);
  assert.equal(heardFrom(2, 'short'), 0);
  assert.equal(heardFrom(9, 'whole'), 0);
});

test('the list is every transition the engine can draw', () => {
  assert.deepEqual([...TYPE_IDS].sort(), Object.values(RECIPES).filter((r) => r.implemented && r.shape !== 'S0').map((r) => r.id).sort());
  for (const phase of Object.values(PHASES)) for (const id of Object.keys(phase.weights)) assert.ok(isTypeId(id), id);
  assert.ok(!isTypeId('FADE') && !isTypeId(null));
});

const ALL: Caps = { blend: true, aLanes: { from: 0, to: 100, parts: ['drums', 'bass', 'vocals', 'other'] }, chop: { from: 'stem', offset: 0 }, blendVocals: true };
const facts = (over: Partial<PairFacts> = {}): PairFacts => ({ caps: ALL, aBpm: 120, bBpm: 118, pair: 'tight', aParts: true, bParts: true, blendError: null, ...over });

test('a type that can’t play says why, in words', () => {
  for (const id of TYPE_IDS) assert.equal(whyImpossible(id, facts()), null, id);
  const none = { caps: NO_CAPS, pair: 'none' as const, bBpm: 80 };
  assert.match(whyImpossible('R8', facts(none)) ?? '', /A is at 120, B at 80 \(50%; the most is 8%\)/);
  assert.match(whyImpossible('R8', facts({ caps: { ...ALL, blend: false }, bParts: false })) ?? '', /B’s drums, bass and voice aren’t separated/);
  assert.match(whyImpossible('D10', facts({ caps: { ...ALL, blend: false }, blendError: "song 12 at 101.27 BPM can't reach 118.94 BPM" })) ?? '', /^Just before its hook, B isn’t within 8%/);
  assert.match(whyImpossible('D8', facts({ caps: { ...ALL, aLanes: null }, aParts: false })) ?? '', /^A’s drums, bass and voice/);
  assert.match(whyImpossible('D16', facts({ caps: { ...ALL, blendVocals: false }, pair: 'direct', bBpm: 112 })) ?? '', /within 4% \(here 7%\)/);
  assert.match(whyImpossible('D16', facts({ caps: { ...ALL, blendVocals: false } })) ?? '', /keys don’t agree/);
  assert.match(whyImpossible('D11', facts({ caps: { ...ALL, chop: null } })) ?? '', /doesn’t sing right on its hook/);
  assert.equal(whyImpossible('R1', facts(none)), null, 'a cut needs nothing');
});

test('a fallback names both and the reason; the asked one, or the show’s pick, needs none', () => {
  const plan = { recipe: 'R7' as const, recipeName: 'Build & land', a: { songId: 1, stopAt: 1, exitStart: 1 }, window: { dMin: 3, dTarget: 7, dMax: 11 } };
  assert.equal(whyFellBack('R7', plan, facts()), null);
  assert.equal(whyFellBack(null, plan, facts()), null);
  assert.match(whyFellBack('D11', plan, facts({ caps: { ...ALL, chop: null } })) ?? '', /^«Vocal-chop build» can’t play here\. B doesn’t sing.*The show plays «Build & land» instead\.$/);
  assert.match(whyFellBack('D8', plan, facts()) ?? '', /None of A’s bars in reach/);
  assert.match(whyFellBack('D15', plan, facts()) ?? '', /A isn’t singing/);
  assert.match(whyFellBack('R1', { ...plan, a: null }, facts()) ?? '', /A ended before the Spin/);
});

test('the chances are the Phase’s weights over what the pair can play', () => {
  const all = chances(PHASES.mid, ALL);
  assert.ok(Math.abs([...all.values()].reduce((x, y) => x + y, 0) - 1) < 1e-9);
  assert.equal(all.get('R10'), 0, 'the power-down waits for the final Phase');
  const few = chances(PHASES.mid, NO_CAPS);
  assert.equal(few.get('R8'), 0);
  assert.ok((few.get('R7') ?? 0) > (all.get('R7') ?? 0));
});

test('a candidate nobody approved plays as it would be derived: its bars, its pickup, and what the plan says of it', { skip }, () => {
  const a = songs.map((s) => analyses.get(s.id)).find((x) => x?.tempo.isStable && x.tempo.beatsPerBar === 4 && x.downbeats.length > 40) as unknown as AuditionAnalysis;
  const beats = a.downbeatBeatIndex ?? [];
  const tried = withLanding(a, { beat: beats[20] + 1, pickupBeats: 1 });
  assert.equal(tried.hook.downbeatSec, a.beats[beats[20] + 1]);
  assert.equal(tried.analysis.downbeats[tried.hook.downbeatIndex], tried.hook.downbeatSec);
  assert.ok(Math.abs(tried.hook.pickupSec - (tried.hook.barSecLocal ?? 0) / 4) < 1e-9);
  // The hook it has is that hook, with what the prep measured.
  const own = a.hooks.find((h) => h.valid && (h.pickupBeats ?? 0) === 0);
  if (own) {
    const same = withLanding(a, landingOf(a, {}, { id: 'x', bar: 0, downbeatSec: own.downbeatSec, score: 1, evidence: { chorus: 0, jump: 0, vocal: 0 }, suggestedTag: 'best' }));
    assert.deepEqual([same.analysis, same.hook], [a, own]);
  }
  const b = { id: a.songId, analysis: tried.analysis, hook: tried.hook };
  const first = songs.map((s) => analyses.get(s.id)).find((x) => x && x.songId !== a.songId && x.hooks.some((h) => h.valid && h.downbeatSec < x.source.durationSec - 60));
  const hook = first?.hooks.find((h) => h.valid && h.downbeatSec < first.source.durationSec - 60);
  assert.ok(first && hook);
  const out = { id: first.songId, analysis: first, hook };
  const request = tryRequest(out, b, { asked: 'R1', phase: 'mid', pace: 14, seed: 3, history: [] }, { startCtx: 0, offset: hook.downbeatSec }, 8, NOTHING);
  const plan = planTransition(request);
  assert.ok(!('error' in plan));
  assert.equal(plan.hook.id, tried.hook.id);
  assert.ok(Math.abs(plan.b.offset + (plan.T - plan.b.startCtx) - tried.hook.downbeatSec) < 1e-6, 'its hook sounds at the landing');
  assert.deepEqual(planWords(plan).map((w) => w.label).slice(0, 2), ['The Spin', 'It lands']);
  assert.equal(transitionCaps(request.A, request.B, tried.hook, null).caps.blend, false);
});
