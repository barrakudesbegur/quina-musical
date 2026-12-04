// The card sale windows (D403) through the whole 2026 night (D192): every round's Intro, Shuffle, play, Check, Bingo,
// Celebration and Break, the Descans, the end; plus an undo (Enrere at an Intro), a Check after the Bingo, a manual resume,
// the boot's Queue, and a type with no price.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { replayJournal, type CardTypePrice, type GameRecord } from '@quina/protocol';
import { fixedLabel, regularQuinaFrom, saleMoment, saleWindows, type SaleWindow } from '../../src/ordering/sale-windows.ts';
import { SALE_REASONS } from '../../src/ordering/strings.ts';
import { JournalBuilder } from '../support/journal-builder.ts';
import { NIGHT_PLAN, nightJournal } from '../support/night-plan.ts';

/** card-types.json's 2026 prices (D69): 1.50 € a regular round still to play, 5 € the especial card. */
const PRICES: ReadonlyMap<string, CardTypePrice> = new Map([
  ['normal', { priceCents: 150, priceRule: 'perRegularRound' }],
  ['especial', { priceCents: 500, priceRule: 'fixed' }],
]);
const TYPES = ['normal', 'especial'] as const;

const { builder, at } = nightJournal();

function recordAt(name: string): GameRecord {
  const count = at.get(name);
  assert.ok(count !== undefined, `no checkpoint ${name}`);
  return replayJournal(builder.entries.slice(0, count), builder.gameId);
}

function windowsAt(record: GameRecord | null): Record<(typeof TYPES)[number], SaleWindow> {
  const { windows } = saleWindows({ plan: NIGHT_PLAN, record, cardTypes: TYPES, prices: PRICES });
  const [normal, especial] = windows;
  assert.ok(normal && especial);
  return { normal, especial };
}

const onSale = (cents: number, priceRound: number): Partial<SaleWindow> => ({ why: 'onSale', availability: { kind: 'available' }, priceCents: cents, priceRound });
const playing = (cents: number | null, priceRound: number | null): Partial<SaleWindow> => ({
  why: 'playing',
  // Off sale to the players' phones only: the staff sell it (D496).
  availability: { kind: 'unavailable', reason: SALE_REASONS.playing, audience: 'customers' },
  priceCents: cents,
  priceRound,
});
/** Its last round on: off sale to everyone, staff included (a card sold then plays nothing more). */
const lastPlaying: Partial<SaleWindow> = { why: 'playing', availability: { kind: 'unavailable', reason: SALE_REASONS.playing }, priceCents: null, priceRound: null };
const noneLeft: Partial<SaleWindow> = { why: 'noRoundsLeft', availability: { kind: 'unavailable', reason: SALE_REASONS.offSale }, priceCents: null, priceRound: null, priceLabel: null };

function expectWindows(name: string, expected: { normal: Partial<SaleWindow>; especial: Partial<SaleWindow> }): void {
  const got = windowsAt(recordAt(name));
  for (const type of TYPES) assert.partialDeepStrictEqual(got[type], expected[type], `${name}: ${type}`);
}

/** A normal card bought before round `round`: 1.50 € × the regular rounds from it on (D61). */
const normalBefore = (round: number) => 150 * NIGHT_PLAN.rounds.filter((r) => r.kind === 'normal' && r.number >= round).length;

