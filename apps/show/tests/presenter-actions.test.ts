// The presenters' actions Sound engine found wrong after the 28 Nov realistic test (whats-left 2.4; apps/show/docs/HANDOFF.md
// › What's left, §2), each reproduced first: Back after a Check's cue, Pausa from Aguanta, the two-level lock, Aguanta
// in a Spin's last moment. Fake clock, real analysis data, real cards.
import { HAS_DATA, NO_CARD, dataTest as test } from './support/data.ts';
import assert from 'node:assert/strict';
import { makeCommand, type CommandFields } from '@quina/protocol';
import { FLOW, HOLD } from '../engine/src/config.ts';
import { cardSongIds, type Card } from '../engine/src/game/cards.ts';
import type { Effect, EffectOf, EffectType } from '../engine/src/show/show.ts';
import { setup, songs, allCards, type Harness } from './support/harness.ts';

const find = <T extends EffectType>(effects: readonly Effect[], type: T) => effects.find((e): e is EffectOf<T> => e.type === type);
const rejected = (effects: readonly Effect[]) => effects.filter((e) => e.type === 'reject').map((e) => e.reason);

/** A normal card whose 12 songs are all playable, and a Queue that completes its top row first (flow.test.ts's). */
const catalog = new Set(songs.map((s) => s.id));
const playable = (c: Card) => cardSongIds(c).flat().every((id) => catalog.has(id));
const card = allCards.find((c) => c.type === 'normal' && c.id <= 200 && playable(c)) ?? (HAS_DATA ? undefined : NO_CARD);
assert.ok(card);
const rows = cardSongIds(card);
const onCard = new Set(rows.flat());
const fillers = songs.map((s) => s.id).filter((id) => !onCard.has(id));
const QUEUE = [...rows[0], fillers[0], fillers[1], ...rows[1], ...rows[2], ...fillers.slice(2)];
const loser = allCards.find((c) => c.type === 'normal' && c.id !== card.id && c.id <= 200 && cardSongIds(c).every((row) => row.some((id) => !QUEUE.slice(0, 14).includes(id)))) ?? (HAS_DATA ? undefined : NO_CARD);
assert.ok(loser);

function flow(seed = 3) {
  const h = setup({ seed, cards: allCards, cardsInPlay: '1-200', fixedQueue: QUEUE, settings: { autoAdvance: false } });
  h.send('unlock');
  return h;
}

function landSongs(h: Harness, count: number) {
  for (let i = 0; i < count; i++) {
    const position = h.show.position;
    h.send('next');
    h.until(() => h.show.position === position + 1 && h.show.status === 'playing');
  }
}

// ---------------------------------------------------------------------------------------- Back after a Check's cue
test("Back after a Check's cue is refused (D127, D134: only while revealing): a failed last card still goes back to the round", () => {
  const h = flow();
  landSongs(h, 3);
  h.send('claim', { cardId: loser.id });
  h.pressCue();
  assert.equal(h.show.check?.info.cue, 'fail');
  const position = h.show.position;
  assert.deepEqual(rejected(h.send('back')), ['invalid'], 'its ✗ is on screen: nothing to step back');
  assert.equal(h.show.position, position, 'no landing undone');
  h.advance(FLOW.check.nextCardSec + 0.1);
  assert.deepEqual([h.show.scene, h.show.hold?.reason], ['play', 'checkFailed'], 'the round goes on, not stuck in an empty Check');
  // Back works again once the Check is over.
  assert.deepEqual(rejected(h.send('back')), []);
  assert.equal(h.show.position, position - 1);
});

test("Back while a shared Celebration waits for its press (one card passed, the last failed) is refused: the Winner's Celebration still comes", () => {
  const h = flow();
  landSongs(h, 4);
  h.send('claim', { cardIds: [card.id, loser.id] });
  h.pressCue('cl-1');
  h.advance(FLOW.check.nextCardSec + 0.1);
  h.pressCue('cl-2');
  const cn = h.show.celebrationNext;
  assert.ok(cn);
  assert.deepEqual(rejected(h.send('back')), ['invalid']);
  assert.deepEqual(h.show.celebrationNext, cn, 'still waiting for its press');
  h.send('checkNext', cn);
  assert.equal(h.show.scene, 'celebration');
  assert.deepEqual(h.show.celebration?.cardIds, [card.id]);
});

