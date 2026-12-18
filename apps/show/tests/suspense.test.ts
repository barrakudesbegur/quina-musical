// Suspense: the presenters hold a transition open. Over A, A plays on under the build (Q9: no phrase loop) and Repeats if
// it reaches its end; else the loop on B's grid is bar-exact and builds. A release lands B's hook on one of A's phrase
// ends, or on the first free bar line; the show schedules the bars ahead, releases by itself after
// SUSPENSE.autoReleaseSec, and Back or Hold cancel it like a Spin. The drum coasts and brakes onto the card.
import { dataTest as test } from './support/data.ts';
import assert from 'node:assert/strict';
import { barSpan, openSuspense, suspenseBar, suspenseIntensity, suspenseTease, releaseSuspense, type ABar, type SuspenseA, type SuspenseOpen } from '../engine/src/plan/suspense.ts';
import { eventStart, type Plan } from '../engine/src/plan/planner.ts';
import { PHASES } from '../engine/src/plan/phases.ts';
import { usableHooks } from '../engine/src/plan/hooks.ts';
import { deckTimeline, type DeckClock } from '../engine/src/plan/timeline.ts';
import { repeatSeam, seamAt, type RepeatSeam } from '../engine/src/plan/repeat.ts';
import { coastSpin, landingBrake, positionAt, velocityAt } from '../engine/src/wheel/solver.ts';
import { PLANNER, REPEAT, SUSPENSE } from '../engine/src/config.ts';
import { seededRandom } from '../engine/src/rng.ts';
import type { PlanEvent } from '../engine/src/plan/recipes.ts';
import { setup, analyses } from './support/harness.ts';
import type { Effect } from '../engine/src/show/show.ts';

const ids = [...analyses.keys()];
const analysisOf = (id: number) => {
  const a = analyses.get(id);
  assert.ok(a, `no analysis for ${id}`);
  return a;
};
/** When an event stops sounding (or its last scheduled moment). */
function eventEnd(e: PlanEvent): number {
  switch (e.kind) {
    case 'ramp':
      return e.t1;
    case 'synth': {
      const p = e.params;
      return 't1' in p ? p.t1 : 'at' in p ? p.at : Math.max(...p.times);
    }
    default:
      return eventStart(e);
  }
}
const opened = (x: SuspenseOpen | { error: string }): SuspenseOpen => {
  assert.ok(!('error' in x), 'error' in x ? x.error : '');
  return x;
};
/** A as the show gives it to a Suspense at `now`: its Repeat's seam (here from the file's start to its end, or `seam`)
 * and when its next seam comes. */
const songA = (songId: number, deck: DeckClock, landedDownbeatIndex: number | null, now: number, seam?: RepeatSeam): SuspenseA => {
  const analysis = analysisOf(songId);
  const repeat = seam ?? repeatSeam(analysis.source.durationSec, null, REPEAT.xfadeSec);
  return { songId, analysis, deck, landedDownbeatIndex, repeat: { seam: repeat, firstAt: seamAt(deck, repeat, now + REPEAT.aheadSec + 0.05) } };
};
const phraseBar = (index: number, landed: number) => (((index - landed) % SUSPENSE.phraseBars) + SUSPENSE.phraseBars) % SUSPENSE.phraseBars;

