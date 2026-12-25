// The default action (what the console draws as primary and the Wii's A sends), per scene.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FIXTURES } from '../../../../../packages/ui/fixtures/states.ts';
import { flowOf, type AnyCommandName, type FlowState } from '../../../../../packages/ui/flow.ts';
import type { GamePlan } from '../../../../../packages/ui/plan.ts';
import { clusterLayout, type ClusterLayout } from '../../../../console/logic/cluster-layout.ts';
import { nightStartArgs } from '../../../../console/logic/show-data.ts';
import { DefaultSettle, defaultAction, defaultStep, keyDefault, sendDefault, type DefaultActionInput, type DefaultControl } from '../../../../console/logic/default-action.ts';
import { CONSOLE } from '../../../../console/config.ts';
import { canSend, controlsModel } from '../../../../console/logic/scene.ts';

const NOW = 1_800_000_000_000;

/** The console's input for a fixture, as ConsoleModel builds it (online). */
function input(state: FlowState | null, nowMs = NOW, plan: GamePlan | null = null): DefaultActionInput {
  const flow = flowOf(state);
  const controls = { state, flow, online: true };
  return { state, flow, nowMs, plan, nextEnabled: controlsModel(controls).next.byDefault, can: (cmd: AnyCommandName) => canSend(cmd, controls) };
}
const of = (name: string, nowMs = NOW) => defaultAction(input(FIXTURES[name](NOW).state, nowMs));

test('in play it is Següent; during a Spin Següent stays the default but is disabled', () => {
  assert.deepEqual(of('play'), { control: 'next', command: { cmd: 'next' }, enabled: true });
  assert.deepEqual(of('spin'), { control: 'next', command: { cmd: 'next' }, enabled: false });
  assert.deepEqual(of('suspense'), { control: 'next', command: { cmd: 'next' }, enabled: false }, 'nothing lands while a Suspens is on (D133)');
  assert.deepEqual(of('stay'), { control: 'next', command: { cmd: 'next' }, enabled: false }, 'nor during Aguanta');
  assert.deepEqual(of('hold'), { control: 'next', command: { cmd: 'next' }, enabled: true }, 'Següent ends Parlem (D142)');
});

test("the night's last round's Celebration: no Interval after it, so no default: A never ends the night (D364)", () => {
  assert.equal(of('celebrationBingo')?.control, 'interval');
  const last = { ...FIXTURES.celebrationBingo(NOW).state, lastRound: true };
  assert.equal(defaultAction(input(last)), null);
});

test('a Check: the big button, with the step each press expects; nothing under review or between cards', () => {
  assert.deepEqual(of('checkStarted'), { control: 'check', command: { cmd: 'checkNext', args: { claimId: 'cl-5', step: 0 } }, enabled: true }, 'the first reveal');
  assert.deepEqual(of('check')?.command, { cmd: 'checkNext', args: { claimId: 'cl-5', step: 2 } });
  assert.deepEqual(of('checkValid')?.command, { cmd: 'checkNext', args: { claimId: 'cl-7', step: 4 } }, 'the cue: «Celebrem!»');
  assert.deepEqual(of('checkFailed')?.command, { cmd: 'checkNext', args: { claimId: 'cl-5', step: 4 } }, 'the cue: «Fallada»');
  assert.deepEqual(of('checkWrongType')?.command, { cmd: 'checkNext', args: { claimId: 'cl-8', step: 0 } }, 'a card of the wrong type: the first press is the cue');
  assert.deepEqual(of('checkCelebrateNext')?.command, { cmd: 'checkNext', args: { claimId: 'cl-6', step: 2 } }, 'the shared Celebration');
  assert.deepEqual(of('checkAuto')?.command, { cmd: 'checkAuto', args: { on: false } }, '«Seguides» on: a press stops it');
  assert.equal(of('checkReview'), null, 'under review A does nothing (D135)');
  assert.equal(of('checkCuePass'), null, 'the next card comes on screen by itself');
});

test('the claim pad, while open, takes A: «Comprovar» its numbers, nothing while it has none', () => {
  const s = FIXTURES.check(NOW).state;
  const claim = { cardIds: [57, 204], kind: 'line' as const };
  assert.deepEqual(defaultAction({ ...input(s), pad: { claim } }), { control: 'claimPad', command: { cmd: 'claim', args: claim }, enabled: true });
  assert.equal(defaultAction({ ...input(s), pad: { claim: null } }), null, 'never the Check underneath');
});

