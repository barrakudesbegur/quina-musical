// Animation moments: named as in ANIMATIONS.md, timed by the show's clock, never replayed on a late join.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { flowOf, type FlowState } from '../../../../../packages/ui/flow.ts';
import { FIXTURES } from '../../../../../packages/ui/fixtures/states.ts';
import { SAMPLE_PLAN } from '../../../../../packages/ui/fixtures/plan.ts';
import { stageView } from '../../../../stage/view.ts';
import { ANIM_NAMES, diffMoments, momentsOf, type AnimDetail, type MomentInputs, type Moments } from '../../../../stage/model/moments.ts';
import { NO_CHECK_MEMORY } from '../../../../stage/model/check.ts';
import type { LiveNotes } from '../../../../stage/view.ts';
import { SHUFFLE_MOTION as M } from '../../../../../packages/rules/shuffle-motion.ts';

const NOW = 1_800_000_000_000;
const inputs = (nowMs: number, extra: Partial<MomentInputs> = {}): MomentInputs => ({
  nowMs,
  heat: null,
  linkLost: false,
  checkMarkAt: 'end',
  checkTypeLeadMs: 900,
  countdown: { clockAboveMin: 90, fineBelowMin: 10, coarseStepMin: 5 },
  ...extra,
});
const viewOf = (state: FlowState, notes: LiveNotes = { landed: [], spin: null }) => stageView(state, flowOf(state), SAMPLE_PLAN, null, notes);
const names = (a: AnimDetail[]) => a.map((x) => x.name);

/** #57's Check (a Line, its third row) as the engine's snapshots carry it: `revealed` songs pressed 3 s apart from NOW
 * (2.5 s snippets; «Elefants», the 4th, a 1.2 s broken record), and the cue once it has played. */
function paced(revealed: number, patch: { cue?: 'pass' | 'fail'; reviewing?: boolean } = {}): FlowState {
  const { state } = FIXTURES.checkStarted(NOW);
  assert.ok(state.check);
  const songs = [2, 62, 16, 20];
  const steps = songs.slice(0, revealed).map((songId, i) => ({ songId, landed: songId !== 20, atMs: NOW + i * 3000, durationMs: songId === 20 ? 1200 : 2500 }));
  return { ...state, check: { ...state.check, startAtMs: NOW - 2000, revealed: steps, cue: patch.cue ?? null, reviewing: patch.reviewing ?? false } };
}

test('the hook names are exactly the ANIMATIONS.md projector hooks', () => {
  assert.deepEqual([...ANIM_NAMES].sort(), [
    'celebrate', 'celebrate-end', 'check-enter', 'check-result', 'check-review', 'check-step', 'check-type', 'check-unreveal', 'credits',
    'finale-back', 'finale-clear', 'finale-enter', 'finale-fall', 'finale-safe', 'finale-win',
    'heat', 'idle', 'interval-rotate', 'landing', 'link-lost', 'pause', 'round-leave', 'scene-enter', 'shuffle', 'spin', 'sponsor-pages', 'suspense',
  ]);
});

test('mounting only enters the scene: no landing or step is replayed', () => {
  const check = FIXTURES.checkValid(NOW).state;
  const out = diffMoments(null, momentsOf(viewOf(check), inputs(NOW)));
  assert.deepEqual(names(out), ['scene-enter', 'check-enter']);
  const play = FIXTURES.play(NOW).state;
  assert.deepEqual(names(diffMoments(null, momentsOf(viewOf(play), inputs(NOW)))), ['scene-enter']);
});

test('the first snapshot after connecting only enters its scene', () => {
  const waiting = momentsOf(stageView(null, flowOf(null), SAMPLE_PLAN, null), inputs(NOW));
  assert.deepEqual(names(diffMoments(null, waiting)), ['scene-enter', 'idle']);
  const play = momentsOf(viewOf(FIXTURES.play(NOW).state), inputs(NOW));
  assert.deepEqual(diffMoments(waiting, play), [{ name: 'scene-enter', scene: 'play' }], 'no landing replayed');
  const check = momentsOf(viewOf(FIXTURES.checkValid(NOW).state), inputs(NOW));
  assert.deepEqual(names(diffMoments(waiting, check)), ['scene-enter', 'check-enter'], 'no past steps replayed');
  const before = momentsOf(viewOf(FIXTURES.before(NOW).state), inputs(NOW));
  assert.deepEqual(diffMoments(waiting, before), [], 'the same scene is not entered twice');
});