test("over A: A plays on under the build (Q9, no phrase loop); every bar of the build sits on A's next downbeat, builds up and thins A out", () => {
  const rng = seededRandom(11);
  let over = 0;
  let fills = 0;
  let checked = 0;
  for (let n = 0; n < 300; n++) {
    const aId = ids[Math.floor(rng() * ids.length)];
    let bId = ids[Math.floor(rng() * ids.length)];
    if (bId === aId) bId = ids[(ids.indexOf(aId) + 1) % ids.length];
    const A = analysisOf(aId);
    const aHook = usableHooks(A)[0];
    const deck = { startCtx: 100, offset: aHook.downbeatSec, rate: 1 };
    const now = 100 + 2 + rng() * 20;
    const phase = [PHASES.early, PHASES.mid, PHASES.late, PHASES.final][n % 4];
    const open = opened(openSuspense({ now, phase, rng, A: songA(aId, deck, aHook.downbeatIndex, now), B: { songId: bId, analysis: analysisOf(bId) } }));
    const overA = open.overA;
    assert.ok(overA, 'a song with phrases to count plays on under the build');
    over++;
    assert.equal(open.a, null, 'A does not leave');
    assert.ok(open.loopStart >= open.spinStart + PLANNER.afterDuckSec - 1e-9, 'the build starts after the duck');
    const tl = deckTimeline(A, deck, aHook.downbeatIndex);
    const first = A.downbeats.findIndex((d) => tl.ctxAt(d) >= open.spinStart + PLANNER.afterDuckSec - 1e-9);
    assert.ok(Math.abs(tl.ctxAt(A.downbeats[first]) - open.loopStart) < 1e-9, "on A's first downbeat after the duck");
    for (const e of open.events) assert.ok(eventStart(e) >= open.spinStart - 1e-9);
    // As many bars as reach past the auto-release (19 or more here: a slow intro has long ones).
    for (let k = 0; k < Math.min(20, overA.bars.length - 1); k++) {
      const { t0, t1, pass, j } = barSpan(open, k);
      // On A's next downbeat as it plays on, in the pass of its Repeat it is in; its place in A's phrase from the hook.
      const bar: ABar = overA.bars[k];
      checked++;
      assert.equal(pass, bar.run);
      if (bar.index >= 0) {
        assert.ok(Math.abs(t0 - deckTimeline(A, overA.runs[bar.run]).ctxAt(A.downbeats[bar.index])) < 1e-9, `bar ${k} on A's downbeat`);
        if (bar.run === 0) assert.equal(bar.index, first + k, "A's bars one after another: no jump back");
        assert.equal(j, phraseBar(bar.index, aHook.downbeatIndex));
      } else {
        // A reached its end (here its file's) within the bars: a bar of A's length where it has no downbeat.
        fills++;
        assert.equal(j, -1);
        assert.ok(t1 - t0 <= 1.5 * A.tempo.barSecMedian + 1e-6, `a fill bar of ${(t1 - t0).toFixed(2)} s`);
      }
      const events = suspenseBar(open, k);
      for (const e of events) assert.ok(eventStart(e) >= t0 - 1e-9 && eventEnd(e) <= t1 + 1e-9, `bar ${k}: ${e.kind} outside its bar`);
      assert.ok(events.some((e) => e.kind === 'ramp' && e.target === 'A.hpf'), 'A thins out');
      if (k > 0) assert.ok(suspenseIntensity(open, k) >= suspenseIntensity(open, k - 1));
    }
  }
  assert.equal(over, 300);
  assert.ok(fills < checked / 50, `${fills} of ${checked} bars with no downbeat of A (songs reaching their end)`);
});

test("over A near its end: A Repeats under the build (Q9), the bars go on from its first sound, and a release lands on a phrase end after the seam", () => {
  const rng = seededRandom(17);
  let crossed = 0;
  let after = 0;
  for (let n = 0; n < 120; n++) {
    const aId = ids[Math.floor(rng() * ids.length)];
    let bId = ids[Math.floor(rng() * ids.length)];
    if (bId === aId) bId = ids[(ids.indexOf(aId) + 1) % ids.length];
    const A = analysisOf(aId);
    const aHook = usableHooks(A)[0];
    // Its ending gets quiet 2 s before its file ends; it starts again 0.4 s in. The Suspense opens 3–15 s before the cut.
    const seam = { fromSec: 0.4, cutSec: A.source.durationSec - 2, xfadeSec: REPEAT.xfadeSec };
    const now = 100 + 1 + rng() * 2;
    const deck = { startCtx: now - (seam.cutSec - 3 - rng() * 12 - aHook.downbeatSec), offset: aHook.downbeatSec, rate: 1 };
    const B = { songId: bId, analysis: analysisOf(bId) };
    const A2 = songA(aId, deck, aHook.downbeatIndex, now, seam);
    const open = opened(openSuspense({ now, phase: PHASES.late, rng, A: A2, B }));
    const overA = open.overA;
    assert.ok(overA);
    const seamAtCtx = A2.repeat.firstAt;
    assert.ok(Math.abs(overA.runs[1].startCtx - seamAtCtx) < 1e-9 && overA.runs[1].offset === seam.fromSec + seam.xfadeSec, 'its second pass: at the cut, a crossfade past its start');
    const barSec = A.tempo.barSecMedian;
    const real = overA.bars.filter((b) => b.index >= 0);
    for (let k = 0; k + 1 < overA.bars.length; k++) {
      const [bar, next]: ABar[] = [overA.bars[k], overA.bars[k + 1]];
      assert.ok(next.at > bar.at, 'bars go forward');
      // Where A has no downbeat (its quiet end, its intro), bars of A's length fill the stretch: never a bar over 1.5 of
      // A's (its median one, or the one ending on that downbeat), but A's own bars one after another.
      const own = next.index > 0 ? A.downbeats[next.index] - A.downbeats[next.index - 1] : next.index === 0 ? A.downbeats[1] - A.downbeats[0] : barSec;
      const consecutive = bar.index >= 0 && next.index === bar.index + 1 && bar.run === next.run;
      assert.ok(next.at - bar.at <= 1.5 * Math.max(barSec, own) + 1e-6 || consecutive, `bar ${k}: ${(next.at - bar.at).toFixed(2)} s`);
      assert.equal(bar.run, overA.runs.findLastIndex((run, r) => r === 0 || run.startCtx <= bar.at + 1e-9), 'in the pass playing then');
    }
    for (let k = 0; k + 1 < real.length; k++) {
      const [bar, next]: ABar[] = [real[k], real[k + 1]];
      if (bar.run === next.run) assert.equal(next.index, bar.index + 1, "within a pass, A's next downbeat");
      else {
        crossed++;
        assert.ok(bar.at < seamAtCtx && next.at >= seamAtCtx, 'the seam lies between them');
        assert.equal(next.index, A.downbeats.findIndex((d) => d >= seam.fromSec + seam.xfadeSec), "then A's first downbeat after its start");
      }
    }
    // Past its last downbeat before the cut already, the build's first downbeat of A is after the seam.
    if (real[0].run > 0) after++;
    else assert.ok(real[0].at < seamAtCtx);
    // A release well after the seam lands on a phrase end of A's second pass, with A's exit in that pass.
    const releaseAt = seamAtCtx + 4 + rng() * 6;
    let firstFreeBar = 0;
    while (barSpan(open, firstFreeBar).t0 - SUSPENSE.scheduleAheadSec <= releaseAt) firstFreeBar++;
    const plan = releaseSuspense({ open, releaseAt, firstFreeBar, B, rng });
    const landing = overA.bars.find((b) => Math.abs(b.at - plan.T) < 1e-9);
    assert.ok(landing && landing.run >= 1 && landing.index === plan.landIndex, 'on one of A\'s downbeats after the seam');
    assert.equal(phraseBar(landing.index, aHook.downbeatIndex), 0, "on A's phrase boundary");
    assert.ok(plan.a && plan.a.exitStart >= seamAtCtx - 1e-9, "A's exit in that pass");
  }
  assert.equal(crossed + after, 120, 'every Suspense here met one seam');
  assert.ok(crossed > 80, `${crossed} crossed it under the build`);
});

