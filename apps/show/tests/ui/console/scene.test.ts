// What the console offers in each scene (mirroring the engine's scene rules), and the thumb cluster.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FIXTURES, baseState } from '../../../../../packages/ui/fixtures/states.ts';
import { flowOf, type FlowState } from '../../../../../packages/ui/flow.ts';
import { canSend, controlsModel, hasTabs, nextBlocked, sceneAllows, sceneContext, stayOn } from '../../../../console/logic/scene.ts';
import { activeHoldMode, holdPress, padLockedMode, secondLevel } from '../../../../console/logic/hold-modes.ts';
import { wiiContext } from '../../../../console/wii/session.ts';
import { talkMode } from '../../../../console/logic/check.ts';
import { talkTap } from '../../../../console/wii/mapping.ts';

const NOW = 1_800_000_000_000;
const input = (state: FlowState, online = true) => ({ state, flow: flowOf(state), online });
const fixture = (name: string) => input(FIXTURES[name](NOW).state);

test('in play every big button is available', () => {
  const c = controlsModel(fixture('play'));
  assert.equal(c.live, true);
  assert.deepEqual([c.next.enabled, c.hold.enabled, c.suspense.enabled, c.back.enabled, c.claim.enabled], [true, true, true, true, true]);
  assert.equal(c.hold.holding, false);
});

test('offline or locked: nothing can be sent', () => {
  for (const c of [controlsModel(input(FIXTURES.play(NOW).state, false)), controlsModel(input({ ...baseState(NOW), status: 'locked' }))]) {
    assert.equal(c.live, false);
    assert.equal(c.next.enabled || c.hold.enabled || c.claim.enabled || c.back.enabled || c.suspense.enabled, false);
  }
  assert.equal(canSend('panic', input(FIXTURES.play(NOW).state, false)), false);
});

test('during a Spin, Next and Suspense wait; Back cancels; Hold works', () => {
  const c = controlsModel(fixture('spin'));
  assert.equal(c.next.enabled, false);
  assert.equal(c.suspense.enabled, false);
  assert.equal(c.back.enabled, true);
  assert.equal(c.hold.enabled, true);
});

test('an open Suspense: Suspense lands it; Next waits (D133)', () => {
  const c = controlsModel(fixture('suspense'));
  assert.equal(c.suspense.open, true);
  assert.equal(c.next.enabled, false);
  assert.equal(c.suspense.enabled, true);
});

test('a Suspens blocks Next (D133); Parlem and Aguanta do not, since Next ends them (F41: Aguanta stops only the auto-advance)', () => {
  assert.equal(nextBlocked(FIXTURES.stay(NOW).state), false);
  assert.equal(controlsModel(fixture('stay')).next.enabled, true, 'the screen\'s Següent ends Aguanta');
  assert.equal(nextBlocked(FIXTURES.hold(NOW).state), false);
  assert.equal(controlsModel(fixture('hold')).next.enabled, true);
  assert.equal(nextBlocked(FIXTURES.suspense(NOW).state), true);
  assert.equal(controlsModel(fixture('suspense')).next.enabled, false);
  assert.equal(nextBlocked(FIXTURES.play(NOW).state), false);
  assert.equal(nextBlocked(null), false);
});

test('Next as the default action (the Wii\'s A, the → key, the Mac\'s ⏭) still waits through Aguanta, as before F41', () => {
  assert.equal(stayOn(FIXTURES.stay(NOW).state), true);
  assert.equal(controlsModel(fixture('stay')).next.byDefault, false);
  assert.equal(stayOn(FIXTURES.hold(NOW).state), false);
  assert.equal(controlsModel(fixture('hold')).next.byDefault, true);
  assert.equal(controlsModel(fixture('play')).next.byDefault, true);
  assert.equal(controlsModel(fixture('suspense')).next.byDefault, false);
});

test('Enrere at a round\'s intro out of a Break goes back to it (F56): enabled there, not at round 1\'s intro', () => {
  assert.equal(sceneContext(flowOf(FIXTURES.roundStart(NOW).state)).introAfterBreak, true);
  assert.equal(controlsModel(fixture('roundStart')).back.enabled, true);
  const first = FIXTURES.roundStart(NOW).state;
  const doors = { ...first, intro: first.intro ? { ...first.intro, afterBreak: false } : null };
  assert.equal(controlsModel(input(doors)).back.enabled, false);
  assert.equal(controlsModel(fixture('shuffle')).back.enabled, false, 'once shuffled, nothing to undo yet');
});