test('a landing fires at its landing time, not when the message arrives', () => {
  const state = FIXTURES.play(NOW).state;
  const landed = { landed: [{ songId: 74, position: 99, atMs: NOW + 1000 }], spin: null };
  const before = momentsOf(viewOf(state), inputs(NOW));
  const early = momentsOf(viewOf(state, landed), inputs(NOW + 500));
  assert.deepEqual(diffMoments(before, early), []);
  const at = momentsOf(viewOf(state, landed), inputs(NOW + 1000));
  assert.deepEqual(diffMoments(early, at), [{ name: 'landing', songId: 74 }]);
  assert.deepEqual(diffMoments(at, at), []);
});

test('Back (an older song becomes the newest) is not a landing', () => {
  const state = FIXTURES.play(NOW).state;
  const landed = { landed: [{ songId: 74, position: 99, atMs: NOW }], spin: null };
  const withIt = momentsOf(viewOf(state, landed), inputs(NOW));
  const undone = momentsOf(viewOf(state), inputs(NOW + 10));
  assert.deepEqual(diffMoments(withIt, undone), []);
});

test('spin starts at its start time; suspense when it opens', () => {
  const state = FIXTURES.play(NOW).state;
  const transition = { id: 'tr', recipe: 'R7' as const, phase: 'late' as const, to: 74, landAtMs: NOW + 7000 };
  const spinning: FlowState = { ...state, status: 'transition', transition };
  const notes = { landed: [], spin: { id: 'tr', spinStartAtMs: NOW + 200, landAtMs: NOW + 7000, autoReleaseAtMs: null } };
  const idle = momentsOf(viewOf(state), inputs(NOW));
  const waiting = momentsOf(viewOf(spinning, notes), inputs(NOW + 100));
  assert.deepEqual(diffMoments(idle, waiting), []);
  const going = momentsOf(viewOf(spinning, notes), inputs(NOW + 200));
  assert.deepEqual(diffMoments(waiting, going), [{ name: 'spin' }]);
  const suspense = FIXTURES.suspense(NOW).state;
  assert.deepEqual(diffMoments(idle, momentsOf(viewOf(suspense), inputs(NOW))), [{ name: 'suspense' }]);
});

test('check steps: each press reveals a song, playing then marked at its time; the result only at the cue', () => {
  const at = (revealed: number, ms: number, patch = {}) => momentsOf(viewOf(paced(revealed, patch)), inputs(NOW + ms));
  assert.deepEqual(diffMoments(at(0, 0), at(1, 0)), [{ name: 'check-step', index: 0, songId: 2, state: 'playing' }]);
  assert.deepEqual(diffMoments(at(1, 0), at(1, 2500)), [{ name: 'check-step', index: 0, songId: 2, state: 'landed' }]);
  assert.deepEqual(diffMoments(at(3, 9000), at(4, 9000)), [{ name: 'check-step', index: 3, songId: 20, state: 'playing' }]);
  assert.deepEqual(diffMoments(at(4, 9000), at(4, 10200)), [{ name: 'check-step', index: 3, songId: 20, state: 'missed' }]);
  assert.deepEqual(diffMoments(at(4, 10200), at(4, 60000)), [], 'every song marked: nothing until the cue');
  assert.deepEqual(diffMoments(at(4, 60000), at(4, 60000, { cue: 'fail' })), [{ name: 'check-result', result: 'incomplete' }]);
  // A cue pressed during the last snippet: its mark shows with the result.
  assert.deepEqual(diffMoments(at(4, 9500), at(4, 9500, { cue: 'fail' })), [
    { name: 'check-step', index: 3, songId: 20, state: 'missed' },
    { name: 'check-result', result: 'incomplete' },
  ]);
});