describe('the sale windows through the 2026 night (D192, D403)', () => {
  it('before the night: both on sale, the normal card at Quina 1’s 15 €', () => {
    assert.deepEqual(saleMoment(null), { kind: 'between', comingRound: 1 });
    expectWindows('doors', { normal: onSale(1500, 1), especial: onSale(500, 1) });
    // No Game yet reads the same.
    assert.deepEqual(windowsAt(null).normal, windowsAt(recordAt('doors')).normal);
  });

  for (const n of [1, 2, 3, 4, 5, 7, 8, 9, 10]) {
    it(`round ${String(n)} (a regular Quina): normal cards are off sale from its Intro to its Bingo; the especial sells at 5 €`, () => {
      for (const moment of ['intro', 'shuffled', 'play', 'check'] as const) {
        expectWindows(`${moment} ${String(n)}`, { normal: playing(normalBefore(n + 1), n + 1), especial: onSale(500, n + 1) });
        assert.deepEqual(saleMoment(recordAt(`${moment} ${String(n)}`)), { kind: 'playing', round: n, roundKind: 'normal', cardType: 'normal' });
      }
      // Its Bingo ends it: the next round's price at once, through its Celebration and the Break.
      for (const moment of ['won', 'celebration', 'break'] as const) {
        expectWindows(`${moment} ${String(n)}`, { normal: onSale(normalBefore(n + 1), n + 1), especial: onSale(500, n + 1) });
      }
    });
  }

  it('Quina 5’s Break: the next is the Desgraciat, and a normal card already costs Quina 6’s 7.50 €', () => {
    expectWindows('break 5', { normal: onSale(750, 6), especial: onSale(500, 6) });
  });

  it('the Desgraciat (round 6): special cards off sale, normal cards at 7.50 € (D403); its last standing ends it', () => {
    for (const moment of ['intro', 'shuffled', 'play', 'check'] as const) {
      expectWindows(`${moment} 6`, { normal: onSale(750, 7), especial: playing(500, 7) });
      assert.deepEqual(saleMoment(recordAt(`${moment} 6`)), { kind: 'playing', round: 6, roundKind: 'desgraciat', cardType: 'especial' });
    }
    expectWindows('won 6', { normal: onSale(750, 7), especial: onSale(500, 7) });
    expectWindows('celebration 6', { normal: onSale(750, 7), especial: onSale(500, 7) });
  });

  it('the Descans (the Break after the Desgraciat, with its throw): both on sale', () => {
    expectWindows('break 6', { normal: onSale(750, 7), especial: onSale(500, 7) });
  });

  it('Quina 10 (round 11): normal cards off sale during it, and never again after it', () => {
    expectWindows('play 11', { normal: lastPlaying, especial: onSale(500, 12) });
    expectWindows('won 11', { normal: noneLeft, especial: onSale(500, 12) });
    expectWindows('break 11', { normal: noneLeft, especial: onSale(500, 12) });
  });

  it('the Especial (round 12): special cards stop once it starts; after it nothing sells', () => {
    for (const moment of ['intro', 'shuffled', 'play', 'check'] as const) {
      expectWindows(`${moment} 12`, { normal: noneLeft, especial: lastPlaying });
    }
    expectWindows('won 12', { normal: noneLeft, especial: noneLeft });
    expectWindows('celebration 12', { normal: noneLeft, especial: noneLeft });
  });

  it('after the night (the end screen): both off sale', () => {
    const over = { why: 'over', availability: { kind: 'unavailable', reason: SALE_REASONS.offSale }, priceCents: null, priceRound: null, priceLabel: null } as const;
    expectWindows('end', { normal: over, especial: over });
    assert.deepEqual(saleMoment(recordAt('end')), { kind: 'over' });
  });
});

