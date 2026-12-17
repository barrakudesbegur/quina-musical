// The phone's Break page (Q38, 3 Dec, the user's (b)): only in a Break; the coming round's name, its end, its card and
// its price on comandes, as the projector's Break has them (the user, 4 Dec 2026: "make sure they use the prices from
// comandes"); which of the phone's cards play it; the ring's minutes, as the projector's
// and the console's; and nothing about prizes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SAMPLE_PLAN } from '../../../../../packages/ui/fixtures/plan.ts';
import { parseCards } from '../../../../../packages/ui/data/catalog.ts';
import { readPrintedCardTypes } from '../../../../../packages/ui/data/card-types.ts';
import type { CardPrices } from '@quina/protocol';
import { publicPlan } from '../../../../../packages/ui/plan.ts';
import { emptyPublicState, type PublicState } from '../../../../player/feed/public.ts';
import { breakMinutesLeft, breakPage, breakPrice, breakRingLeft, introLook } from '../../../../player/logic/break.ts';
import { addCard, emptyData } from '../../../../player/logic/storage.ts';
import { S } from '../../../../player/strings.ts';

const TYPES = readPrintedCardTypes([
  {
    type: 'normal', name: 'Cartró normal', shortName: 'Normal', color: '#CFE8FF', title: 'QUINA QUINA!', priceCents: 250,
    sides: [{ side: 1, pool: '1', checkLabel: 'Normal 1–5' }, { side: 2, pool: '2', checkLabel: 'Normal 6–10' }],
  },
  {
    type: 'especial', name: 'Cartró especial', shortName: 'Especial', color: '#FFD9E8', title: 'QUINA QUINA!', priceCents: 500, priceRule: 'fixed',
    sides: [{ side: 1, pool: '1', checkLabel: 'Desgraciat' }, { side: 2, pool: '2', checkLabel: 'Especial' }],
  },
]);
assert.ok(TYPES);
/** comandes's prices as the cloud's /card-prices.json answers them: the coming round's normal card, the especial's. */
const PRICES: CardPrices = { linked: true, prices: { normal: 750, especial: 500 } };
const CATALOG = parseCards(
  [
    { id: 123, type: 'normal', sides: [{ side: 1, lines: [[2, 17, 41, 69], [11, 15, 31, 64], [3, 55, 66, 68]] }, { side: 2, lines: [[1, 4, 6, 8], [9, 10, 12, 13], [14, 16, 18, 19]] }] },
    { id: 57, type: 'normal', sides: [{ side: 1, lines: [[5, 14, 64, 75], [15, 18, 60, 69], [2, 62, 16, 20]] }, { side: 2, lines: [[21, 22, 23, 24], [25, 26, 27, 28], [29, 30, 32, 33]] }] },
    { id: 412, type: 'especial', sides: [{ side: 1, lines: [[19, 31, 59, 74], [45, 57, 65, 69], [1, 37, 48, 58]] }, { side: 2, lines: [[34, 35, 36, 38], [39, 40, 42, 43], [44, 46, 47, 49]] }] },
  ],
  TYPES,
);
const PLAN = publicPlan(SAMPLE_PLAN, [1, 2, 3]);
const CARDS = (() => {
  let data = emptyData('26');
  for (const id of [123, 57, 412]) {
    const added = addCard(data, id, 0);
    if (added.ok) data = added.data;
  }
  return data.cards;
})();
const NOW = 1_800_000_000_000;

/** The Break after `after`, its end `endInMs` from NOW. */
const inBreak = (after: number, endInMs = 140_000, patch: Partial<PublicState> = {}): PublicState => ({
  ...emptyPublicState('26'),
  gameId: 'g',
  scene: 'interval',
  link: { online: true, sinceMs: 0 },
  rounds: [{ number: after, kind: 'normal', startedAtMs: 0, lineConfirmed: true, ended: true, landings: [] }],
  interval: { nextRound: after + 1, sinceMs: NOW - 40_000, guideEndMs: NOW + endInMs },
  ...patch,
});

test('only in a Break: every other scene keeps the home (Historial | Cartrons)', () => {
  for (const scene of ['before', 'roundStart', 'play', 'check', 'celebration', 'after'] as const) {
    assert.equal(breakPage({ ...inBreak(3), scene }, PLAN, CATALOG, CARDS, PRICES), null, scene);
  }
  assert.equal(breakPage(null, PLAN, CATALOG, CARDS, PRICES), null);
  assert.notEqual(breakPage(inBreak(3), PLAN, CATALOG, CARDS, PRICES), null);
});

test('the coming round by name, and its end: the Break’s guide end, which the presenters move', () => {
  const page = breakPage(inBreak(3), PLAN, CATALOG, CARDS, PRICES);
  assert.deepEqual(page?.round, { number: 4, kind: 'normal', name: 'Quina 4' });
  assert.equal(page?.intro, false, 'a Break: «Descans»');
  assert.equal(page?.endAtMs, NOW + 140_000);
  const moved = breakPage(inBreak(3, 9 * 60_000), PLAN, CATALOG, CARDS, PRICES);
  assert.equal(moved?.endAtMs, NOW + 9 * 60_000, 'a new end from the console reaches the page');
  assert.deepEqual(breakPage(inBreak(4), PLAN, CATALOG, CARDS, PRICES)?.round, { number: 5, kind: 'desgraciat', name: 'Quina del Desgraciat' });
  assert.deepEqual(breakPage(inBreak(6), PLAN, CATALOG, CARDS, PRICES)?.round.name, 'Quina Especial');
});