test('a step back lifts the last mark off; a review shows its plaque and keeps the marks', () => {
  // Under review from NOW + 4000 (as the stage heard it), while «Aserejé» (NOW + 3000, 2.5 s) was playing.
  const check = { ...NO_CHECK_MEMORY, review: { claimId: 'cl-5', atMs: NOW + 4000 } };
  const at = (revealed: number, ms: number, patch = {}) => momentsOf(viewOf(paced(revealed, patch), { landed: [], spin: null, check }), inputs(NOW + ms));
  assert.deepEqual(diffMoments(at(3, 9000), at(2, 9000)), [{ name: 'check-unreveal', index: 2, songId: 16 }]);
  assert.deepEqual(diffMoments(at(2, 9000), at(0, 9000)), [{ name: 'check-unreveal', index: 1, songId: 62 }, { name: 'check-unreveal', index: 0, songId: 2 }], 'the last first');
  assert.deepEqual(diffMoments(at(2, 4000), at(2, 4000, { reviewing: true })), [{ name: 'check-review', on: true }]);
  assert.deepEqual(diffMoments(at(2, 4000, { reviewing: true }), at(2, 9000, { reviewing: true })), [], 'nothing moves under review');
  assert.deepEqual(diffMoments(at(2, 9000, { reviewing: true }), at(2, 9000)), [
    { name: 'check-step', index: 1, songId: 62, state: 'landed' },
    { name: 'check-review', on: false },
  ], 'the Check goes on: the song cut short gets its mark');
});

test("D121: a review that comes back after another card's Check enters with its marks settled; only later reveals animate", () => {
  const resumed = FIXTURES.checkResumed(NOW).state;
  assert.ok(resumed.check);
  const other: FlowState = { ...resumed, check: { ...resumed.check, cardId: 204, startAtMs: NOW - 60_000, revealed: [] } };
  const review = { ...NO_CHECK_MEMORY, review: { claimId: resumed.check.claimId, atMs: NOW - 230_000 } };
  const at = (s: FlowState, ms: number) => momentsOf(viewOf(s, { landed: [], spin: null, check: review }), inputs(NOW + ms));
  // Its steps are marked from the first summary: entering it is the only moment, then nothing as the clock runs.
  const entered = at(resumed, 0);
  assert.deepEqual(entered.check?.steps, ['landed', 'landed', 'landed']);
  assert.equal(entered.check?.type, 'ok', 'the type badge already past pending');
  assert.deepEqual(diffMoments(at(other, 0), entered), [{ name: 'check-enter', cardId: 57, kind: 'line' }]);
  assert.deepEqual(diffMoments(entered, at(resumed, 3000)), []);
  // Recent reveals too: the last one 1 s before it came back, its snippet "still playing" by the clock.
  const recent: FlowState = {
    ...resumed,
    check: { ...resumed.check, startAtMs: NOW, revealed: resumed.check.revealed.map((r, i, all) => ({ ...r, atMs: NOW - 1000 - (all.length - 1 - i) * 3400 })) },
  };
  assert.deepEqual(at(recent, 0).check?.steps, ['landed', 'landed', 'landed']);
  assert.deepEqual(diffMoments(at(recent, 0), at(recent, 2000)), []);
  // Coming back still under review for a snapshot, then going on: the plaque goes, no mark stamps again.
  const underReview: FlowState = { ...resumed, check: { ...resumed.check, reviewing: true } };
  assert.deepEqual(diffMoments(at(underReview, 0), at(resumed, 0)), [{ name: 'check-review', on: false }]);
  // The next press («Elefants», after it came back) animates as usual.
  const pressed: FlowState = { ...resumed, check: { ...resumed.check, revealed: [...resumed.check.revealed, { songId: 20, landed: false, atMs: NOW + 1000, durationMs: 1200 }] } };
  assert.deepEqual(diffMoments(at(resumed, 1000), at(pressed, 1000)), [{ name: 'check-step', index: 3, songId: 20, state: 'playing' }]);
  assert.deepEqual(diffMoments(at(pressed, 1000), at(pressed, 2200)), [{ name: 'check-step', index: 3, songId: 20, state: 'missed' }]);
});