test('without phrases to count, A exits on its downbeat after the duck and the build runs on B\'s grid', () => {
  const rng = seededRandom(12);
  for (let n = 0; n < 200; n++) {
    const aId = ids[Math.floor(rng() * ids.length)];
    let bId = ids[Math.floor(rng() * ids.length)];
    if (bId === aId) bId = ids[(ids.indexOf(aId) + 1) % ids.length];
    const A = analysisOf(aId);
    const aHook = usableHooks(A)[0];
    const deck = { startCtx: 100, offset: aHook.downbeatSec, rate: 1 };
    const now = 100 + 2 + rng() * 20;
    const phase = [PHASES.early, PHASES.mid, PHASES.late, PHASES.final][n % 4];
    const open = opened(openSuspense({ now, phase, rng, A: songA(aId, deck, null, now), B: { songId: bId, analysis: analysisOf(bId) } }));
    assert.equal(open.overA, null);
    assert.ok(open.loopStart >= open.spinStart + PLANNER.afterDuckSec - 1e-9);
    if (open.exitIndex != null) {
      const tl = deckTimeline(A, deck);
      assert.ok(Math.abs(tl.ctxAt(A.downbeats[open.exitIndex]) - open.loopStart) < 1e-9, 'the loop starts on A\'s exit downbeat');
      assert.ok(open.a && open.a.exitStart >= open.spinStart + PLANNER.afterDuckSec - 1e-9, 'the exit move starts after the duck');
    }
    for (let k = 0; k < 20; k++) {
      const t0 = open.loopStart + k * open.bar;
      for (const e of suspenseBar(open, k)) {
        assert.ok(eventStart(e) >= t0 - 1e-9 && eventEnd(e) <= t0 + open.bar + 1e-9, `bar ${k}: ${e.kind} outside its bar`);
      }
    }
    assert.equal(suspenseIntensity(open, Math.ceil(SUSPENSE.rampSec / open.bar)), 1);
  }
});