describe('the price label (comandes ADR 0013): «Des de la Quina N», N the first regular Quina the price is for', () => {
  /** The normal card's price and label at a checkpoint. */
  const normalAt = (name: string) => {
    const { normal } = windowsAt(recordAt(name));
    return [normal.priceCents, normal.priceLabel];
  };

  it('before the night: Quina 1’s 15 €; after Quina 2 is won: Quina 3’s 12 €; during a Quina, the next one’s', () => {
    assert.deepEqual(normalAt('doors'), [1500, 'Des de la Quina 1']);
    assert.deepEqual(windowsAt(null).normal.priceLabel, 'Des de la Quina 1');
    assert.deepEqual(normalAt('won 2'), [1200, 'Des de la Quina 3']);
    assert.deepEqual(normalAt('break 2'), [1200, 'Des de la Quina 3']);
    // Off sale while Quina 3 plays, its price and label already Quina 4's (what it sells at once Quina 3 is won).
    assert.deepEqual(normalAt('play 3'), [1050, 'Des de la Quina 4']);
  });

  it('counts the regular Quines only: from Quina 5’s Break through the Desgraciat and the Descans it is Quina 6 (round 7)', () => {
    for (const name of ['break 5', 'intro 6', 'play 6', 'won 6', 'break 6']) assert.deepEqual(normalAt(name), [750, 'Des de la Quina 6'], name);
    assert.deepEqual(normalAt('break 7'), [600, 'Des de la Quina 7']);
    assert.deepEqual(normalAt('break 10'), [150, 'Des de la Quina 10']);
    assert.equal(regularQuinaFrom(NIGHT_PLAN, 7, 'normal'), 6);
    assert.equal(regularQuinaFrom(NIGHT_PLAN, 12, 'normal'), null);
  });

  it('none with no price: during Quina 10 and after it, and after the night', () => {
    for (const name of ['play 11', 'won 11', 'intro 12', 'end']) assert.deepEqual(normalAt(name), [null, null], name);
  });

  it('the especial card (D81): the rounds it still plays, by their screen names, at its fixed 5 €', () => {
    const especialAt = (name: string) => {
      const { especial } = windowsAt(recordAt(name));
      return [especial.priceCents, especial.priceLabel];
    };
    for (const name of ['doors', 'play 3', 'break 5']) assert.deepEqual(especialAt(name), [500, 'Desgraciat i Quina Especial'], name);
    assert.deepEqual(windowsAt(null).especial.priceLabel, 'Desgraciat i Quina Especial');
    // From the Desgraciat's Intro its price is for the round after it, which only the Especial plays.
    for (const name of ['intro 6', 'play 6', 'won 6', 'break 6', 'break 11']) assert.deepEqual(especialAt(name), [500, 'Només la Quina Especial'], name);
    // From the Especial's Intro: no price, so nothing is sent and comandes keeps «Només la Quina Especial».
    for (const name of ['play 12', 'won 12', 'end']) assert.deepEqual(especialAt(name), [null, null], name);
  });

  it('a fixed-price label names the rounds in the plan’s order, a regular one by its Quina number, and none past 40 characters', () => {
    assert.equal(fixedLabel(NIGHT_PLAN, 1, 'especial'), 'Desgraciat i Quina Especial');
    assert.equal(fixedLabel(NIGHT_PLAN, 7, 'especial'), 'Només la Quina Especial');
    assert.equal(fixedLabel(NIGHT_PLAN, 13, 'especial'), null);
    assert.equal(fixedLabel(NIGHT_PLAN, 11, 'normal'), 'Només la Quina 10');
    assert.equal(fixedLabel(NIGHT_PLAN, 9, 'normal'), 'Quina 8, Quina 9 i Quina 10');
    assert.equal(fixedLabel(NIGHT_PLAN, 1, 'normal'), null, 'ten Quines don’t fit');
    const desgraciatOnly = { rounds: [{ number: 1, kind: 'desgraciat', cardType: 'especial' }] } as unknown as typeof NIGHT_PLAN;
    assert.equal(fixedLabel(desgraciatOnly, 1, 'especial'), 'Només el Desgraciat');
  });

  it('a price by the regular rounds whatever the type: none without a regular round of it left, none without a price', () => {
    // A type with no price rule reads as per regular round (card-types.json's default).
    const prices = new Map<string, CardTypePrice>([['normal', { priceCents: 150 }], ['especial', { priceCents: 500 }]]);
    const [normal, especial] = saleWindows({ plan: NIGHT_PLAN, record: recordAt('break 5'), cardTypes: TYPES, prices }).windows;
    assert.equal(normal?.priceLabel, 'Des de la Quina 6');
    // The especial card plays no regular Quina (its price would be 5 € × 5): no Quina to say.
    assert.equal(especial?.priceLabel, null);
  });
});