test('scene changes: check → celebration → interval', () => {
  const check = momentsOf(viewOf(FIXTURES.check(NOW).state), inputs(NOW));
  const celebration = momentsOf(viewOf(FIXTURES.celebration(NOW).state), inputs(NOW));
  assert.deepEqual(diffMoments(check, celebration), [
    { name: 'scene-enter', scene: 'celebration' },
    { name: 'celebrate', kind: 'line' },
  ]);
  const interval = momentsOf(viewOf(FIXTURES.interval(NOW).state), inputs(NOW));
  // Out of a Celebration the next screen comes in from its edges (F9): `celebrate-end` in place of its `scene-enter`.
  assert.deepEqual(diffMoments(celebration, interval), [
    { name: 'celebrate-end', scene: 'interval' },
    { name: 'idle', scene: 'interval' },
  ]);
  const after = momentsOf(viewOf(FIXTURES.after(NOW).state), inputs(NOW));
  assert.deepEqual(names(diffMoments(interval, after)), ['scene-enter', 'idle', 'credits']);
  assert.deepEqual(diffMoments(celebration, after), [
    { name: 'celebrate-end', scene: 'after' },
    { name: 'idle', scene: 'after' },
    { name: 'credits' },
  ]);
});

test("after a Line's Celebration the round comes back with `celebrate-end` (the drum slides down, the row up: F9)", () => {
  const celebration = momentsOf(viewOf(FIXTURES.celebration(NOW).state), inputs(NOW));
  const play = momentsOf(viewOf(FIXTURES.play(NOW).state), inputs(NOW));
  assert.deepEqual(diffMoments(celebration, play).filter((a) => a.name === 'scene-enter' || a.name === 'celebrate-end'), [{ name: 'celebrate-end', scene: 'play' }]);
});

test('after a Check the round comes back the same way: `celebrate-end`, not a rise (U258, the user\'s (a))', () => {
  const play = momentsOf(viewOf(FIXTURES.play(NOW).state), inputs(NOW));
  const check = momentsOf(viewOf(FIXTURES.check(NOW).state), inputs(NOW));
  assert.deepEqual(diffMoments(check, play).filter((a) => a.name === 'scene-enter' || a.name === 'celebrate-end'), [{ name: 'celebrate-end', scene: 'play' }]);
  // The last card's fail: the engine is back in the round in the `checkFailed` Hold, which keeps the Check on screen
  // (model/check.ts shownCheck); «Següent» ends the Hold and starts the Spin, and the round comes back from its edges.
  const atCue = FIXTURES.checkFailed(NOW).state;
  assert.ok(atCue.check);
  const memory = { ...NO_CHECK_MEMORY, last: atCue.check };
  const held: FlowState = {
    ...atCue,
    scene: 'play',
    check: null,
    hold: { sinceMs: NOW, reason: 'checkFailed', holdMusic: true, ducked: true },
    claims: atCue.claims.map((c) => ({ ...c, status: 'invalid' as const })),
  };
  const kept = momentsOf(viewOf(held, { landed: [], spin: null, check: memory }), inputs(NOW));
  assert.equal(kept.scene, 'check');
  const next: FlowState = { ...held, hold: null, status: 'transition' };
  const back = momentsOf(viewOf(next, { landed: [], spin: null, check: memory }), inputs(NOW + 100));
  assert.deepEqual(diffMoments(kept, back).filter((a) => a.name === 'scene-enter' || a.name === 'celebrate-end'), [{ name: 'celebrate-end', scene: 'play' }]);
  // Only into the round: a Check that leaves for a Celebration is that Celebration's flash, as before.
  const celebration = momentsOf(viewOf(FIXTURES.celebration(NOW).state), inputs(NOW));
  assert.deepEqual(names(diffMoments(check, celebration)).filter((n) => n === 'scene-enter' || n === 'celebrate-end'), ['scene-enter']);
});

test('the next card\'s Check enters again without leaving the scene', () => {
  const { state } = FIXTURES.check(NOW);
  const first = momentsOf(viewOf(state), inputs(NOW));
  const other: FlowState = { ...state, check: state.check ? { ...state.check, cardId: 204, startAtMs: NOW + 20000 } : null };
  assert.deepEqual(diffMoments(first, momentsOf(viewOf(other), inputs(NOW))), [{ name: 'check-enter', cardId: 204, kind: 'line' }]);
});

