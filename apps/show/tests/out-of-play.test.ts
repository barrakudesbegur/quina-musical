// Out of play (F73, protocol/out-of-play.ts): no round is in play at the doors, in a Break, at a round's intro before its
// Shuffle (F56's way back to the Break included) and after the night; a round is in play from its Shuffle until the Game
// leaves its Celebration. The helpers read it from the state, and work it out for an engine that sends none. Every scene
// on the engine, the way a night goes through them, and the pure rules (the round after, the Break's length).
import test from 'node:test';
import assert from 'node:assert/strict';
import { HAS_DATA, NO_CARD, dataTest } from './support/data.ts';
import {
  breakSecAfter,
  checkGamePlan,
  comingRound,
  outOfPlayOf,
  replayJournal,
  roundInPlay,
  roundOnScreen,
  type GamePlan,
  type JournalEntry,
  type OutOfPlay,
  type OutOfPlayFields,
  type RoundKind,
} from '@quina/protocol';
import { FLOW } from '../engine/src/config.ts';
import { cardSongIds, type Card } from '../engine/src/game/cards.ts';
import type { Effect } from '../engine/src/show/show.ts';
import { setup, songs, allCards, type Harness } from './support/harness.ts';

const journalOf = (effects: readonly Effect[]): JournalEntry[] => effects.flatMap((e) => (e.type === 'journal' ? [e.entry] : []));
const rejected = (effects: readonly Effect[]) => effects.filter((e) => e.type === 'reject').map((e) => e.reason);

/** A normal card whose songs all play, and a Queue that completes its top row at song 4 and the card at song 14. */
const catalog = new Set(songs.map((s) => s.id));
const card: Card | undefined = allCards.find((c) => c.type === 'normal' && c.id <= 200 && cardSongIds(c).flat().every((id) => catalog.has(id))) ?? (HAS_DATA ? undefined : NO_CARD);
assert.ok(card);
const rows = cardSongIds(card);
const onCard = new Set(rows.flat());
const fillers = songs.map((s) => s.id).filter((id) => !onCard.has(id));
const QUEUE = [...rows[0], fillers[0], fillers[1], ...rows[1], ...rows[2], ...fillers.slice(2)];

/** A night of `kinds`, a Throw of 10 minutes after round 2 when there is one. */
function planOf(kinds: RoundKind[]): GamePlan {
  const checked = checkGamePlan({
    v: 3, edition: '26', title: 'Q', prizeReveal: 'perRound', sponsors: [],
    rounds: kinds.map((kind, i) => ({ number: i + 1, kind, line: [], bingo: [] })),
    schedule: { startAtMs: null, roundMinutes: 25, intervalMinutes: 3, ...(kinds.length > 2 ? { throws: [{ afterRound: 2, minutes: 10 }] } : {}) },
    cheatSheet: { claimRules: [], specialRoundRules: [] },
  });
  assert.ok(checked.ok, checked.ok ? '' : checked.errors.join('; '));
  return checked.plan;
}
const NIGHT = planOf(['normal', 'desgraciat', 'normal']);

/** The doors of a night on QUEUE, with `plan` (none: a dev run). */
function doors(plan: GamePlan | null = NIGHT): Harness {
  const h = setup({ seed: 3, cards: allCards, cardsInPlay: '1-200', fixedQueue: QUEUE, settings: { autoAdvance: false }, shuffled: false });
  if (plan) h.show.setPlan(plan);
  h.send('unlock');
  return h;
}

function land(h: Harness, count: number) {
  for (let i = 0; i < count; i++) {
    const position = h.show.position;
    h.send('next');
    h.until(() => h.show.position === position + 1 && h.show.status === 'playing');
  }
}

/** From the doors to round 1's Bingo Celebration, through its intro, Shuffle, Line and Line Celebration; `seen` gets each
 * moment's state. */