test("Q34: for the remote, a pad open on another console takes A: that pad's big button, pressed there, once it can send", () => {
  const padOpen = { pad: 'claim' as const, clientId: 'Tauleta-ab12', label: 'Tauleta-ab12', ready: true, presses: 0, sinceMs: NOW };
  for (const name of ['play', 'stay', 'hold', 'check', 'pause', 'celebration']) {
    const s = { ...FIXTURES[name](NOW).state, padOpen };
    assert.deepEqual(defaultAction({ ...input(s), padElsewhere: { ready: true } }), { control: 'padElsewhere', command: { cmd: 'padPress' }, enabled: true }, name);
    assert.deepEqual(defaultAction({ ...input(s), padElsewhere: { ready: false } }), { control: 'padElsewhere', command: { cmd: 'padPress' }, enabled: false }, `${name}: nothing typed yet`);
    // Without it (no pad elsewhere as far as this input says): Next, greyed meanwhile (Q33).
    const own = defaultAction(input(s));
    assert.notEqual(own?.control, 'padElsewhere', name);
    if (own?.control === 'next') assert.equal(own.enabled, false, `${name}: Next waits for the pad`);
  }
  // This console's own pad comes first.
  const s = { ...FIXTURES.play(NOW).state, padOpen };
  const claim = { cardId: 57, kind: 'line' as const };
  assert.equal(defaultAction({ ...input(s), pad: { claim }, padElsewhere: { ready: true } })?.control, 'claimPad');
  const sent: unknown[][] = [];
  const act = ((cmd: string, ...args: unknown[]) => (sent.push([cmd, ...args]), 'r1')) as Parameters<typeof sendDefault>[0];
  assert.equal(sendDefault(act, defaultAction({ ...input(s), padElsewhere: { ready: true } })), 'r1');
  assert.equal(sendDefault(act, defaultAction({ ...input(s), padElsewhere: { ready: false } })), null);
  assert.deepEqual(sent, [['padPress']]);
  // The → key and the clicker: never another console's pad (only the remote's A); otherwise the default action.
  assert.equal(keyDefault(defaultAction({ ...input(s), padElsewhere: { ready: true } })), null);
  assert.deepEqual(keyDefault(of('play')), of('play'));
  assert.equal(keyDefault(null), null);
});

test("the night's Welcome: A goes on to round 1's prizes, then Barreja; a press just after the step changed waits", () => {
  const toPrizes = of('openingWelcome');
  assert.deepEqual(toPrizes, { control: 'toPrizes', command: { cmd: 'roundIntro', args: { number: 1 } }, enabled: true });
  assert.equal(of('openingIntro')?.control, 'shuffle');
  const settle = new DefaultSettle(CONSOLE.defaultSettleMs);
  settle.see(defaultStep(toPrizes), 0);
  assert.equal(settle.settled(defaultStep(of('openingIntro')), 5000), false, 'a double press of A never shuffles');
  assert.equal(settle.settled(defaultStep(of('openingIntro')), 5000 + CONSOLE.defaultSettleMs), true);
});

test('a double tap on «Començar la nit» never skips the Welcome, which would unlock the prizes on the phones', () => {
  const settle = new DefaultSettle(CONSOLE.defaultSettleMs);
  settle.see(defaultStep(null, 'before'), 0);
  const toPrizes = defaultStep(of('openingWelcome'), 'roundStart');
  settle.see(toPrizes, 5000);
  assert.equal(settle.settled(toPrizes, 5200), false);
  assert.equal(settle.settled(toPrizes, 5000 + CONSOLE.defaultSettleMs), true);
  assert.equal(defaultStep(null, 'play'), null, 'nothing to press elsewhere is no step');
});

test('round start: Barreja once introduced, nothing during the Shuffle, then Següent', () => {
  // Bare: the engine plays the introduced round's card type (roundIntro sent it).
  assert.deepEqual(of('roundStart'), { control: 'shuffle', command: { cmd: 'newRound' }, enabled: true });
  assert.equal(of('shuffle'), null, 'the Shuffle runs');
  const shuffle = FIXTURES.shuffle(NOW).state.shuffle;
  assert.ok(shuffle);
  assert.deepEqual(of('shuffle', shuffle.endAtMs), { control: 'next', command: { cmd: 'next' }, enabled: true }, 'shuffled: the first song');
});