// ---------------------------------------------------------------------------------------- Pausa from Aguanta
test('Pausa from Aguanta: Next still plays the transition into the next song (D128)', () => {
  const h = flow();
  landSongs(h, 1);
  h.send('hold', { on: true, duck: false });
  assert.equal(h.show.hold?.ducked, false, 'Aguanta');
  h.send('pause', { on: true });
  const out = h.send('next');
  assert.deepEqual(rejected(out), [], 'Pausa: the tablet\'s Següent plays the transition');
  assert.equal(h.show.pause, null, 'Next ends Pausa');
  assert.ok(h.show.transition || h.show.pending, 'the next song is on its way');
  h.until(() => h.show.position === 1 && h.show.status === 'playing');
});

// ---------------------------------------------------------------------------------------- the two-level lock
const TABLET = 'tauleta-a1b2c';
const LAPTOP = 'portatil-x9y8z';
const from = <C extends 'hold' | 'pause' | 'suspense' | 'twoLevelHold'>(h: Harness, sender: string, cmd: C, fields: CommandFields[C]) =>
  h.dispatch({ ...makeCommand(cmd, fields as never), from: sender });

test("D234's lock covers only the held button: another console's other two-level button works as usual (screens.md)", () => {
  const h = flow();
  landSongs(h, 1);
  // The tablet holds Parlem (on its way to Pausa).
  from(h, TABLET, 'twoLevelHold', { button: 'hold', on: true });
  from(h, TABLET, 'hold', { on: true, duck: true });
  assert.equal(h.show.hold?.ducked, true);
  // The laptop's Parlem and Pausa are the held button's: refused.
  assert.deepEqual(rejected(from(h, LAPTOP, 'hold', { on: false })), ['busy'], "Parlem's tap off is Parlem's");
  assert.deepEqual(rejected(from(h, LAPTOP, 'pause', { on: true })), ['busy']);
  // Its Aguanta works: the Hold switches to Aguanta in place.
  assert.deepEqual(rejected(from(h, LAPTOP, 'hold', { on: true, duck: false })), []);
  assert.equal(h.show.hold?.ducked, false);
  from(h, TABLET, 'twoLevelHold', { button: 'hold', on: false });

  // The other way round: the tablet holds Aguanta; the laptop's Parlem works, its Suspens doesn't.
  from(h, TABLET, 'twoLevelHold', { button: 'stay', on: true });
  assert.deepEqual(rejected(from(h, LAPTOP, 'suspense', { on: true })), ['busy']);
  assert.deepEqual(rejected(from(h, LAPTOP, 'hold', { on: false })), ['busy'], "Aguanta's tap off is Aguanta's");
  assert.deepEqual(rejected(from(h, LAPTOP, 'hold', { on: true, duck: true })), []);
  assert.equal(h.show.hold?.ducked, true, 'Parlem');
  // The holder's own presses always act.
  assert.deepEqual(rejected(from(h, TABLET, 'hold', { on: false })), []);
  assert.equal(h.show.status, 'playing');
});

// ---------------------------------------------------------------------------------------- Aguanta in a Spin's last moment
test("Aguanta in a Spin's last 0.15 s holds the song that lands at full volume: Aguanta, not Parlem; Next ends it (F41)", () => {
  const h = flow();
  landSongs(h, 1);
  h.send('next');
  const t = h.show.transition;
  assert.ok(t);
  h.until(() => h.show.transition != null && h.show.transition.T - h.env.now() < HOLD.cancelMinSec * 0.6);
  assert.deepEqual(rejected(h.send('hold', { on: true, duck: false })), []);
  h.until(() => h.show.transition == null);
  assert.equal(h.show.position, 1, 'it landed');
  assert.deepEqual([h.show.status, h.show.hold?.ducked], ['hold', false], 'Aguanta');
  assert.ok(!h.log.slice(-40).some((e) => e.type === 'duck' && e.db < 0), 'never ducked');
  assert.deepEqual(rejected(h.send('next')), []);
  assert.deepEqual([h.show.status, h.show.hold], ['transition', null]);
});