function toBingo(h: Harness, seen: (name: string, s: OutOfPlayFields) => void = () => {}) {
  h.send('roundIntro');
  seen('round 1 intro', h.show.snapshot());
  h.send('newRound');
  seen('round 1 Shuffle', h.show.snapshot());
  h.advance(FLOW.shuffleSec + 0.1);
  land(h, 4);
  seen('play', h.show.snapshot());
  h.send('claim', { cardId: card!.id });
  seen('check', h.show.snapshot());
  h.pressCue();
  assert.equal(h.show.celebration?.kind, 'line');
  seen('Line Celebration', h.show.snapshot());
  h.send('next');
  h.until(() => h.show.status === 'playing');
  land(h, 9);
  h.send('claim', { cardId: card!.id });
  h.pressCue();
  assert.equal(h.show.celebration?.kind, 'bingo');
  seen('Bingo Celebration', h.show.snapshot());
}

/**
 * Out of play as `state` says it, read through the helpers: what an engine that sends none works out from the scene, the
 * intro and the Break, and the state's own when it sends one (here the expected value itself, as the engine will).
 */
function expectOutOfPlay(name: string, state: OutOfPlayFields, plan: GamePlan | null, expected: OutOfPlay | null) {
  const { outOfPlay: _sent, ...older } = state;
  assert.deepEqual(outOfPlayOf(older, plan), expected, `${name}: worked out without the state's field`);
  assert.deepEqual(outOfPlayOf({ ...older, outOfPlay: expected }, plan), expected, `${name}: the state's own field`);
  assert.equal(roundInPlay(older, plan), expected === null, `${name}: in play`);
}

dataTest('a night through every scene: out of play at the doors, at an intro, in a Break, after; in play from the Shuffle through the Celebration', () => {
  const h = doors();
  const r1 = comingRound(NIGHT, 1);
  const r2 = comingRound(NIGHT, 2);
  assert.deepEqual(r2, { number: 2, kind: 'desgraciat', cardType: 'especial', side: 1 });
  expectOutOfPlay('the doors', h.show.snapshot(), NIGHT, { previous: null, next: r1 });
  assert.equal(roundOnScreen(h.show.snapshot(), NIGHT), null, 'the doors name no round («Quina Musical»)');

  toBingo(h, (name, s) => {
    if (name === 'round 1 intro') {
      expectOutOfPlay(name, s, NIGHT, { previous: null, next: r1 });
      assert.deepEqual(roundOnScreen(s, NIGHT), { number: 1, kind: 'normal' });
    } else {
      expectOutOfPlay(name, s, NIGHT, null);
      assert.deepEqual(roundOnScreen(s, NIGHT), { number: 1, kind: 'normal' }, `${name}: the round in play`);
    }
  });

  // The Break after round 1: the round before is 1, the round after the plan's 2 (the Desgraciat, on the especial card).
  h.send('interval');
  const brk = h.show.snapshot();
  expectOutOfPlay('the Break', brk, NIGHT, { previous: 1, next: r2 });
  assert.equal(brk.round.number, 1, "the state's round is still the last one started");
  assert.equal(brk.interval?.nextRound, r2?.number);
  assert.deepEqual(roundOnScreen(brk, NIGHT), { number: 2, kind: 'desgraciat' }, 'the Break names the round after (F51, F67)');

  // Its intro, out of the Break: still out of play, naming the introduced round.
  h.send('roundIntro', { number: 2, kind: 'desgraciat', cardType: 'especial', side: 1 });
  const intro = h.show.snapshot();
  expectOutOfPlay('the intro out of a Break', intro, NIGHT, { previous: 1, next: r2 });
  assert.equal(intro.intro?.afterBreak, true);
  assert.deepEqual(roundOnScreen(intro, NIGHT), { number: 2, kind: 'desgraciat' });

  // F56: Enrere at the intro, back to the Break: the same Break, out of play.
  assert.deepEqual(rejected(h.send('back')), []);
  expectOutOfPlay("F56's way back", h.show.snapshot(), NIGHT, { previous: 1, next: r2 });

  // The intro again, then its Shuffle: round 2 in play.
  h.send('roundIntro', { number: 2, kind: 'desgraciat', cardType: 'especial', side: 1 });
  h.send('newRound');
  const shuffled = h.show.snapshot();
  expectOutOfPlay("round 2's Shuffle", shuffled, NIGHT, null);
  assert.deepEqual(roundOnScreen(shuffled, NIGHT), { number: 2, kind: 'desgraciat' });

  // After the night, ended by hand mid-way: round 3 is still the round after (its intro is allowed there).
  h.send('endGame');
  const after = h.show.snapshot();
  expectOutOfPlay('after, with a round after', after, NIGHT, { previous: 2, next: comingRound(NIGHT, 3) });
  assert.equal(roundOnScreen(after, NIGHT), null, 'the end names no round (D365)');
  assert.deepEqual(replayJournal(journalOf(h.log)), h.show.record(), 'nothing new journaled: the record is the replay');
});