test("over A a release lands B on the end of one of A's phrases, after A's exit in its last bar; teases fit before it", () => {
  const rng = seededRandom(13);
  let teases = 0;
  for (let n = 0; n < 300; n++) {
    const aId = ids[Math.floor(rng() * ids.length)];
    let bId = ids[Math.floor(rng() * ids.length)];
    if (bId === aId) bId = ids[(ids.indexOf(aId) + 1) % ids.length];
    const A = analysisOf(aId);
    const aHook = usableHooks(A)[0];
    const deck = { startCtx: 100, offset: aHook.downbeatSec, rate: 1 };
    const B = { songId: bId, analysis: analysisOf(bId) };
    const open = opened(openSuspense({ now: 102, phase: PHASES.late, rng, A: songA(aId, deck, aHook.downbeatIndex, 102), B }));
    const overA = open.overA;
    assert.ok(overA);
    const releaseAt = open.loopStart + rng() * 3 * overA.phraseSec;
    let firstFreeBar = 0;
    while (barSpan(open, firstFreeBar).t0 - SUSPENSE.scheduleAheadSec <= releaseAt) firstFreeBar++;
    const plan: Plan = releaseSuspense({ open, releaseAt, firstFreeBar, B, rng });
    // T is one of A's downbeats, on its phrase boundary counted from the hook it landed on.
    const landing = overA.bars.findIndex((b) => Math.abs(b.at - plan.T) < 1e-9);
    assert.ok(landing > 0, "T is one of A's downbeats");
    assert.equal(plan.landIndex, overA.bars[landing].index);
    assert.equal(phraseBar(overA.bars[landing].index, aHook.downbeatIndex), 0, 'a phrase end');
    assert.notEqual(plan.phraseClass, 'bar', "B lands on A's phrase boundary");
    // Nothing of the release sounds in a bar already scheduled, or before there is time to schedule it.
    const freeFrom = Math.max(releaseAt + SUSPENSE.minReleaseLeadSec, barSpan(open, firstFreeBar).t0);
    for (const e of plan.events) assert.ok(eventStart(e) >= freeFrom - 1e-9, `${e.kind} ${'target' in e ? e.target : ''} in a scheduled bar`);
    assert.ok(plan.b.startCtx >= freeFrom - 1e-9);
    assert.ok(plan.a && plan.a.songId === aId && plan.a.exitStart >= freeFrom - 1e-9 && plan.a.stopAt <= plan.T + 1e-9, 'A leaves before B lands');
    assert.ok(plan.exit && (SUSPENSE.exits as readonly string[]).includes(plan.exit));
    assert.ok(Math.abs(plan.b.startCtx + plan.b.lead - plan.T) < 1e-9, "B's hook downbeat at T");
    // The first such phrase end: the one before would not have had the room.
    const earlier = overA.bars.slice(0, landing).filter((b, m) => m > 0 && phraseBar(b.index, aHook.downbeatIndex) === 0).at(-1);
    assert.ok(!earlier || overA.bars[overA.bars.indexOf(earlier) - 1].at < freeFrom + overA.phraseSec, 'it lands on the first phrase end that fits');
    // A tease of a hovered song in the second bar of each of A's phrases, cut before the phrase's last bar.
    for (let k = 1; k < 9; k++) {
      const tease = suspenseTease(open, k, { songId: bId, analysis: B.analysis, hook: usableHooks(B.analysis)[0] });
      const { t0, j } = barSpan(open, k);
      if (j !== 1) {
        assert.equal(tease, null);
        continue;
      }
      if (!tease) continue;
      teases++;
      const decoy = tease.events.find((e) => e.kind === 'decoy');
      assert.ok(decoy && decoy.kind === 'decoy' && decoy.at >= t0 && decoy.lpfHz === SUSPENSE.teaseLpfHz);
      const lastBar: ABar = overA.bars[k + SUSPENSE.phraseBars - 2];
      assert.equal(phraseBar(lastBar.index, aHook.downbeatIndex), SUSPENSE.phraseBars - 1);
      assert.ok(decoy.cutAt + decoy.cutSec <= lastBar.at + 1e-9, "cut before the phrase's last bar");
    }
  }
  assert.ok(teases > 200, `${teases} teases`);
});

test('a release lands B\'s hook on the first free bar line, with the final bar\'s build and silence before it', () => {
  const rng = seededRandom(5);
  for (let n = 0; n < 300; n++) {
    const bId = ids[Math.floor(rng() * ids.length)];
    const B = { songId: bId, analysis: analysisOf(bId) };
    const open = opened(openSuspense({ now: 50, phase: PHASES.late, rng, A: null, B }));
    const releaseAt = open.loopStart + rng() * 12 * open.bar;
    const firstFreeBar = Math.max(0, Math.ceil((releaseAt + SUSPENSE.scheduleAheadSec - open.loopStart) / open.bar));
    const plan: Plan = releaseSuspense({ open, releaseAt, firstFreeBar, B, rng });
    const bars = (plan.T - open.loopStart) / open.bar;
    assert.ok(Math.abs(bars - Math.round(bars)) < 1e-9, 'T is on a bar line of the loop');
    const finalBar = plan.T - open.bar;
    assert.ok(finalBar >= open.loopStart + firstFreeBar * open.bar - 1e-9, 'the final bar was not already scheduled as a loop bar');
    assert.ok(finalBar >= releaseAt + SUSPENSE.minReleaseLeadSec - 1e-9, 'there is time to schedule it');
    assert.ok(plan.b.startCtx >= releaseAt + SUSPENSE.minReleaseLeadSec - 1e-9, 'B starts after the release, even with a long pickup');
    const latest = Math.max(releaseAt + SUSPENSE.scheduleAheadSec, releaseAt + SUSPENSE.minReleaseLeadSec + plan.b.lead - open.bar) + open.bar;
    assert.ok(finalBar < latest + 1e-9, 'it lands on the next free bar line');
    assert.equal(plan.recipe, 'SUSPENSE');
    assert.ok(Math.abs(plan.b.startCtx + plan.b.lead - plan.T) < 1e-9 && Math.abs(plan.b.offset + plan.b.lead - plan.hook.downbeatSec) < 1e-9, 'B\'s hook downbeat at T');
    assert.ok(plan.events.some((e) => e.kind === 'synth' && e.name === 'impact'), 'an impact on the landing');
    // Only B's own pickup may start before the final bar (a long one plays over the end of the loop).
    for (const e of plan.events) assert.ok(eventStart(e) >= Math.min(finalBar, plan.b.startCtx) - 1e-9, `${e.kind} before the final bar`);
  }
});