// ---------------------------------------------------------------------------------------- Next during Aguanta (F41)
test('Next during Aguanta (F41): it ends Aguanta and starts the Spin out of the song, as a press in play does; Aguanta stops only the auto-advance', () => {
  // The same night twice: a press in play, and a press in Aguanta at the same moment.
  const spin = (stay: boolean) => {
    const h = setup({ seed: 3, cards: allCards, cardsInPlay: '1-200', fixedQueue: QUEUE, settings: { autoAdvance: true } });
    h.send('unlock');
    landSongs(h, 2);
    assert.ok(h.show.timers.autoAt != null, 'auto-advance is on');
    if (stay) {
      h.send('hold', { on: true, duck: false });
      assert.deepEqual([h.show.status, h.show.hold?.ducked, h.show.timers.autoAt], ['hold', false, null], 'Aguanta: no auto-advance');
    }
    h.advance(1);
    const out = h.send('next');
    return { h, out };
  };
  const play = spin(false);
  const { h, out } = spin(true);
  assert.deepEqual(rejected(out), [], 'not refused');
  const start = find(out, 'startTransition');
  assert.ok(start, 'the Spin starts at once');
  assert.deepEqual([h.show.status, h.show.hold, h.show.loop], ['transition', null, null], 'Aguanta is over');
  assert.equal(start.fromHoldMusic, false, 'out of the song, not out of any Hold music');
  assert.ok(!out.some((e) => e.type === 'duck' && e.db < 0), 'never ducked');
  const pressed = find(play.out, 'startTransition');
  assert.ok(pressed);
  assert.deepEqual([start.plan.recipe, start.plan.T, start.plan.hook.id], [pressed.plan.recipe, pressed.plan.T, pressed.plan.hook.id], 'the Spin a press in play plans');
  // It lands, and the auto-advance runs again.
  h.until(() => h.show.position === 3 && h.show.status === 'playing');
  assert.ok(h.show.timers.autoAt != null, 'auto-advance on again');
});

test('Next during Aguanta with its Repeat armed (D239, Q7): the Repeat ends and the Spin plans from where the song is', () => {
  const h = flow();
  landSongs(h, 1);
  h.send('hold', { on: true, duck: false });
  // Left in Aguanta until its Repeat is armed, near its end.
  h.until(() => h.show.loop?.purpose === 'stay', 400);
  const out = h.send('next');
  assert.deepEqual(rejected(out), []);
  assert.ok(find(out, 'startTransition'));
  assert.deepEqual([h.show.loop, h.show.hold, h.show.status], [null, null, 'transition']);
  h.until(() => h.show.position === 1 && h.show.status === 'playing');
});

test('Next is still refused in a Suspense (D133) and in a Check; it ends Parlem (D142)', () => {
  const h = flow();
  landSongs(h, 1);
  h.send('suspense', { on: true });
  assert.ok(h.show.suspense);
  assert.deepEqual(rejected(h.send('next')), ['nextBlocked'], 'a Suspense lands when B is let go');
  h.send('suspense', { on: false, cancel: true });
  h.send('hold', { on: false });
  h.send('hold', { on: true, duck: true });
  assert.deepEqual(rejected(h.send('next')), [], 'Next ends Parlem');
  assert.equal(h.show.hold, null);
  h.until(() => h.show.position === 1 && h.show.status === 'playing');
  h.send('claim', { cardId: loser.id });
  assert.equal(h.show.scene, 'check');
  assert.deepEqual(rejected(h.send('next')), ['wrongScene']);
});