test('shuffle phases fire as the clock crosses them', () => {
  const state = FIXTURES.shuffle(NOW).state; // window +500, SHUFFLE_MOTION's length
  const at = (ms: number) => momentsOf(viewOf(state), inputs(NOW + ms));
  assert.deepEqual(diffMoments(at(0), at(499)), []);
  assert.deepEqual(diffMoments(at(499), at(500)), [{ name: 'shuffle', phase: 'swirl' }]);
  const phases = [500, 2000, 500 + 1000 * M.lockSec + 1, 500 + 1000 * M.totalSec].map(at);
  const fired = phases.slice(1).flatMap((m, i) => diffMoments(phases[i], m));
  assert.deepEqual(fired.map((a) => (a.name === 'shuffle' ? a.phase : a.name)), ['lock', 'done']);
});

test('heat fires when a new sample starts; pause and link-lost when they change', () => {
  const state = FIXTURES.play(NOW).state;
  const v = viewOf(state);
  const a: Moments = momentsOf(v, inputs(NOW, { heat: { value: 0.3, fromMs: NOW - 10, toMs: NOW + 20000 } }));
  const b = momentsOf(v, inputs(NOW, { heat: { value: 0.7, fromMs: NOW, toMs: NOW + 20000 }, linkLost: true }));
  assert.deepEqual(diffMoments(a, b), [
    { name: 'link-lost', lost: true },
    { name: 'heat' },
  ]);
  const paused = momentsOf(viewOf(FIXTURES.pause(NOW).state), inputs(NOW));
  assert.deepEqual(diffMoments(a, paused), [{ name: 'pause', on: true }]);
});

test('the Interval countdown ticks when what it says changes, once a minute at most', () => {
  // guideEndMs = NOW + 140000: "3 minutes" until NOW + 20000, then "2 minutes", "1" for the last minute (F31), then
  // "soon" once the time is up.
  const state = FIXTURES.interval(NOW).state;
  const at = (ms: number) => momentsOf(viewOf(state), inputs(NOW + ms));
  assert.deepEqual(diffMoments(at(0), at(19999)), []);
  assert.deepEqual(diffMoments(at(19999), at(20000)), [{ name: 'interval-rotate' }]);
  assert.deepEqual(diffMoments(at(79999), at(80000)), [{ name: 'interval-rotate' }], '"1"');
  assert.deepEqual(diffMoments(at(80000), at(139999)), [], 'the last minute stays «1»');
  assert.deepEqual(diffMoments(at(139999), at(140000)), [{ name: 'interval-rotate' }], 'the time is up');
  assert.deepEqual(diffMoments(at(140000), at(200000)), [], 'and stays so when overdue');
});

test('the card type: marked after the lead, before the first reveal; a wrong type only at its cue, with the result', () => {
  const at = (ms: number) => momentsOf(viewOf(paced(0)), inputs(NOW + ms));
  assert.deepEqual(diffMoments(at(-1101), at(-1100)), [{ name: 'check-type', ok: true }], '900 ms after the start');
  const wrong = FIXTURES.checkWrongType(NOW).state;
  assert.ok(wrong.check);
  const before = momentsOf(viewOf(wrong), inputs(NOW));
  assert.deepEqual(names(diffMoments(null, before)), ['scene-enter', 'check-enter'], 'nothing told before the cue');
  assert.deepEqual(diffMoments(before, momentsOf(viewOf(wrong), inputs(NOW + 60000))), []);
  const cued: FlowState = { ...wrong, check: { ...wrong.check, cue: 'fail' } };
  assert.deepEqual(diffMoments(before, momentsOf(viewOf(cued), inputs(NOW + 100))), [
    { name: 'check-type', ok: false },
    { name: 'check-result', result: 'notValid' },
  ]);
  const entered = diffMoments(null, momentsOf(viewOf(cued), inputs(NOW)));
  assert.deepEqual(entered.filter((a) => a.name === 'check-type'), [{ name: 'check-type', ok: false }], 'joined after the cue');
});