test('Pausa from Aguanta: Next plays the transition (D128), as the engine lets it', () => {
  const stay = FIXTURES.stay(NOW).state;
  const paused = { ...stay, pause: { sinceMs: NOW, overlay: true } };
  assert.equal(nextBlocked(paused), false);
  assert.equal(controlsModel(input(paused)).next.enabled, true);
  assert.equal(controlsModel(input(paused)).next.byDefault, true, 'A ends Pausa from Aguanta, as before');
});

test('a Celebration: Parlem ducks its music (D117); Aguanta has nothing to hold there', () => {
  for (const name of ['celebration', 'celebrationBingo']) {
    const c = controlsModel(fixture(name));
    assert.deepEqual([c.hold.enabled, c.stay.enabled], [true, false], name);
  }
  const p = controlsModel(fixture('play'));
  assert.deepEqual([p.hold.enabled, p.stay.enabled], [true, true]);
});

test("Enrere in a Check only while revealing (D127, D134): not once its cue is on screen, nor before a shared Celebration's press", () => {
  assert.equal(controlsModel(fixture('check')).back.enabled, true);
  for (const name of ['checkCuePass', 'checkCueFail', 'checkCelebrateNext']) assert.equal(controlsModel(fixture(name)).back.enabled, false, name);
});

test("the night's last round reaches the scene rules: the corn-seed storm in its play, its Check (D155) and its Celebration (D642)", () => {
  const last = FIXTURES.lastRound(NOW).state;
  assert.equal(sceneContext(flowOf(last), last).lastRound, true);
  assert.equal(sceneContext(flowOf(FIXTURES.play(NOW).state), FIXTURES.play(NOW).state).lastRound, false);
  assert.equal(canSend('storm', fixture('lastRound')), true);
  assert.equal(canSend('storm', fixture('checkLastRound')), true);
  assert.equal(canSend('storm', fixture('celebrationLast')), true);
  assert.equal(canSend('storm', fixture('play')), false);
  assert.equal(canSend('storm', fixture('check')), false);
  assert.equal(canSend('storm', fixture('celebrationBingo')), false, "an earlier round's Celebration");
  assert.equal(canSend('storm', fixture('after')), true);
  assert.equal(canSend('throw', fixture('interval')), true);
  assert.equal(canSend('throw', fixture('before')), true);
  assert.equal(canSend('throw', fixture('after')), false, 'no Throw at the end (D194)');
  assert.equal(canSend('throw', fixture('play')), false);
  assert.equal(canSend('throw', input({ ...FIXTURES.interval(NOW).state, pause: { sinceMs: NOW, overlay: false } })), false, 'not during Pausa');
});

test('in a Hold the Hold button resumes', () => {
  const c = controlsModel(fixture('hold'));
  assert.equal(c.hold.holding, true);
  assert.equal(c.hold.enabled, true);
});

test('in a Check: Claim adds another card, the paced Check commands go, Next and Suspense are refused', () => {
  const c = controlsModel(fixture('check'));
  assert.equal(c.claim.enabled, true);
  assert.equal(c.next.enabled, false);
  assert.equal(c.suspense.enabled, false);
  for (const cmd of ['checkNext', 'checkBack', 'checkAuto', 'checkReview', 'reviewEnd', 'checkStart'] as const) assert.equal(canSend(cmd, fixture('check')), true, cmd);
  assert.equal(canSend('checkNext', fixture('play')), false, 'only in a Check');
});

test("a Line's Celebration goes back to play with Next; a Bingo's goes to the Interval", () => {
  const line = fixture('celebration');
  assert.equal(controlsModel(line).next.enabled, true);
  assert.equal(canSend('interval', line), false);
  assert.equal(canSend('celebrationMusic', line), true);
  const bingo = fixture('celebrationBingo');
  assert.equal(controlsModel(bingo).next.enabled, false);
  assert.equal(canSend('interval', bingo), true);
  assert.equal(canSend('roundIntro', bingo), true);
});

test('roundStart: Barrejar before the Shuffle, Next once it is drawn', () => {
  const intro = fixture('roundStart');
  assert.equal(sceneContext(intro.flow).introduced, true);
  assert.equal(controlsModel(intro).next.enabled, false);
  assert.equal(canSend('newRound', intro), true);
  const shuffling = fixture('shuffle');
  assert.equal(sceneContext(shuffling.flow).introduced, false);
  assert.equal(controlsModel(shuffling).next.enabled, true);
});