test('the scene before its Break data: the round after the one just played, no end yet (no ring, no time)', () => {
  const page = breakPage(inBreak(3, 0, { interval: null }), PLAN, CATALOG, CARDS, PRICES);
  assert.deepEqual(page?.round, { number: 4, kind: 'normal', name: 'Quina 4' });
  assert.equal(page?.endAtMs, null);
  assert.equal(page?.sinceMs, null);
});

test('the ring’s arc empties from the Break’s start to its end, as the projector’s and the console’s', () => {
  const page = breakPage(inBreak(3, 140_000), PLAN, CATALOG, CARDS, PRICES);
  assert.equal(page?.sinceMs, NOW - 40_000, 'the public interval’s start');
  assert.equal(breakRingLeft(NOW - 40_000, NOW + 140_000, NOW), 0.778, '140 of 180 s still to go');
  assert.equal(breakRingLeft(NOW - 40_000, NOW + 140_000, NOW - 40_000), 1, 'full as it starts');
  assert.equal(breakRingLeft(NOW - 40_000, NOW + 140_000, NOW + 200_000), 0, 'empty once over');
  assert.equal(breakRingLeft(NOW, NOW, NOW), 0, 'a Break with no length');
  // The presenters move the end later: the arc refills to the share now left of the longer Break.
  assert.equal(breakRingLeft(NOW - 40_000, NOW + 320_000, NOW), 0.889);
  // An older cloud or engine sends no start: a full ring, no arc to empty.
  const { sinceMs: _, ...older } = inBreak(3).interval ?? { nextRound: 4, guideEndMs: NOW };
  assert.equal(breakPage(inBreak(3, 140_000, { interval: older }), PLAN, CATALOG, CARDS, PRICES)?.sinceMs, null);
  assert.equal(breakRingLeft(null, NOW + 140_000, NOW), null);
});

test('the card and its price on comandes, as the projector’s Break: the coming round’s type, its name and colour from card-types.json', () => {
  // Rounds 4, 6 and 8 are the normal ones left in the sample plan (5 is the Desgraciat, 7 the Especial).
  const normal = breakPage(inBreak(3), PLAN, CATALOG, CARDS, PRICES)?.price;
  assert.deepEqual(normal, { type: 'normal', name: 'Cartró normal', color: '#cfe8ff', star: false, amount: '7,50 €' });
  const especial = breakPage(inBreak(4), PLAN, CATALOG, CARDS, PRICES)?.price;
  assert.deepEqual(especial, { type: 'especial', name: 'Cartró especial', color: '#ffd9e8', star: true, amount: '5 €' });
  // card-types.json's own price (2,50 € a regular round here) never shows: no comandes price, no price.
  assert.equal(breakPrice(PLAN, 4, TYPES ?? [], null), null, 'comandes not read (no cloud: a relay, a demo)');
  assert.equal(breakPrice(PLAN, 4, TYPES ?? [], { linked: false }), null, 'the Game not linked to comandes');
  assert.equal(breakPrice(PLAN, 4, TYPES ?? [], { linked: true, prices: { normal: null, especial: 500 } }), null, 'off sale on comandes');
  assert.equal(breakPrice(null, 4, TYPES ?? [], PRICES), null, 'no plan: no price');
  assert.equal(breakPrice(PLAN, 99, TYPES ?? [], PRICES), null, 'no such round');
  // Without card-types.json the card is still named, in the neutral colour, at comandes's price.
  assert.equal(breakPrice(PLAN, 4, [], PRICES)?.amount, '7,50 €');
});

test('which of the phone’s cards play the coming round, in the phone’s order', () => {
  const ids = (cards: readonly { id: number }[] | undefined) => cards?.map((c) => c.id);
  const normal = breakPage(inBreak(3), PLAN, CATALOG, CARDS, PRICES);
  assert.deepEqual([ids(normal?.playing), ids(normal?.resting)], [[123, 57], [412]]);
  const desgraciat = breakPage(inBreak(4), PLAN, CATALOG, CARDS, PRICES);
  assert.deepEqual([ids(desgraciat?.playing), ids(desgraciat?.resting)], [[412], [123, 57]], 'the especial card’s side 1');
  const especial = breakPage(inBreak(6), PLAN, CATALOG, CARDS, PRICES);
  assert.deepEqual([ids(especial?.playing), ids(especial?.resting)], [[412], [123, 57]], 'the especial card’s side 2');
  const none = breakPage(inBreak(3), PLAN, CATALOG, [], PRICES);
  assert.deepEqual([none?.playing, none?.resting], [[], []], 'no cards: the empty state');
});

