// A sample Game plan for demos and tests, shaped like a real night's (docs/event.md "Prizes and sponsors"). The
// prizes are generic and the sponsors placeholders: the real ones come from the organizers' sheet through Admin's
// JSON import, and never live in this public repo.
// - Each Quina wins a hamper of 6–8 prizes: one headline prize (a ham or an appliance; the Quina Especial's is a TV,
//   and the last Quina has two), 4–6 sponsors' vouchers or products, and the club's «Lot de Nadal»: the small things
//   it buys are one prize, as in the real plan (the user, 5 Dec 2026: "our prizes should be in 1 item when they are
//   small things (medium/big get separated)").
// - Each Line wins the club's «Ampolla de vi, fuet i neules» (one prize) and a small sponsor's prize.
// - Round 5 is the Quina del Desgraciat (one hamper, the last card standing's, and no Line); round 7 the Quina
//   Especial.
// - The sides (D193, as Admin's defaults): the first five normal rounds (Quines 1–5: plan rounds 1–4 and 6) play the
//   normal card's side 1, Quina 6 (plan round 8) its side 2; the especial card's side 1 the Desgraciat, its side 2
//   the Especial (D226).
import { defaultCardType, type RoundKind } from '@quina/protocol';
import type { GamePlan, Prize, Sponsor } from '../plan.ts';
import { isNightMoment, nightPlan } from './night.ts';

/** The rounds that aren't normal, by number. */
const KINDS: Readonly<Record<number, RoundKind>> = { 5: 'desgraciat', 7: 'special' };

/** Placeholder sponsors: the first two and Barrakudes give the headline prizes, [Patrocinador 3]–[Patrocinador 15] the
 * hampers' vouchers and products, three generic ones the Lines' small prizes, and [Patrocinador 16] money only. */
const SPONSORS: Sponsor[] = [
  { id: 'patrocinador-1', name: '[Patrocinador 1]', logo: null },
  { id: 'patrocinador-2', name: '[Patrocinador 2]', logo: null },
  { id: 'barrakudes', name: 'Barrakudes', logo: null },
  ...Array.from({ length: 13 }, (_, k) => ({ id: `patrocinador-${k + 3}`, name: `[Patrocinador ${k + 3}]`, logo: null })),
  { id: 'forn-del-poble', name: 'Forn del poble', logo: null },
  { id: 'botiga-esports', name: "Botiga d'esports", logo: null },
  { id: 'restaurant-port', name: 'Restaurant del port', logo: null },
  // A money donor: no prize names it, yet the presenters thank it too.
  { id: 'patrocinador-16', name: '[Patrocinador 16]', logo: null },
];

const item = (title: string, sponsorId: string | null = null, detail: string | null = null, headline = false): Prize => ({ title, detail, sponsorId, image: null, headline });

/** What the vouchers and products sponsors give look like: a title and, sometimes, a detail. */
const GIFTS: readonly (readonly [string, string | null])[] = [
  ['Val de 20 €', null],
  ['Pizza i refresc', null],
  ['Sopar per a dos', 'Menú de migdia o de vespre'],
  ['Gorra', null],
  ['Lot de productes', null],
  ['Joc de taula', null],
  ['Pilota de bàsquet', null],
  ['Dues entrades al spa', null],
  ['Tallat de cabell', null],
  ['Val de 30 €', null],
  ['Esmorzar per a dos', null],
  ['Jersei', null],
  ['Gots i gerra de ceràmica', null],
  ['Bossa de roba', null],
  ['Un mes de pàdel', null],
  ['Sabatilles', null],
  ['Val de 50 €', null],
  ['Trencaclosques', null],
  ['Colònia', null],
];

/** The sponsors who give vouchers and products, in turn across the night. */
const GIVERS = SPONSORS.slice(3, 16).map((s) => s.id);

/** `count` sponsors' gifts, starting at `from` in the turn: no two the same within a bundle. */
const gifts = (count: number, from: number): Prize[] =>
  Array.from({ length: count }, (_, k) => {
    const [title, detail] = GIFTS[(from + k) % GIFTS.length];
    return item(title, GIVERS[(from + k) % GIVERS.length], detail);
  });

/** What the club buys for every hamper, as one prize (the real plan's): the small things and its own T-shirt. */
const LOT_DE_NADAL = (): Prize => item('Lot de Nadal', null, 'Torrons · Neules · Cava · Xocolata · Fuet · Samarreta de Barrakudes');