test('the drum spins to a random card unrelated to the target, wanders around it, then brakes onto the target exactly at the landing', () => {
  const rng = seededRandom(9);
  for (const cards of [4, 12, 40, 77]) {
    for (let k = 0; k < 5; k++) {
      const stopIndex = Math.floor(rng() * cards);
      const amp1 = Math.min(3, cards / 3);
      const amp2 = Math.min(1.5, cards / 6);
      const coast = coastSpin({ cardCount: cards, fromIndex: 3, stopIndex, durationSec: 45, spinUpSec: 3, minLaps: 1, amp1, period1: 7.6, amp2, period2: 20.9, phase2: rng() * 6.28 });
      const stop = positionAt(coast, 3);
      assert.equal(((Math.round(stop) % cards) + cards) % cards, stopIndex, 'the spin-up stops on the chosen card');
      assert.ok(stop - 3 >= cards - 1e-6, 'after at least a lap');
      // Continuous by construction (the spin-up ends at the wander's speed); the replay samples every 4 ms while
      // the spin-up still brakes hard, hence the tolerance.
      assert.ok(Math.abs(velocityAt(coast, 2.999) - velocityAt(coast, 3.001)) < 1, 'the speed is continuous into the wander');
      for (let t = 3; t <= 45; t += 0.05) {
        assert.ok(Math.abs(positionAt(coast, t) - stop) <= amp1 + 2 * amp2 + 1e-6, 'it wanders around the stop card');
      }
    }
  }
  for (let n = 0; n < 500; n++) {
    const cards = 5 + Math.floor(rng() * 70);
    const from = rng() * cards;
    const velocity = (rng() - 0.5) * 5; // caught mid-wander, either way
    const targetIndex = Math.floor(rng() * cards); // anywhere: the wander has nothing to do with it
    const D = 1.3 + rng() * 3;
    const s = landingBrake({ cardCount: cards, fromPosition: from, velocity, targetIndex, durationSec: D });
    const rest = from + s.traveled;
    assert.ok(Math.abs(positionAt(s, D) - rest) < 0.05, 'the replay reaches it at the landing');
    assert.ok(Math.abs(rest - Math.round(rest)) < 1e-4, 'rests on a card');
    assert.equal(((Math.round(rest) % cards) + cards) % cards, targetIndex, 'on the target card');
    assert.ok(Math.abs(velocityAt(s, 1e-4) - velocity) < 1e-2, 'the speed is continuous');
    // It turns round at most once (a backward wander), then only moves forward into the card.
    let turns = 0;
    let sign = Math.sign(velocityAt(s, 1e-4));
    for (let t = 1e-4; t < D - 0.01; t += D / 200) {
      const v = velocityAt(s, t);
      if (Math.abs(v) > 1e-3 && Math.sign(v) !== sign) {
        turns++;
        sign = Math.sign(v);
      }
    }
    assert.ok(turns <= 1, `turned ${turns} times`);
  }
});