test("the default action is the cluster's big button wherever it is one of the big place's (the user's F2 and F22)", () => {
  const BIG: Partial<Record<DefaultControl, ClusterLayout['big']>> = { next: 'next', shuffle: 'shuffle', interval: 'interval', roundIntro: 'roundIntro', toPrizes: 'toPrizes' };
  let seen = 0;
  for (const [name, make] of Object.entries(FIXTURES)) {
    const state = make(NOW).state;
    const flow = flowOf(state);
    const action = defaultAction(input(state));
    const big = action ? BIG[action.control] : undefined;
    // The Check board takes the cluster's place in a Check.
    if (!big || flow.scene === 'check') continue;
    seen++;
    assert.equal(clusterLayout(flow.scene, state.lastRound, flow.celebration?.kind ?? null, flow.intro !== null, false, flow.intro?.welcome === true).big, big, name);
  }
  assert.ok(seen > 5);
  // «Barreja» at a round's start, «Passa al descans» after a Bingo: what A sends is the big button.
  assert.equal(of('roundStart')?.control, 'shuffle');
  assert.equal(of('celebrationBingo')?.control, 'interval');
});

test('Celebration: Següent after a Line, the Interval after a Bingo', () => {
  assert.deepEqual(of('celebration'), { control: 'next', command: { cmd: 'next' }, enabled: true });
  assert.deepEqual(of('celebrationBingo'), { control: 'interval', command: { cmd: 'interval' }, enabled: true });
});

test("the Interval starts the next round, with its kind, card type and side from the plan when there is one", () => {
  assert.deepEqual(of('interval'), { control: 'roundIntro', command: { cmd: 'roundIntro', args: { number: 4 } }, enabled: true });
  const plan = { rounds: [1, 2, 3, 4].map((number) => ({ number, kind: number === 4 ? 'special' : 'normal', line: [], bingo: [] })) } as unknown as GamePlan;
  const withPlan = defaultAction(input(FIXTURES.interval(NOW).state, NOW, plan));
  assert.deepEqual(withPlan?.command, { cmd: 'roundIntro', args: { number: 4, kind: 'special', cardType: 'especial', side: 1 } }, "a plan without card types or sides: the kind's default, side 1");
  plan.rounds[3] = { ...plan.rounds[3], kind: 'normal', cardType: 'desgraciat', side: 2 };
  assert.deepEqual(defaultAction(input(FIXTURES.interval(NOW).state, NOW, plan))?.command, { cmd: 'roundIntro', args: { number: 4, kind: 'normal', cardType: 'desgraciat', side: 2 } });
  // The round after (F73: outOfPlay.next), and from an engine that sends none, the Break's next round: the same.
  const { outOfPlay: _sent, ...older } = FIXTURES.interval(NOW).state;
  assert.deepEqual(defaultAction(input(older, NOW, plan))?.command, { cmd: 'roundIntro', args: { number: 4, kind: 'normal', cardType: 'desgraciat', side: 2 } });
});

test('Pausa: end it, whatever the scene underneath', () => {
  assert.deepEqual(of('pause'), { control: 'endPause', command: { cmd: 'pause', args: { on: false } }, enabled: true });
  const s = FIXTURES.checkValid(NOW).state;
  assert.equal(defaultAction(input({ ...s, pause: { sinceMs: NOW - 1000, overlay: true } }))?.control, 'endPause');
});

test("a pad open during Pausa: its numbers are claimed (or its finalists sent); with none yet, A does nothing; another console's pad is pressed there", () => {
  const paused = input(FIXTURES.pause(NOW).state);
  const claim = { cardId: 57, kind: 'line' } as const;
  assert.deepEqual(defaultAction({ ...paused, pad: { claim } }), { control: 'claimPad', command: { cmd: 'claim', args: claim }, enabled: true });
  assert.equal(defaultAction({ ...paused, pad: { claim: null } }), null);
  const command = { cardIds: [401, 402] };
  assert.deepEqual(defaultAction({ ...paused, finalePad: { command } }), { control: 'finalePad', command: { cmd: 'finale', args: command }, enabled: true });
  assert.deepEqual(defaultAction({ ...paused, padElsewhere: { ready: true } }), { control: 'padElsewhere', command: { cmd: 'padPress' }, enabled: true });
  assert.equal(defaultAction(paused)?.control, 'endPause', 'no pad: A ends Pausa, as always');
});

test('before and after the night, and without a snapshot: nothing', () => {
  assert.equal(of('before'), null);
  assert.equal(of('after'), null);
  assert.equal(defaultAction(input(null)), null);
});

test("D304: the Wii's A sends nothing at the doors; «Començar la nit» is a tap only", () => {
  const sent: unknown[][] = [];
  const act = ((cmd: string, ...args: unknown[]) => (sent.push([cmd, ...args]), 'r1')) as Parameters<typeof sendDefault>[0];
  assert.equal(sendDefault(act, of('before')), null);
  assert.deepEqual(sent, []);
});