test("the Desgraciat round's Check plays no Check moment on the projector (D383): it stays on the round", () => {
  const state = FIXTURES.checkFallen(NOW).state;
  assert.ok(state.check);
  const cued: FlowState = { ...state, check: { ...state.check, cue: 'fail' } };
  const valid = FIXTURES.checkStandingValid(NOW).state;
  assert.ok(valid.check);
  const passed: FlowState = { ...valid, check: { ...valid.check, cue: 'pass' } };
  const checkMoments = (from: FlowState | null, to: FlowState) =>
    names(diffMoments(from && momentsOf(viewOf(from), inputs(NOW)), momentsOf(viewOf(to), inputs(NOW)))).filter((n) => n.startsWith('check-'));
  assert.deepEqual(checkMoments(FIXTURES.desgraciatLast(NOW).state, state), [], 'no check-enter');
  assert.deepEqual(checkMoments(state, cued), [], 'no fail moment');
  assert.deepEqual(checkMoments(valid, passed), [], 'no check-result');
  assert.deepEqual(checkMoments(null, passed), []);
});

test("the Desgraciat celebration: `celebrate` as a Quina's (D331)", () => {
  const play = momentsOf(viewOf(FIXTURES.desgraciatLast(NOW).state), inputs(NOW));
  const celebration = momentsOf(viewOf(FIXTURES.celebrationStanding(NOW).state), inputs(NOW));
  assert.deepEqual(diffMoments(play, celebration), [
    { name: 'scene-enter', scene: 'celebration' },
    { name: 'celebrate', kind: 'bingo' },
  ]);
});

test("quick «Destapa» presses: each reveal stamps the song before at once, and the cue's result isn't held back (F25)", () => {
  /** #57's Check with its four songs pressed `gapMs` apart from NOW, and the cue `cue` once it has played. */
  const quick = (revealed: number, gapMs: number, cue: 'pass' | 'fail' | null = null): FlowState => {
    const { state } = FIXTURES.checkStarted(NOW);
    assert.ok(state.check);
    const steps = [2, 62, 16, 20].slice(0, revealed).map((songId, i) => ({ songId, landed: songId !== 20, atMs: NOW + i * gapMs, durationMs: songId === 20 ? 1200 : 2500 }));
    return { ...state, check: { ...state.check, startAtMs: NOW - 2000, revealed: steps, cue } };
  };
  const at = (state: FlowState, nowMs: number): Moments => momentsOf(viewOf(state), inputs(nowMs));
  // presses 50 ms apart: the second reveal marks the first as it starts playing
  assert.deepEqual(diffMoments(at(quick(1, 50), NOW + 10), at(quick(2, 50), NOW + 60)), [
    { name: 'check-step', index: 0, songId: 2, state: 'landed' },
    { name: 'check-step', index: 1, songId: 62, state: 'playing' },
  ]);
  // three reveals within 150 ms, seen in one frame: the two before the newest stamp together, one animation behind at most
  const three = diffMoments(at(quick(1, 50), NOW + 10), at(quick(3, 50), NOW + 110));
  assert.deepEqual(three.map((a) => (a.name === 'check-step' ? `${a.index}:${a.state}` : a.name)), ['0:landed', '1:landed', '2:playing']);
  // the cue 50 ms after the last press: every mark and the result in the same frame (a pass and a «Fallada»)
  for (const [cue, verdict, last] of [['pass', 'complete', 'missed'], ['fail', 'incomplete', 'missed']] as const) {
    const out = diffMoments(at(quick(4, 50), NOW + 160), at(quick(4, 50, cue), NOW + 210));
    assert.deepEqual(out, [{ name: 'check-step', index: 3, songId: 20, state: last }, { name: 'check-result', result: verdict }], cue);
  }
});

test("the Break's end moved later after «Ara»: the minutes come back with their tick (F31)", () => {
  const base = FIXTURES.interval(NOW).state;
  const withEnd = (endMs: number) => ({ ...base, interval: { ...base.interval!, guideEndMs: endMs } });
  const atEnd = momentsOf(viewOf(withEnd(NOW)), inputs(NOW + 1000));
  const moved = momentsOf(viewOf(withEnd(NOW + 4 * 60_000)), inputs(NOW + 1000));
  assert.deepEqual(diffMoments(atEnd, moved), [{ name: 'interval-rotate' }]);
  assert.deepEqual(diffMoments(moved, atEnd), [{ name: 'interval-rotate' }], 'and «Ara» again at once when it moves back');
});