describe('the boundary’s edges', () => {
  const plan = NIGHT_PLAN;

  it('an undo: Enrere at an Intro out of a Break goes back to the Break, and the type sells again', () => {
    const b = new JournalBuilder('g-undo').cards('1-399');
    b.startRound('normal', undefined, 'normal', 1).land(12);
    const win = b.claim(150, 'bingo');
    b.scene('check').decide(win, 'valid').scene('celebration').scene('interval');
    b.scene('roundStart', 2, 'normal', 'normal', 1);
    assert.equal(saleMoment(replayJournal(b.entries)).kind, 'playing');
    // The engine's backToBreak journals the Break again, with its own start (F56).
    b.scene('interval', 1, 'normal', 'normal', 1);
    const w = saleWindows({ plan, record: replayJournal(b.entries), cardTypes: TYPES, prices: PRICES }).windows[0];
    assert.deepEqual(w?.availability, { kind: 'available' });
    assert.equal(w?.priceCents, normalBefore(2));
  });

  it('an undone landing changes nothing: the round goes on', () => {
    const b = new JournalBuilder('g-back').startRound('normal', undefined, 'normal', 1).land(5).undo();
    assert.deepEqual(saleMoment(replayJournal(b.entries)), { kind: 'playing', round: 1, roundKind: 'normal', cardType: 'normal' });
  });

  it('a Line’s Celebration is still the round; a late Claim checked after the Bingo is not', () => {
    const b = new JournalBuilder('g-line').startRound('normal', undefined, 'normal', 1).land(6);
    const line = b.claim(33, 'line');
    b.scene('check').decide(line, 'valid').confirmLine().scene('celebration');
    assert.equal(saleMoment(replayJournal(b.entries)).kind, 'playing');
    b.scene('play').land(6);
    const bingo = b.claim(150, 'bingo');
    b.scene('check').decide(bingo, 'valid').scene('celebration');
    const late = b.claim(151, 'bingo');
    b.scene('check');
    assert.deepEqual(saleMoment(replayJournal(b.entries)), { kind: 'between', comingRound: 2 });
    b.decide(late, 'invalid').scene('celebration');
    assert.deepEqual(saleMoment(replayJournal(b.entries)), { kind: 'between', comingRound: 2 });
  });

  it('a manual resume (round.resumed, plan B) is the round in play', () => {
    const b = new JournalBuilder('g-resumed').cards('1-399');
    b.resume(8, 20, { side: 2 });
    assert.deepEqual(saleMoment(replayJournal(b.entries)), { kind: 'playing', round: 8, roundKind: 'normal', cardType: 'normal' });
    const [normal, especial] = saleWindows({ plan, record: replayJournal(b.entries), cardTypes: TYPES, prices: PRICES }).windows;
    assert.equal(normal?.why, 'playing');
    assert.equal(normal?.priceCents, normalBefore(9));
    assert.equal(especial?.why, 'onSale');
  });

  it('the boot’s Queue for round 1 (drawn at the doors, scene `before`) doesn’t start it', () => {
    const b = new JournalBuilder('g-boot').boot();
    assert.deepEqual(saleMoment(replayJournal(b.entries)), { kind: 'between', comingRound: 1 });
  });

  it('an `endGame` by mistake, then the round introduced again: on sale, then off sale again', () => {
    const b = new JournalBuilder('g-oops').startRound('normal', undefined, 'normal', 1).scene('after');
    assert.deepEqual(saleMoment(replayJournal(b.entries)), { kind: 'over' });
    b.scene('roundStart', 1, 'normal', 'normal', 1);
    assert.equal(saleMoment(replayJournal(b.entries)).kind, 'playing');
  });

  it('the round’s own card type counts, whatever its kind’s default (a normal round played with especial cards)', () => {
    const b = new JournalBuilder('g-odd').startRound('normal', undefined, 'especial', 1);
    const [normal, especial] = saleWindows({ plan, record: replayJournal(b.entries), cardTypes: TYPES, prices: PRICES }).windows;
    assert.equal(normal?.why, 'onSale');
    assert.equal(especial?.why, 'playing');
  });

  it('a type with no price in card-types.json: its availability still, with no price', () => {
    const [normal, especial] = saleWindows({ plan, record: null, cardTypes: TYPES, prices: new Map([['especial', { priceCents: null }]]) }).windows;
    assert.deepEqual(normal, { cardType: 'normal', why: 'onSale', availability: { kind: 'available' }, priceRound: 1, priceCents: null, priceLabel: null });
    assert.equal(especial?.priceCents, null);
  });

  it('a type no round plays is off sale', () => {
    const [plata] = saleWindows({ plan, record: null, cardTypes: ['plata'], prices: PRICES }).windows;
    assert.equal(plata?.why, 'noRoundsLeft');
  });
});