test('sendDefault sends exactly the command, and nothing for a disabled or missing default', () => {
  const sent: unknown[][] = [];
  const act = ((cmd: string, ...args: unknown[]) => (sent.push([cmd, ...args]), 'r1')) as Parameters<typeof sendDefault>[0];
  assert.equal(sendDefault(act, of('checkValid')), 'r1');
  assert.equal(sendDefault(act, of('checkAuto')), 'r1');
  assert.equal(sendDefault(act, of('play')), 'r1');
  assert.equal(sendDefault(act, of('spin')), null);
  assert.equal(sendDefault(act, null), null);
  assert.deepEqual(sent, [['checkNext', { claimId: 'cl-7', step: 4 }], ['checkAuto', { on: false }], ['next']]);
});

test("one press is one step: a press just after the default action changed to another step is ignored (the verify's race, 4 Dec)", () => {
  const settle = new DefaultSettle(CONSOLE.defaultSettleMs);
  const toBreak = defaultStep(of('celebrationBingo'));
  const intro = defaultStep(of('interval'));
  assert.deepEqual([toBreak, intro], ['interval:interval', 'roundIntro:roundIntro']);
  settle.see(toBreak, NOW);
  assert.ok(settle.settled(toBreak, NOW + 50), '«Passa al descans» since the Celebration showed it');
  // The Bingo's Celebration passes to the Break by itself; «Passa al descans», pressed 207 ms after, lands on «Introducció».
  settle.see(intro, NOW + 60_000);
  assert.equal(settle.settled(intro, NOW + 60_207), false, 'the press meant for «Passa al descans» starts no intro');
  assert.equal(settle.settled(intro, NOW + 60_000 + CONSOLE.defaultSettleMs - 1), false);
  assert.ok(settle.settled(intro, NOW + 60_000 + CONSOLE.defaultSettleMs), 'a press once it has settled goes');
  assert.equal(settle.changedAtMs, NOW + 60_000);
});

test('one press is one step: every reveal of a Check is the same step; its stop turning into the cue is another; from nothing, no wait', () => {
  const settle = new DefaultSettle(CONSOLE.defaultSettleMs);
  // Each «Destapa» reveals the next song: the same step, pressed as fast as the presenters like.
  settle.see(defaultStep(of('check')), NOW);
  assert.ok(settle.settled(defaultStep(of('checkValid')), NOW + CONSOLE.defaultSettleMs));
  for (let t = 1; t <= 5; t++) assert.ok(settle.settled(defaultStep(of('check')), NOW + CONSOLE.defaultSettleMs + 100 * t), `reveal ${t}`);
  // «Destapant…» reached the cue by itself: a tap meant to stop it doesn't give the cue.
  assert.equal(defaultStep(of('checkAuto')), 'check:checkAuto');
  settle.see(defaultStep(of('checkAuto')), NOW + 5000);
  settle.see(defaultStep(of('checkCueFail')), NOW + 9000);
  assert.equal(settle.settled(defaultStep(of('checkCueFail')), NOW + 9200), false);
  // Nothing to press (the Shuffle's countdown), then Següent: a press as it ends goes at once.
  const shuffle = new DefaultSettle(CONSOLE.defaultSettleMs);
  shuffle.see(defaultStep(of('roundStart')), NOW);
  shuffle.see(null, NOW + 100);
  shuffle.see(defaultStep(of('play')), NOW + 5000);
  assert.ok(shuffle.settled(defaultStep(of('play')), NOW + 5001));
  // …but a change through nothing within the wait still waits: from the first change.
  shuffle.see(null, NOW + 9000);
  assert.equal(shuffle.settled(defaultStep(of('interval')), NOW + 9300), false);
  assert.ok(shuffle.settled(defaultStep(of('interval')), NOW + 9000 + CONSOLE.defaultSettleMs));
  assert.equal(defaultStep(null), null);
});

test("«Començar la nit» asks for the Welcome only from an engine that has it (a laptop not updated yet refuses the field)", () => {
  const { state } = FIXTURES.before(NOW);
  assert.equal(nightStartArgs(null, { ...state, introTrack: null }).welcome, true);
  const { introTrack: _, ...old } = { ...state, introTrack: null };
  assert.equal('welcome' in nightStartArgs(null, old), false);
  assert.equal('welcome' in nightStartArgs(null, null), false);
});