test('the show: Suspense starts the next song\'s transition, schedules the loop ahead, and Next lands it on a bar line', () => {
  const h = setup({ seed: 4, settings: { autoAdvance: false } });
  h.send('unlock');
  h.send('next');
  h.until(() => h.show.status === 'playing');
  const position = h.show.position;
  const out = h.send('suspense');
  assert.ok(out.some((e) => e.type === 'startSuspense'));
  assert.equal(h.show.status, 'transition');
  const s = h.show.suspense;
  assert.ok(s);
  assert.equal(h.show.snapshot().suspense?.id, s.id);
  // A plays on; the drum hovers over a few pending songs, the next one among them.
  const aId = h.show.queue[position];
  assert.ok(s.open.overA && s.open.overA.songId === aId);
  assert.equal(h.show.current?.songId, aId, 'A is still the playing song');
  assert.ok(s.hover.length >= 2 && s.hover.length <= SUSPENSE.hoverSongs && s.hover.includes(s.songId));
  const pending = new Set(h.show.queue.slice(position + 1));
  assert.ok(s.hover.every((id) => pending.has(id)), 'only songs still to play');
  h.advance(2.2 * s.open.overA.phraseSec);
  const bars = h.log.filter((e) => e.type === 'suspenseBar');
  assert.ok(bars.length >= 2, 'the build is running');
  for (const e of bars) if (e.type === 'suspenseBar') assert.ok(barSpan(s.open, e.bar).t0 - SUSPENSE.scheduleAheadSec <= h.clock.t + 1e-9);
  assert.ok(barSpan(s.open, s.nextBar).t0 > h.clock.t, 'not scheduled far ahead');
  assert.ok(!h.log.some((e) => e.type === 'cue'), 'A plays on: no phrase loop (Q9)');
  const hovers = h.log.filter((e) => e.type === 'suspenseHover');
  assert.ok(hovers.length >= 1 && hovers.every((e) => e.type === 'suspenseHover' && s.hover.includes(e.cardId)), 'the drum hovers over the teased songs');
  // Next never lands it (D133): letting go of B does.
  assert.deepEqual(h.send('next').filter((e) => e.type === 'reject').map((e) => e.type === 'reject' && e.reason), ['nextBlocked']);
  const release = h.send('suspense', { on: false });
  const start = release.find((e) => e.type === 'startTransition');
  assert.ok(start && start.type === 'startTransition' && start.drum.brake);
  assert.equal(start.plan.recipe, 'SUSPENSE');
  assert.equal(h.show.suspense, null);
  h.until(() => h.show.position === position + 1);
  assert.equal(h.show.status, 'playing');
  assert.equal(h.show.current?.songId, h.show.queue[position + 1]);
  assert.deepEqual(h.show.snapshot().landings.at(-1)?.songId, h.show.queue[position + 1]);
});

test('the show (Q9): a Suspense opened near the end of A: A plays on into its Repeat under the build, and the release lands on it', () => {
  const h = setup({ seed: 4, settings: { autoAdvance: false } });
  h.send('unlock');
  h.send('next');
  h.until(() => h.show.status === 'playing');
  const position = h.show.position;
  const cur = h.show.current;
  assert.ok(cur);
  const aId = cur.songId;
  const seam = h.show.seamOf(aId);
  assert.ok(seam);
  // 12 s before its cut (its file's end here: the harness measures no audio).
  h.advance(cur.startCtx + (seam.cutSec - cur.offset) / cur.rate - 12 - h.clock.t);
  h.send('suspense');
  const s = h.show.suspense;
  assert.ok(s?.open.overA && s.open.overA.songId === aId, 'over A');
  assert.deepEqual([h.show.loop?.purpose, h.show.loop?.songId], ['suspense', aId], "A's Repeat runs under the build");
  h.advance(16);
  const cues = h.log.filter((e) => e.type === 'cue');
  assert.equal(cues.length, 1, 'A reached its end once and started again');
  assert.ok(cues[0].type === 'cue' && cues[0].songId === aId && cues[0].offset === seam.fromSec + seam.xfadeSec && cues[0].fadeSec === REPEAT.xfadeSec);
  assert.equal(h.show.current?.songId, aId);
  assert.ok(Math.abs(h.show.current.offset - (seam.fromSec + seam.xfadeSec)) < 1e-9, 'its clock follows the seam');
  // Bars went on being scheduled across the seam.
  const bars = h.log.filter((e) => e.type === 'suspenseBar').length;
  assert.ok(bars >= 6, `${bars} bars`);
  h.send('suspense', { on: false });
  h.until(() => h.show.position === position + 1);
  assert.equal(h.show.current?.songId, h.show.queue[position + 1]);
});

test('the show: it releases by itself after SUSPENSE.autoReleaseSec, and is never started automatically', () => {
  const h = setup({ seed: 9, settings: { autoAdvance: true } });
  h.send('unlock');
  h.send('next');
  h.until(() => h.show.status === 'playing');
  h.advance(120);
  assert.equal(h.log.filter((e) => e.type === 'startSuspense').length, 0, 'auto-advance never opens a Suspense');
  h.send('setGame', { autoAdvance: false });
  h.until(() => h.show.status === 'playing' || h.show.status === 'hold');
  const position = h.show.position;
  h.send('suspense', { on: true });
  const opened = h.clock.t;
  h.until(() => h.show.suspense === null, SUSPENSE.autoReleaseSec + 2);
  assert.ok(h.clock.t >= opened + SUSPENSE.autoReleaseSec - 0.03);
  h.until(() => h.show.position === position + 1);
  assert.deepEqual(h.show.snapshot().history.at(-1)?.recipe, 'SUSPENSE');
});