describe('every phase of the 2026 plan (D403, D496, D81): what each card entry says to comandes', () => {
  it('NIGHT_PLAN is data/editions/2026.plan.json’s rounds', () => {
    const real = JSON.parse(readFileSync(new URL('../../../../data/editions/2026.plan.json', import.meta.url), 'utf8')) as { rounds: { number: number; kind: string; cardType: string; side: number }[] };
    const shape = (rounds: readonly { number: number; kind: string; cardType?: string; side?: number }[]) => rounds.map((r) => [r.number, r.kind, r.cardType, r.side]);
    assert.deepEqual(shape(NIGHT_PLAN.rounds), shape(real.rounds));
  });

  /** A window in short: «on» or the reason with whom it's off sale to (`players`, `everyone`), the price, the label. */
  const short = (w: SaleWindow): string =>
    [w.availability.kind === 'available' ? 'on' : `${w.availability.reason} (${w.availability.audience === 'customers' ? 'players' : 'everyone'})`, w.priceCents ?? '-', w.priceLabel ?? '-'].join(' · ');
  const N = (cents: number, quina: number) => `on · ${String(cents)} · Des de la Quina ${String(quina)}`;
  const NPlaying = (cents: number, quina: number) => `Durant la quina (players) · ${String(cents)} · Des de la Quina ${String(quina)}`;
  const BOTH = 'on · 500 · Desgraciat i Quina Especial';
  const ONLY = 'on · 500 · Només la Quina Especial';
  const GONE = 'Ja no es ven (everyone) · - · -';
  // [checkpoint, normal, especial]; the Intro stands for the whole round until its win (the shuffle, play and Checks read the same, above).
  const TABLE: [string, string, string][] = [
    ['doors', N(1500, 1), BOTH],
    ...[1, 2, 3, 4, 5].flatMap((n): [string, string, string][] => [
      [`intro ${String(n)}`, NPlaying(1500 - 150 * n, n + 1), BOTH],
      [`won ${String(n)}`, N(1500 - 150 * n, n + 1), BOTH],
      [`break ${String(n)}`, N(1500 - 150 * n, n + 1), BOTH],
    ]),
    ['intro 6', N(750, 6), 'Durant la quina (players) · 500 · Només la Quina Especial'],
    ['play 6', N(750, 6), 'Durant la quina (players) · 500 · Només la Quina Especial'],
    ['won 6', N(750, 6), ONLY],
    ['break 6', N(750, 6), ONLY],
    ...[7, 8, 9, 10].flatMap((n): [string, string, string][] => [
      [`intro ${String(n)}`, NPlaying(1500 - 150 * n + 150, n), ONLY],
      [`won ${String(n)}`, N(1500 - 150 * n + 150, n), ONLY],
      [`break ${String(n)}`, N(1500 - 150 * n + 150, n), ONLY],
    ]),
    // Quina 10, the last regular round: off sale to everyone while it's on (a card sold then plays nothing more), its
    // price and label not sent (comandes keeps 1,50 € «Des de la Quina 10»); then «Ja no es ven».
    ['intro 11', 'Durant la quina (everyone) · - · -', ONLY],
    ['won 11', GONE, ONLY],
    ['break 11', GONE, ONLY],
    // The Quina Especial: the same for the special card (comandes keeps 5 € «Només la Quina Especial» while it's on).
    ['intro 12', GONE, 'Durant la quina (everyone) · - · -'],
    ['play 12', GONE, 'Durant la quina (everyone) · - · -'],
    ['won 12', GONE, GONE],
    ['end', GONE, GONE],
  ];

  for (const [name, normal, especial] of TABLE) {
    it(name, () => {
      const got = windowsAt(recordAt(name));
      assert.equal(short(got.normal), normal, `${name}: normal`);
      assert.equal(short(got.especial), especial, `${name}: especial`);
    });
  }
});