test('roundStart reads the introduced round from flow.intro', () => {
  const s = { ...FIXTURES.roundStart(NOW).state, intro: { round: 4, kind: 'special' as const, sinceMs: NOW } };
  assert.equal(sceneContext(flowOf(s)).introduced, true);
  const drawn = { ...s, intro: null };
  assert.equal(sceneContext(flowOf(drawn)).introduced, false);
  assert.equal(flowOf(baseState(NOW)).intro, null, 'no intro outside roundStart');
});

test('the Interval: Start round, and Parlem for its music (F32); the other big buttons rest', () => {
  const c = fixture('interval');
  assert.equal(canSend('roundIntro', c), true);
  const m = controlsModel(c);
  assert.equal(m.next.enabled || m.stay.enabled || m.claim.enabled || m.back.enabled || m.suspense.enabled, false);
  assert.equal(m.hold.enabled, true);
});

test("the technical pause lets only the always-allowed commands through, and in a round in play the pads' claim and finalists", () => {
  const c = fixture('pause');
  const ctx = sceneContext(c.flow);
  assert.equal(ctx.paused, true);
  assert.equal(sceneAllows('next', ctx), true, 'Next ends Pausa with its transition (D128)');
  // «Comprovar cartró» and its pad's «Comprovar» in play: the claim ends the Pausa. In a Check or a Celebration not.
  assert.equal(controlsModel(c).claim.enabled, true);
  assert.equal(canSend('finale', c), true);
  for (const scene of ['check', 'celebration', 'roundStart', 'interval'] as const) assert.equal(sceneAllows('claim', { ...ctx, scene }), false, scene);
  for (const cmd of ['back', 'hold', 'suspense', 'confirmLine', 'finaleCue'] as const) assert.equal(sceneAllows(cmd, ctx), false, cmd);
  assert.equal(sceneAllows('checkNext', { ...ctx, scene: 'check' }), false, 'a Check waits during Pausa');
  assert.equal(sceneAllows('pause', ctx), true);
  assert.equal(sceneAllows('panic', ctx), true);
  assert.equal(sceneAllows('sfx', ctx), true);
});

test('before the night: nothing that plays a song (no Queue before the Shuffle, D304): no Next, Enrere, Aguanta or Suspens; Parlem ducks the doors\' music (Q13)', () => {
  const f = fixture('before');
  const c = controlsModel(f);
  assert.equal(c.next.enabled, false);
  assert.equal(c.back.enabled, false);
  assert.equal(c.claim.enabled, false);
  assert.equal(c.hold.enabled, true);
  assert.equal(c.stay.enabled, false);
  assert.equal(c.suspense.enabled, false);
  assert.equal(canSend('roundIntro', f), true, 'the night starts with round 1\'s intro');
});

test('Q13: Parlem at the doors and on the end screen, as in the Break: a tap ducks the music, the button shows pressed, a second tap brings it back', () => {
  for (const name of ['before', 'after']) {
    const state = FIXTURES[name](NOW).state;
    const c = controlsModel(input(state));
    assert.deepEqual([c.hold.enabled, c.stay.enabled], [true, false], name);
    assert.equal(activeHoldMode(state), null, `${name}: off, Parlem shows off`);
    assert.deepEqual(holdPress('talk', activeHoldMode(state)), { on: true, duck: true }, `${name}: a tap turns it on`);
    const on = { ...state, sceneParlem: true };
    assert.equal(activeHoldMode(on), 'talk', `${name}: on, Parlem shows pressed`);
    assert.deepEqual(holdPress('talk', activeHoldMode(on)), { on: false }, `${name}: a tap again brings the music back`);
    assert.deepEqual(talkTap({ paused: false, holdMode: talkMode(on) }), { cmd: 'hold', args: { on: false } }, `${name}: the remote's − / + too`);
  }
  // Only those scenes' own Parlem: a round's intro has none (its track plays low anyway), and a stale flag means nothing.
  assert.equal(activeHoldMode({ ...FIXTURES.play(NOW).state, sceneParlem: true }), null);
});

test("Q33: while a console has its claim pad or finalists' pad open (`padOpen`), Next is greyed on every console, as the default action too", () => {
  const base = FIXTURES.play(NOW).state;
  const padOpen = { pad: 'claim' as const, clientId: 'Tauleta-ab12', label: 'Tauleta-ab12', ready: true, presses: 0, sinceMs: NOW };
  for (const state of [base, FIXTURES.stay(NOW).state, FIXTURES.hold(NOW).state, FIXTURES.pause(NOW).state]) {
    const held = { ...state, padOpen };
    assert.equal(nextBlocked(held), true);
    const c = controlsModel(input(held));
    assert.deepEqual([c.next.enabled, c.next.byDefault], [false, false]);
    assert.equal(c.claim.enabled, controlsModel(input(state)).claim.enabled, 'the rest as before');
  }
  assert.equal(nextBlocked({ ...base, padOpen: null }), false);
});