test('the show: Back during a Suspense cancels it like a Spin; suspense off without one is rejected', () => {
  const h = setup({ seed: 6, settings: { autoAdvance: false } });
  h.send('unlock');
  assert.deepEqual(h.send('suspense', { on: false }).filter((e) => e.type === 'reject').map((e) => e.type === 'reject' && e.reason), ['noSuspense']);
  h.send('next');
  h.until(() => h.show.status === 'playing');
  const position = h.show.position;
  h.send('suspense');
  h.advance(4);
  const out = h.send('back');
  assert.ok(out.some((e) => e.type === 'cancelTransition'));
  assert.equal(h.show.suspense, null);
  assert.equal(h.show.status, 'hold');
  assert.equal(h.show.position, position, 'nothing landed');
  const barsBefore = h.log.filter((e) => e.type === 'suspenseBar').length;
  h.advance(10);
  assert.equal(h.log.filter((e) => e.type === 'suspenseBar').length, barsBefore, 'the loop stopped');
  // A new Suspense from the Hold works too, and a second press while one is open does nothing.
  // (Read through a function: assert.equal above narrowed `h.show.suspense` to null for the compiler.)
  const open = () => h.show.suspense;
  h.send('suspense');
  const id = open()?.id;
  assert.ok(id);
  h.send('suspense', { on: true });
  assert.equal(open()?.id, id);
  assert.deepEqual(h.send('suspense', { on: false }).filter((e) => e.type === 'reject'), []);
  h.until(() => h.show.position === position + 1);
});

test('the show: a cancelled Suspense backs out to where it started, Aguanta (D144) or the song playing (D145); nothing lands', () => {
  const h = setup({ seed: 6, settings: { autoAdvance: false } });
  h.send('unlock');
  h.send('next');
  h.until(() => h.show.status === 'playing');
  const position = h.show.position;
  const songId = h.show.current?.songId;
  // From Aguanta (B held, then A): the build backs out, and the song is back in Aguanta.
  h.send('hold', { on: true, duck: false });
  h.send('suspense');
  h.advance(3);
  const out = h.send('suspense', { on: false, cancel: true });
  const cancel = out.find((e) => e.type === 'cancelTransition');
  assert.ok(cancel?.type === 'cancelTransition' && cancel.backOut === true && cancel.keepOutgoing, 'the build backs out, A goes on');
  assert.deepEqual(out.flatMap((e) => (e.type === 'emit' && e.message.type === 'transition.cancelled' ? [e.message.reason] : [])), ['cancel']);
  assert.equal(h.show.suspense, null);
  assert.deepEqual([h.show.status, h.show.hold?.ducked, h.show.current?.songId, h.show.position], ['hold', false, songId, position], 'Aguanta again');
  // From the song playing (manual advance): back to it playing, nothing held.
  h.send('hold', { on: false });
  h.send('suspense');
  h.advance(3);
  h.send('suspense', { on: false, cancel: true });
  assert.deepEqual([h.show.status, h.show.hold, h.show.position], ['playing', null, position]);
  assert.equal(h.show.timers.autoAt, null, 'the advance is manual: nothing lands by itself');
});

/** A Spin out of a playing song, with A's exit still ahead (seeded); the harness and the Spin. */
function spinning(seed: number) {
  const h = setup({ seed, settings: { autoAdvance: false } });
  h.send('unlock');
  h.send('next');
  h.until(() => h.show.status === 'playing');
  h.advance(3);
  h.send('next');
  const t = h.show.transition;
  assert.ok(t && t.fromSongId != null && t.aExitStart != null, 'a Spin out of A');
  return { h, t, position: h.show.position, aId: t.fromSongId };
}
const emitted = (out: readonly Effect[], type: string) =>
  out.flatMap((e) => (e.type === 'emit' && e.message.type === type ? [e.message as unknown as Record<string, unknown>] : []));

test('the show (D177): B pressed while a Spin runs, before A exits: the Spin becomes a Suspense over A, same id and song, on its best hook (D643)', () => {
  const { h, t, position, aId } = spinning(4);
  h.advance(0.3);
  assert.ok(t.aExitStart! > h.clock.t + 0.1, 'A has not started its exit');
  const out = h.send('suspense', { on: true });
  const start = out.find((e) => e.type === 'startSuspense');
  assert.ok(start?.type === 'startSuspense');
  assert.deepEqual(start.fromSpin, { keepA: true, cutAt: h.clock.t }, 'the Spin stops at once, A comes back up');
  assert.equal(start.drum.removeId, null, 'the Spin already took A off the drum');
  assert.ok(!start.open.events.some((e) => e.kind === 'sfx' && e.name === 'whoosh'), 'the Spin had its whoosh');
  assert.deepEqual(emitted(out, 'transition.cancelled'), [], 'no cancel: the Spin carries on as the Suspense');
  const started = emitted(out, 'suspense.started')[0];
  assert.deepEqual([started?.id, started?.fromSpin, started?.from, started?.to], [t.id, true, aId, t.songId]);
  const s = h.show.suspense;
  assert.ok(s && s.open.overA?.songId === aId, 'over A');
  assert.equal(analyses.get(t.songId)?.hooks.find((x) => x.id === s.open.hook.id)?.tag, 'best', 'its best hook (a first play: the Spin\'s too)');
  assert.deepEqual([h.show.transition, h.show.current?.songId, h.show.status], [null, aId, 'transition']);
  // Letting go lands the Spin's song with the Suspense's release, under the same id.
  h.advance(2);
  const release = h.send('suspense', { on: false });
  assert.equal(emitted(release, 'transition.scheduled')[0]?.id, t.id);
  h.until(() => h.show.position === position + 1);
  assert.equal(h.show.current?.songId, t.songId);
});

