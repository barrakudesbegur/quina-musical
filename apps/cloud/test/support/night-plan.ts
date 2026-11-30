// The 2026 night's rounds (D192, D193, D226), as data/editions/2026.plan.json has them, without its prizes: Quines 1–5 on
// the normal card's side 1, the Desgraciat on the especial card's side 1, the Descans (its throw after round 6), Quines
// 6–10 on the normal card's side 2, and the Especial on the especial card's side 2. For the ordering tests (the card sale
// windows, D403), in Node and in workerd.
import type { GamePlan, RoundKind, RoundPlan } from '@quina/protocol';
import type { Menu, MenuEntry, PublicEvent } from '../../../../packages/comandes/index.ts';
import type { OrderingLink } from '../../src/ordering/link.ts';
import { JournalBuilder } from './journal-builder.ts';

/** comandes ids for the tests, in its format (a prefix and a ULID in lowercase Crockford base32). */
export const IDS = Object.freeze({
  assaig: 'evt_01kd8assag0000000000000000',
  quina: 'evt_01kd8qn2026000000000000000',
  normal: 'ent_01kd8n0rma1000000000000000',
  especial: 'ent_01kd8espec1a10000000000000',
  otherNormal: 'ent_01kd8n0rma2000000000000000',
  normalVariant: 'var_01kd8vn0rma000000000000000',
  especialVariant: 'var_01kd8vespec000000000000000',
  clientKey: 'cpk_qnacnt000000000000000000000000tt',
});

/** A Game's comandes link (D404) as Admin saves it: the rehearsal's «Assaig» event, its two card entries. */
export const ORDERING_LINK: OrderingLink = {
  enabled: true,
  apiBase: 'https://comandes-staging.barrakudesbegur.org/v1',
  clientKey: IDS.clientKey,
  eventId: IDS.assaig,
  cardEntries: { normal: IDS.normal, especial: IDS.especial },
};

/** A card entry on comandes's menu (MenuEntry), with its one variant. */
const cardEntry = (id: string, name: string, variantId: string, priceCents: number, sortOrder: number): MenuEntry => ({
  id,
  productId: `prd_${id.slice('ent_'.length)}`,
  categoryId: 'cat_01kd8cartr0n50000000000000',
  stationId: 'sta_01kd8barra00000000000000000',
  name,
  alcohol: false,
  vatRate: 0,
  allowNotes: false,
  customerVisible: true,
  sortOrder,
  availability: { kind: 'available' },
  variants: [{ id: variantId, name, priceCents }],
  optionGroups: [],
  combinations: [],
  updatedAt: '2026-12-22T19:00:00.000Z',
});

/** The event's menu as comandes's `GET /events/{eventId}/menu` answers it (Menu): the cloud reads each card entry's one variant. */
export const MENU: Menu = {
  categories: [{ id: 'cat_01kd8cartr0n50000000000000', name: 'Cartrons', sortOrder: 1 }],
  entries: [
    cardEntry(IDS.normal, 'Cartró normal', IDS.normalVariant, 1500, 1),
    cardEntry(IDS.otherNormal, 'Cartró normal (2)', IDS.normalVariant, 1500, 2),
    cardEntry(IDS.especial, 'Cartró especial', IDS.especialVariant, 500, 3),
  ],
};

/** The «Assaig» event as comandes's `GET /events/{eventId}` answers it (PublicEvent): Admin shows its name. */
export const ASSAIG_EVENT: PublicEvent = {
  id: IDS.assaig,
  slug: 'assaig',
  name: 'Assaig',
  status: 'open',
  timeZone: 'Europe/Madrid',
  currency: 'eur',
  defaultVatRate: 10,
  customerOrdering: { paused: false },
  unpaidOrderLimits: { maxOpenOrders: 2, maxTotalCents: 3000 },
  notices: { ageRestriction: 'Només per a majors de 18 anys', noWithdrawal: 'No hi ha dret de desistiment', notAnInvoice: 'Això no és una factura' },
};

const round = (number: number, kind: RoundKind, cardType: string, side: number): RoundPlan => ({ number, kind, cardType, side, line: [], bingo: [] });

export const NIGHT_PLAN: GamePlan = {
  v: 3,
  edition: '26',
  title: 'Quina Quina 3',
  prizeReveal: 'perRound',
  rounds: [
    ...[1, 2, 3, 4, 5].map((n) => round(n, 'normal', 'normal', 1)),
    round(6, 'desgraciat', 'especial', 1),
    ...[7, 8, 9, 10, 11].map((n) => round(n, 'normal', 'normal', 2)),
    round(12, 'special', 'especial', 2),
  ],
  sponsors: [],
  schedule: { startAtMs: null, roundMinutes: 25, intervalMinutes: 3, throws: [{ afterRound: 6, minutes: 10 }] },
  cheatSheet: { claimRules: [], specialRoundRules: [] },
};

/** Where a moment of the night is in its journal: the number of entries up to it. */
export type Checkpoints = Map<string, number>;

/**
 * The whole night as the engine journals it, with a checkpoint after each moment the tests look at: `doors`; for each
 * round N, `intro N`, `shuffled N` (its Shuffle, still in its intro scene), `play N`, `check N` (a Claim being checked),
 * `won N` (its Bingo or last standing confirmed, still in the Check), `celebration N`, and `break N` (the Break after it,
 * the Descans after round 6); then `end` (the end screen).
 */
export function nightJournal(gameId = 'g-night'): { builder: JournalBuilder; at: Checkpoints } {
  const b = new JournalBuilder(gameId);
  const at: Checkpoints = new Map();
  const mark = (name: string) => at.set(name, b.entries.length);
  b.cards('1-399, 1001-1300').settings();
  mark('doors');
  for (const r of NIGHT_PLAN.rounds) {
    const n = r.number;
    b.scene('roundStart', n, r.kind, r.cardType, r.side);
    mark(`intro ${String(n)}`);
    b.startRound(r.kind, undefined, r.cardType, r.side);
    at.set(`shuffled ${String(n)}`, b.entries.length - 1);
    mark(`play ${String(n)}`);
    b.land(8);
    const wrong = b.claim(7, r.kind === 'desgraciat' ? 'standing' : 'bingo');
    b.scene('check');
    mark(`check ${String(n)}`);
    b.decide(wrong, 'invalid').scene('play').land(4);
    const win = b.claim(150, r.kind === 'desgraciat' ? 'standing' : 'bingo');
    b.scene('check').decide(win, 'valid');
    mark(`won ${String(n)}`);
    b.scene('celebration');
    mark(`celebration ${String(n)}`);
    if (n === NIGHT_PLAN.rounds.length) break;
    b.scene('interval');
    mark(`break ${String(n)}`);
  }
  b.scene('after');
  mark('end');
  return { builder: b, at };
}