dataTest("an intro straight from a Bingo's Celebration is out of play; the night's last round's end has no round after it", () => {
  const h = doors();
  toBingo(h);
  assert.deepEqual(rejected(h.send('roundIntro', { number: 2, kind: 'desgraciat', cardType: 'especial', side: 1 })), []);
  const intro = h.show.snapshot();
  assert.equal(intro.intro?.afterBreak, false);
  expectOutOfPlay('the intro from a Celebration', intro, NIGHT, { previous: 1, next: comingRound(NIGHT, 2) });

  const last = planOf(['normal']);
  const one = doors(last);
  toBingo(one);
  assert.equal(one.show.snapshot().lastRound, true);
  expectOutOfPlay("the last round's Celebration", one.show.snapshot(), last, null);
  one.send('endGame');
  expectOutOfPlay('after the night', one.show.snapshot(), last, { previous: 1, next: null });
});

dataTest('without a plan (a dev run) the round after is the next number, a normal round on the normal card, side 1', () => {
  const h = doors(null);
  expectOutOfPlay('the doors', h.show.snapshot(), null, { previous: null, next: { number: 1, kind: 'normal', cardType: 'normal', side: 1 } });
  toBingo(h);
  h.send('interval');
  expectOutOfPlay('the Break', h.show.snapshot(), null, { previous: 1, next: { number: 2, kind: 'normal', cardType: 'normal', side: 1 } });
  assert.deepEqual(roundOnScreen(h.show.snapshot(), null), { number: 2, kind: 'normal' });
});

dataTest("an older engine's journal that drew round 1 at boot: at round 1's intro there is no round before", () => {
  const h = doors();
  // An engine from before R1-Q1 drew round 1's Queue as the page started, before its intro.
  h.show.startRound(1, 'normal', 'normal', 1);
  h.log.push(...h.show.flush());
  h.send('roundIntro');
  const intro = h.show.snapshot();
  assert.equal(intro.round.number, 1);
  assert.ok(intro.queue.length > 0, 'its Queue exists already');
  expectOutOfPlay('round 1 intro', intro, NIGHT, { previous: null, next: comingRound(NIGHT, 1) });
  // A restart from that journal comes back to the same reading.
  const r = setup({ seed: 3, cards: allCards, cardsInPlay: '1-200', restore: replayJournal(journalOf(h.log)), startSec: 0.5 });
  r.show.setPlan(NIGHT);
  expectOutOfPlay('round 1 intro, restarted', r.show.snapshot(), NIGHT, { previous: null, next: comingRound(NIGHT, 1) });
});

test('the round after comes from the plan, null past its last round; the Break after a round is its Throw, else the Interval', () => {
  const plan = planOf(['normal', 'desgraciat', 'normal']);
  assert.deepEqual(comingRound(plan, 1), { number: 1, kind: 'normal', cardType: 'normal', side: 1 });
  assert.deepEqual(comingRound(plan, 2), { number: 2, kind: 'desgraciat', cardType: 'especial', side: 1 });
  assert.equal(comingRound(plan, 4), null, 'none after the night');
  assert.deepEqual(comingRound(null, 7), { number: 7, kind: 'normal', cardType: 'normal', side: 1 });
  assert.equal(breakSecAfter(plan, 1, 99), 3 * 60, 'the planned Interval');
  assert.equal(breakSecAfter(plan, 2, 99), 10 * 60, 'a Throw planned there is its length');
  assert.equal(breakSecAfter(null, 2, 99), 99, 'no plan: the fallback');
});