/** Each Quina's headline prizes, by round number. */
const HEADLINES: Readonly<Record<number, Prize[]>> = {
  1: [item('Pernil', 'patrocinador-1', null, true)],
  2: [item('Cafetera', 'patrocinador-2', null, true)],
  3: [item('Pernil', 'patrocinador-1', null, true)],
  4: [item("Fregidora d'aire", 'patrocinador-2', null, true)],
  5: [item('Pernil', 'patrocinador-2', null, true)],
  6: [item('Auriculars sense fil', 'patrocinador-1', null, true)],
  7: [item('Televisor', 'patrocinador-2', '50 polzades', true)],
  8: [item('Pernil', 'barrakudes', null, true), item('Planxa de cuina', 'patrocinador-2', null, true)],
};

/** How many sponsors' gifts each hamper holds (4–6), by round number. */
const GIFT_COUNTS: Readonly<Record<number, number>> = { 1: 5, 2: 6, 3: 4, 4: 5, 5: 6, 6: 4, 7: 6, 8: 4 };

/** A Line's prizes: the club's small things as one prize, and a different small sponsor's prize. */
const LINE_GIFTS: readonly (readonly [string, string])[] = [
  ['Pa de pessic', 'forn-del-poble'],
  ['Val de 10 €', 'botiga-esports'],
  ['Coca de vidre', 'forn-del-poble'],
  ['Tassa', 'restaurant-port'],
];
const line = (i: number): Prize[] => [item('Ampolla de vi, fuet i neules'), item(...LINE_GIFTS[i % LINE_GIFTS.length])];

/** Where each round's gifts start in the turn, so every sponsor and gift comes up across the night. */
const giftsFrom = (number: number): number => Array.from({ length: number - 1 }, (_, k) => GIFT_COUNTS[k + 1]).reduce((a, b) => a + b, 0);

export const SAMPLE_PLAN: GamePlan = {
  v: 3,
  edition: '26',
  // As the real 2026 plan (data/editions/2026.plan.json); «Quina Quina 3» beside «Quina 3» read as the name plus the round.
  title: 'Quina Quina! 3',
  prizeReveal: 'perRound',
  sponsors: SPONSORS,
  rounds: Array.from({ length: 8 }, (_, i) => {
    const number = i + 1;
    const kind = KINDS[number] ?? 'normal';
    const hamper = [...HEADLINES[number], ...gifts(GIFT_COUNTS[number], giftsFrom(number)), LOT_DE_NADAL()];
    // The Desgraciat round has no Line: its one bundle (`bingo`) is the last card standing's prize.
    // Its Quina number: the normal rounds count on their own (the specials have none).
    const quina = Array.from({ length: number }, (_, j) => KINDS[j + 1] ?? 'normal').filter((k) => k === 'normal').length;
    const side = kind === 'special' || (kind === 'normal' && quina > 5) ? 2 : 1;
    return { number, kind, cardType: defaultCardType(kind), side, line: kind === 'desgraciat' ? [] : line(i), bingo: hamper };
  }),
  schedule: { startAtMs: null, roundMinutes: 25, intervalMinutes: 3 },
  cheatSheet: {
    claimRules: [
      'Guanya el primer que canta. Si dos canten amb la mateixa cançó, es reparteixen el premi.',
      'Si algú canta tard i ningú més ha cantat, guanya igualment.',
      "Un premi que ningú canta es perd.",
    ],
    specialRoundRules: ['Només compten els cartrons especials.'],
  },
};

const LOADED_AT_MS = Date.now();
/** `?demo=beforeStart`'s planned start: 25 minutes after the page loaded, on the minute (fixed for the page's life). */
const BEFORE_START_AT_MS = (Math.floor(LOADED_AT_MS / 60_000) + 25) * 60_000;

/** The plan a demo page uses (`?demo=<name>`): the sample plan, with a start time for `beforeStart`; the «Horari» tab's
 *  demos have 27 December's 12 rounds (fixtures/night.ts). */
export function demoPlan(name: string | null): GamePlan {
  if (name === 'hoursMoves') return nightPlan('hoursLate', LOADED_AT_MS, SAMPLE_PLAN);
  if (isNightMoment(name)) return nightPlan(name, LOADED_AT_MS, SAMPLE_PLAN);
  return name === 'beforeStart' ? { ...SAMPLE_PLAN, schedule: { ...SAMPLE_PLAN.schedule, startAtMs: BEFORE_START_AT_MS } } : SAMPLE_PLAN;
}