test('the ring: whole minutes rounded up, the last one 1, then «Ara» (as the projector and the console)', () => {
  assert.equal(breakMinutesLeft(NOW + 140_000, NOW), 3);
  assert.equal(breakMinutesLeft(NOW + 120_000, NOW), 2);
  assert.equal(breakMinutesLeft(NOW + 1_000, NOW), 1, 'never «<1»');
  assert.equal(breakMinutesLeft(NOW, NOW), null, '«Ara»');
  assert.equal(breakMinutesLeft(NOW - 30_000, NOW), null, 'overdue: rounds start by hand');
  assert.equal(S.breakRingLabel(1), 'Queden 1 minut de descans');
  assert.equal(S.breakRingLabel(3), 'Queden 3 minuts de descans');
});

test('the folded cards say how many play', () => {
  assert.equal(S.breakCardsCount(0, 2), 'No en juga cap');
  assert.equal(S.breakCardsCount(1, 3), 'Juga 1 de 3');
  assert.equal(S.breakCardsCount(2, 3), 'Juguen 2 de 3');
});

test('nothing about prizes on the page (the user: "dont show that the prizes are hidden")', () => {
  const page = breakPage(inBreak(3), PLAN, CATALOG, CARDS, PRICES);
  const words = JSON.stringify(page);
  for (const word of ['Premi', 'premi', 'revelen', 'sorpresa']) assert.ok(!words.includes(word), word);
});

/** A round's Intro (the presenters present it), before its Shuffle. */
const inIntro = (round: number, patch: Partial<PublicState> = {}): PublicState => ({
  ...emptyPublicState('26'),
  gameId: 'g',
  scene: 'roundStart',
  link: { online: true, sinceMs: 0 },
  rounds: round > 1 ? [{ number: round - 1, kind: 'normal', startedAtMs: 0, lineConfirmed: true, ended: true, landings: [] }] : [],
  intro: { round, kind: 'normal', cardType: 'normal', side: 1 },
  ...patch,
});

test("a round's Intro shows no prizes: the first keeps the welcome, every later one the Break page (the user, 4 Dec)", () => {
  assert.equal(introLook(inIntro(1), PLAN), 'welcome');
  assert.equal(breakPage(inIntro(1), PLAN, CATALOG, CARDS, PRICES), null, 'the first round: the home, as at the doors');
  assert.equal(introLook(inIntro(4), PLAN), 'break');
  const page = breakPage(inIntro(4), PLAN, CATALOG, CARDS, PRICES);
  assert.deepEqual(page?.round, { number: 4, kind: 'normal', name: 'Quina 4' });
  assert.equal(page?.intro, true, 'an Intro, not a Break: titled with the round, not «Descans»');
  const desgraciat = breakPage({ ...inIntro(5), intro: { round: 5, kind: 'desgraciat', cardType: 'normal', side: 1 } }, PLAN, CATALOG, CARDS, PRICES);
  assert.deepEqual(desgraciat?.round, { number: 5, kind: 'desgraciat', name: 'Quina del Desgraciat' });
  assert.equal(desgraciat?.intro, true);
  assert.equal(page?.endAtMs, null, 'no countdown: the Break is over');
  assert.deepEqual(page?.playing.map((c) => c.id), [123, 57]);
  assert.deepEqual(page?.resting.map((c) => c.id), [412]);
});

test('once the Shuffle runs, and outside an Intro, there is no intro look', () => {
  const shuffle = { round: 4, startAtMs: NOW, endAtMs: NOW + 9000 };
  assert.equal(introLook(inIntro(4, { shuffle }), PLAN), null);
  assert.equal(breakPage(inIntro(4, { shuffle }), PLAN, CATALOG, CARDS, PRICES), null);
  assert.equal(introLook(inIntro(4, { intro: null }), PLAN), null);
  assert.equal(introLook(inBreak(3), PLAN), null);
  assert.equal(introLook(null, PLAN), null);
});

test('«Gireu el cartró!» in the Break before the round on the other side and in its Intro; not on a phone with only special cards', () => {
  const catalog = { ...CATALOG, cardTypes: TYPES.map((t) => ({ ...t, sides: t.sides.map((s) => ({ ...s, heading: `QUINES ${s.checkLabel.replace('Normal ', '')}` })) })) };
  const turn = (state: PublicState, cards = CARDS) => breakPage(state, PLAN, catalog, cards, PRICES)?.turn?.to ?? null;
  // The sample plan's Quina 6 is its 8th round.
  assert.equal(turn(inBreak(7)), 'Quines 6–10');
  assert.equal(turn(inIntro(8, { intro: { round: 8, kind: 'normal', cardType: 'normal', side: 2 } })), 'Quines 6–10');
  assert.equal(turn(inBreak(3)), null);
  assert.equal(turn(inIntro(4)), null);
  assert.equal(turn(inBreak(7), []), 'Quines 6–10', 'no cards on the phone: the paper ones still turn');
  assert.equal(turn(inBreak(7), CARDS.filter((c) => c.id === 412)), null, 'only special cards');
});