test("D234's lock still holds with Next in Aguanta: another console's Aguanta and Suspens stay refused while one holds B; Next is no two-level button's, as with Parlem", () => {
  const h = flow();
  landSongs(h, 1);
  // The laptop's remote holds B: Aguanta, with the lock.
  from(h, LAPTOP, 'twoLevelHold', { button: 'stay', on: true });
  from(h, LAPTOP, 'hold', { on: true, duck: false });
  assert.deepEqual([h.show.hold?.ducked, h.show.snapshot().twoLevelHeld?.clientId], [false, LAPTOP]);
  assert.deepEqual(rejected(from(h, TABLET, 'hold', { on: false })), ['busy'], "Aguanta's tap off is the holder's");
  assert.deepEqual(rejected(from(h, TABLET, 'suspense', { on: true })), ['busy']);
  // The tablet's Següent: a manual advance (F41), as it ends a held Parlem.
  assert.deepEqual(rejected(h.dispatch({ ...makeCommand('next'), from: TABLET })), []);
  assert.equal(h.show.status, 'transition');
  // B still down: the lock stays until it is let go; the other console's Suspens is still refused.
  assert.equal(h.show.snapshot().twoLevelHeld?.button, 'stay');
  assert.deepEqual(rejected(from(h, TABLET, 'suspense', { on: true })), ['busy']);
  // B let go: its Aguanta off finds no Hold (refused quietly), and the Spin lands.
  assert.deepEqual(rejected(from(h, LAPTOP, 'hold', { on: false })), ['notHolding']);
  from(h, LAPTOP, 'twoLevelHold', { button: 'stay', on: false });
  assert.equal(h.show.snapshot().twoLevelHeld, null);
  h.until(() => h.show.position === 1 && h.show.status === 'playing');
});

// ---------------------------------------------------------------------------------------- the last card's plaque
test("the last card's pass shows its plaque («Línia correcta!», D383) before its Celebration (whats-left 3.4), its fanfare on the cue (F9); a claim meanwhile is checked first", () => {
  const h = flow();
  landSongs(h, 4);
  h.send('claim', { cardId: card.id });
  for (let k = 0; k < 4; k++) {
    h.send('checkNext', { claimId: 'cl-1', step: k });
    h.advance(2);
  }
  const cue = h.send('checkNext', { claimId: 'cl-1', step: 4 });
  assert.deepEqual([h.show.scene, h.show.check?.info.cue, h.show.snapshot().check?.cue], ['check', 'pass', 'pass'], 'its plaque on screen');
  const fanfare = (out: readonly Effect[]) => out.filter((e) => e.type === 'sfx' && (e.name === FLOW.celebration.fanfare || e.name === 'orchestra-hit'));
  assert.equal(fanfare(cue).length, 1, '«Celebrem!» sounds only the fanfare at once');
  const later = h.advance(FLOW.check.passPlaqueSec + 0.05);
  assert.equal(h.show.scene, 'celebration');
  assert.deepEqual(fanfare(later), [], 'the Celebration does not sound them again');

  // A claim during the plaque: its Check comes first; it fails, and the Celebration waits for its press.
  const g = flow();
  landSongs(g, 4);
  g.send('claim', { cardId: card.id });
  for (let k = 0; k <= 4; k++) {
    g.send('checkNext', { claimId: 'cl-1', step: k });
    if (g.show.check?.buildup) g.advance(2);
  }
  g.advance(0.5);
  g.send('claim', { cardId: loser.id });
  g.advance(0.1);
  assert.equal(g.show.check?.info.claimId, 'cl-2');
  g.pressCue('cl-2');
  assert.ok(g.show.celebrationNext);
  // Its plaque was cut short by the other card's Check: the press that starts the Celebration sounds the fanfare again.
  assert.equal(fanfare(g.send('checkNext', g.show.celebrationNext)).length, 1);
  assert.deepEqual([g.show.scene, g.show.celebration?.cardIds], ['celebration', [card.id]]);
});