test("Q33 (the user, 4 Dec): while a pad is open, no Suspens either: Aguanta's hold doesn't reach it, nor the remote's B (+ A)", () => {
  const padOpen = { pad: 'claim' as const, clientId: 'Tauleta-ab12', label: 'Tauleta-ab12', ready: true, presses: 0, sinceMs: NOW };
  for (const state of [FIXTURES.play(NOW).state, FIXTURES.hold(NOW).state]) {
    assert.equal(controlsModel(input(state)).suspense.enabled, true, 'without a pad');
    const held = { ...state, padOpen };
    const c = controlsModel(input(held));
    assert.equal(c.suspense.enabled, false);
    const level2 = secondLevel('stay', { paused: false, suspenseOpen: c.suspense.open, canPause: true, canSuspense: c.suspense.enabled });
    assert.deepEqual(level2, { on: false, canEnter: false }, "Aguanta's hold stays Aguanta");
    const ctx = wiiContext(held, { shake: true, nextIsDefault: false });
    assert.deepEqual([ctx.canSuspense, ctx.canSuspenseInSpin], [false, false], 'nor the remote');
  }
});

test("Q33 (the combined verify, 4 Dec): another console's open pad locks the button of the Hold it keeps on, in play only", () => {
  const stay = FIXTURES.stay(NOW).state;
  assert.equal(padLockedMode(stay, true), 'stay', "the pad's Aguanta: «la manté Tauleta», not «prem per reprendre»");
  assert.equal(padLockedMode(FIXTURES.hold(NOW).state, true), 'talk', 'switched to Parlem: Parlem is the one locked');
  assert.equal(padLockedMode(stay, false), null, "no pad elsewhere (none, or this console's own)");
  assert.equal(padLockedMode(FIXTURES.play(NOW).state, true), null, 'no Hold on: nothing to lock');
  assert.equal(padLockedMode(FIXTURES.check(NOW).state, true), null, "a Check's Parlem isn't the pad's");
  assert.equal(padLockedMode(null, true), null);
});

test('a command the table does not know is left to the engine', () => {
  assert.equal(sceneAllows('overrideNextRecipe', sceneContext(flowOf(null))), true);
});

test("the Check's own Parlem through the whole Check (D368); no Aguanta there: nothing lands in a Check", () => {
  const c = controlsModel(fixture('check'));
  assert.equal(c.hold.enabled, true);
  assert.equal(c.stay.enabled, false);
});

test('Skip follows the Interval playlist exactly as the engine does', () => {
  const base = FIXTURES.play(NOW).state;
  const playing = { ...base, intervalMusic: { track: null } };
  assert.equal(sceneAllows('intervalSkip', sceneContext(flowOf(playing), playing)), true, 'in play until the first Spin');
  const silent = { ...base, intervalMusic: null };
  assert.equal(sceneAllows('intervalSkip', sceneContext(flowOf(silent), silent)), false);
  const interval = FIXTURES.interval(NOW).state;
  assert.equal(sceneAllows('intervalSkip', sceneContext(flowOf(interval), interval)), true);
});

test('the Break (F32): Parlem ducks its music, so it can be pressed; Aguanta has nothing to hold there', () => {
  const c = controlsModel(fixture('interval'));
  assert.deepEqual([c.hold.enabled, c.stay.enabled], [true, false]);
  const state = FIXTURES.interval(NOW).state;
  assert.ok(state.interval);
  assert.equal(activeHoldMode(state), null, 'off: Parlem shows off');
  const on = { ...state, sceneParlem: true };
  assert.equal(activeHoldMode(on), 'talk', 'on: Parlem shows pressed');
  assert.deepEqual(holdPress('talk', activeHoldMode(on)), { on: false }, 'a tap again brings the music back');
  assert.deepEqual(talkTap({ paused: false, holdMode: talkMode(on) }), { cmd: 'hold', args: { on: false } }, "the remote's − / + too");
});

test("the helpers' tabs show only while a round is on: not at the doors, an intro, a break nor after the night (the user, 4 and 17 Dec)", () => {
  const shown = (name: string) => hasTabs(fixture(name).flow);
  for (const name of ['before', 'roundStart', 'interval', 'after']) assert.equal(shown(name), false, name);
  for (const name of ['shuffle', 'play', 'hold', 'check', 'celebration']) assert.equal(shown(name), true, name);
});