test("the show (D177): after A's exit started, A leaves as planned and the build runs on B's grid from where its move ends; a cancel brings A back, ducked (D347)", () => {
  const { h, t } = spinning(4);
  const at = t.aExitStart! + 0.2;
  assert.ok(t.T - at > 0.3, 'time left before the landing');
  h.advance(at - h.clock.t);
  const out = h.send('suspense', { on: true });
  const start = out.find((e) => e.type === 'startSuspense');
  assert.ok(start?.type === 'startSuspense');
  assert.equal(start.open.overA, null, 'A is not there to play on');
  assert.ok(Math.abs(start.open.loopStart - Math.max(t.plan.exitAt, h.clock.t + 0.08)) < 0.1, `the build starts where A's move ends (${start.open.loopStart.toFixed(2)} vs ${t.plan.exitAt.toFixed(2)})`);
  assert.deepEqual(start.fromSpin, { keepA: false, cutAt: start.open.loopStart }, "the rest of the Spin is cut where A's exit ends");
  assert.deepEqual(start.open.events, [], "nothing new before then: A's exit is the Spin's");
  assert.equal(h.show.current, null);
  assert.deepEqual(emitted(out, 'suspense.started').map((e) => [e.id, e.fromSpin]), [[t.id, true]]);
  h.advance(2);
  assert.ok(h.log.some((e) => e.type === 'suspenseBar'), 'the build runs');
  const cancel = h.send('suspense', { on: false, cancel: true });
  assert.deepEqual(emitted(cancel, 'transition.cancelled').map((e) => [e.id, e.reason, e.keptOutgoing]), [[t.id, 'cancel', true]]);
  const replay = cancel.find((e) => e.type === 'replaySong');
  assert.ok(replay?.type === 'replaySong' && replay.songId === t.fromSongId, 'A comes back');
  const after = () => h.show; // read afresh (not narrowed by the checks before)
  assert.equal(after().holdMusic, false, 'no Hold music');
  assert.equal(after().current?.songId, t.fromSongId);
  assert.equal(after().hold?.ducked, true, 'ducked');
});

test('D347: Back, Parlem or Aguanta during a Suspense whose A has left bring A back on its own clock: ducked, or at full volume for Aguanta; it Repeats', () => {
  for (const press of ['back', 'parlem', 'aguanta'] as const) {
    const { h, t } = spinning(4);
    h.advance(t.aExitStart! + 0.2 - h.clock.t);
    h.send('suspense', { on: true });
    const show = () => h.show; // read afresh (not narrowed by the check before)
    assert.equal(show().current, null, 'A left');
    h.advance(2);
    const out = press === 'back' ? h.send('back') : h.send('hold', { on: true, duck: press === 'parlem' });
    const replay = out.find((e) => e.type === 'replaySong');
    assert.ok(replay?.type === 'replaySong' && replay.songId === t.fromSongId, `${press}: A comes back`);
    assert.ok(!out.some((e) => e.type === 'holdMusic' || e.type === 'songToHoldMusic'), `${press}: no Hold music`);
    assert.equal(show().current?.songId, t.fromSongId);
    assert.equal(show().hold?.ducked, press !== 'aguanta', press);
    assert.equal(show().hold?.reason, press === 'back' ? 'back' : 'cancel');
    const endAt = show().current?.endCtx ?? 0;
    const later = h.until(() => h.clock.t > endAt + 30, 600);
    assert.ok(!later.some((e) => e.type === 'songToHoldMusic'), `${press}: never runs out`);
    assert.ok(show().loop?.purpose === 'stay', `${press}: it Repeats`);
  }
});

test("the show (D177): in the Spin's last 0.15 s B lands, then goes into Aguanta (B is held)", () => {
  const { h, t, position } = spinning(4);
  h.advance(t.T - 0.1 - h.clock.t);
  const out = h.send('suspense', { on: true });
  assert.deepEqual(out.filter((e) => e.type === 'reject' || e.type === 'startSuspense'), [], 'neither refused nor a Suspense');
  h.until(() => h.show.position === position + 1);
  assert.deepEqual([h.show.status, h.show.hold?.reason, h.show.hold?.ducked, h.show.current?.songId], ['hold', 'hold', false, t.songId]);
});
