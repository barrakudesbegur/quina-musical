// The Game plan now lives in @quina/protocol (protocol/plan.ts). This file re-exports it so the screens
// keep one import path, and adds the screens' own small helpers: round names and prize bundles.
import {
  headlinePrizes,
  roundCardType,
  roundPlan,
  roundSide,
  type CommandFields,
  type GamePlan,
  type Prize,
  type PrizeBundle,
  type RoundKind,
  type RoundPlan,
  type SchedulePlan,
  type Sponsor,
  type WinKind,
} from '@quina/protocol';
import { editionThanks } from './edition-thanks.ts';
import { CA } from './i18n/ca.ts';

export { PLAN_VERSION, PRIZE_REVEALS, checkGamePlan, plannedEndMs, headlinePrizes, publicPlan, revealedRounds, sponsorOf, roundPlan, roundCardType, roundSide, sideWarnings } from '@quina/protocol';
export type {
  GamePlan,
  Sponsor,
  Prize,
  PrizeBundle,
  PrizeReveal,
  PrizesRevealed,
  RoundPlan,
  SchedulePlan,
  CheatSheet,
  PlanCheck,
  PublicPlan,
  PublicRoundPlan,
  SideWarning,
} from '@quina/protocol';

/**
 * How long the break after round `afterRound` lasts, in minutes: a planned Throw's minutes when there is one after it
 * (the whole break, the throw inside it, in place of the Interval), else the Interval.
 */
export function breakMinutes(schedule: Pick<SchedulePlan, 'intervalMinutes' | 'throws'>, afterRound: number): number {
  return schedule.throws?.find((t) => t.afterRound === afterRound)?.minutes ?? schedule.intervalMinutes;
}

/**
 * A normal round's Quina number, as the screens name it ("Quina N"): its place among the plan's normal rounds. The
 * special rounds have no number ("Quina Especial", "Quina del Desgraciat"), so they don't count, wherever they sit in
 * the plan (screens.md; the card's printed mark reads "QUINES 1–5" / "QUINES 6–10", D171, D193). Null for a special
 * round.
 */
export function quinaNumber(round: Pick<RoundPlan, 'number' | 'kind'>, rounds: readonly Pick<RoundPlan, 'number' | 'kind'>[]): number | null {
  if (round.kind !== 'normal') return null;
  return 1 + rounds.filter((r) => r.kind === 'normal' && r.number < round.number).length;
}

/** A round as roundTitle names it: its number in the plan and its kind. */
type RoundRef = Pick<RoundPlan, 'number' | 'kind'>;
/** What roundTitle needs of a plan (whole or public). */
type RoundsOf = { readonly rounds: readonly RoundRef[] };

/**
 * A round's name on every screen (screens.md): "Quina N" for a normal round, N its Quina number (quinaNumber); the
 * special rounds have no number: "Quina Especial", "Quina del Desgraciat" (D251; roundShortTitle where space is short).
 * Without the plan, or with one that lacks the round (a screen before the plan loads, an old snapshot), a normal round
 * falls back to its number in the plan (`round.number`), which is only right until a special round has played.
 */
export function roundTitle(round: RoundRef, plan: RoundsOf | null): string {
  if (round.kind === 'special') return CA.specialRound;
  if (round.kind === 'desgraciat') return CA.desgraciatRound;
  return CA.round(quinaOf(round, plan));
}

/** roundTitle where space is short (D251): the Desgraciat round is "Desgraciat"; every other round keeps its name. */
export function roundShortTitle(round: RoundRef, plan: RoundsOf | null): string {
  return round.kind === 'desgraciat' ? CA.desgraciatShort : roundTitle(round, plan);
}

/**
 * A round's name in Premis's round pager and the phone's header: the special rounds by their kind alone, «Desgraciat»
 * and «Especial», so every round's name there is about as long as «Quina 4» (the user, 5 Dec 2026: "for desgraciat
 * and especial, they can skip the word quina, so their lables stay similar length as the other roudns"; and of the
 * header's «QUINA DEL DESGRACIAT»: "there we can use the short name"). The pager's RoundMark still marks the kind, and
 * screen readers hear roundTitle in both.
 */
export function roundPagerTitle(round: RoundRef, plan: RoundsOf | null): string {
  if (round.kind === 'special') return CA.specialShort;
  if (round.kind === 'desgraciat') return CA.desgraciatShort;
  return roundTitle(round, plan);
}

/** A round a screen knows by its number only, with its kind from the plan (`known` when the plan lacks it: a normal
 * round unless said). */
export function roundAt(plan: RoundsOf | null, number: number, known: RoundKind = 'normal'): RoundRef {
  return { number, kind: plan?.rounds.find((r) => r.number === number)?.kind ?? known };
}

/** A normal round's Quina number, else its plan number when the plan lacks it (roundTitle). */
function quinaOf(round: RoundRef, plan: RoundsOf | null): number {
  return plan?.rounds.some((r) => r.number === round.number) ? (quinaNumber(round, plan.rounds) ?? round.number) : round.number;
}

/**
 * The `roundIntro` that introduces round `number` (the console's and Admin's): with its kind (the Desgraciat round's
 * too), printed card type and card side from the plan when the plan has that round (a plan from before card types per
 * round plays its kind's default; one from before sides, side 1). The engine keeps them for the round's `newRound`.
 */
export function roundIntroFields(plan: GamePlan | null, number: number): CommandFields['roundIntro'] {
  const planned = roundPlan(plan, number);
  if (!planned) return { number };
  return { number, kind: planned.kind, cardType: roundCardType(planned), side: roundSide(planned) };
}

/** A round's prize bundle for a win: the Line's, else the Quina's (the Desgraciat round's last card standing wins its
 * `bingo` bundle). */
export const prizeBundleOf = (round: Pick<RoundPlan, 'line' | 'bingo'>, kind: WinKind): PrizeBundle => (kind === 'line' ? round.line : round.bingo);

/** A bundle as screens show it: its headline prizes (first and bigger: headlinePrizes), then the others. */
export function splitBundle(bundle: readonly Prize[]): { headline: Prize[]; others: Prize[] } {
  const headline = headlinePrizes(bundle as PrizeBundle);
  return { headline, others: bundle.filter((p) => !headline.includes(p)) };
}

/** A bundle in a few words, for lists and diffs: its headline prizes' titles and how many others
 * ("Sopar per a dos · Pernil +3"). Null for an empty bundle. */
export function bundleSummary(bundle: readonly Prize[]): string | null {
  if (!bundle.length) return null;
  const { headline, others } = splitBundle(bundle);
  const titles = headline.map((p) => p.title || '…').join(' · ');
  return others.length ? `${titles} +${others.length}` : titles;
}

/** A stretch of a bundle's other prizes for a compact list: `plain` ones (no sponsor, no detail: a hamper's staples)
 * flow together on one wrapped line ("Xocolata · Torró · Neules…"); the others, which name a sponsor or a detail,
 * take a line each. */
export interface PrizeRun<T> {
  plain: boolean;
  items: T[];
}

/** A bundle's other prizes as runs (PrizeRun), in their order: consecutive plain prizes share a run, every other
 * prize is a run of its own. Nothing is dropped or reordered. */
export function prizeRuns<T extends { detail: string | null; sponsor: string | null }>(items: readonly T[]): PrizeRun<T>[] {
  const runs: PrizeRun<T>[] = [];
  for (const item of items) {
    const plain = !item.detail && !item.sponsor;
    const last = runs.at(-1);
    if (plain && last?.plain) last.items.push(item);
    else runs.push({ plain, items: [item] });
  }
  return runs;
}

/**
 * The sponsors who gave only money: in the plan but named by no prize of any round (D312: "the sponsors that just gave
 * money we spread them through the rounds"), in plan order.
 */
export function moneySponsors(plan: Pick<GamePlan, 'rounds' | 'sponsors'>): Sponsor[] {
  const named = new Set(plan.rounds.flatMap((r) => [...r.line, ...r.bingo].flatMap((p) => (p.sponsorId ? [p.sponsorId] : []))));
  return plan.sponsors.filter((s) => !named.has(s.id));
}

type SponsorPlan = Pick<GamePlan, 'rounds' | 'sponsors'> & Partial<Pick<GamePlan, 'edition'>>;

/**
 * The edition's agreed acknowledgements, when available. Otherwise the money-only sponsors spread evenly through the rounds in plan order (D317, the orchestrator's default): the
 * rounds in play order, each taking the next run of the list, the first rounds one more when they don't divide evenly.
 * Round number → its sponsors.
 */
export function moneySponsorsByRound(plan: SponsorPlan): Map<number, Sponsor[]> {
  const money = moneySponsors(plan);
  const rounds = [...plan.rounds].sort((a, b) => a.number - b.number);
  const out = new Map<number, Sponsor[]>(rounds.map((r) => [r.number, []]));
  if (!rounds.length) return out;
  const assignments = plan.edition && editionThanks[plan.edition];
  if (assignments) {
    // Honour each explicit thank-you once, then fill the least represented rounds.
    // Ignore stale references if an organizer removes a sponsor or assigns them a prize.
    const remaining = new Map(money.map((s) => [s.id, s]));
    for (const [number, group] of out) {
      for (const id of assignments[number] ?? []) {
        const sponsor = remaining.get(id);
        if (sponsor) group.push(sponsor);
        remaining.delete(id);
      }
    }
    if (remaining.size !== money.length) {
      const groups = [...out.values()];
      for (const sponsor of remaining.values()) {
        groups.reduce((a, b) => a.length <= b.length ? a : b).push(sponsor);
      }
      return out;
    }
  }
  let at = 0;
  rounds.forEach((r, i) => {
    const size = Math.ceil((money.length - at) / (rounds.length - i));
    out.set(r.number, money.slice(at, at + size));
    at += size;
  });
  return out;
}

/**
 * A round's sponsors, as the projector shows them at its intro and at its Quina's Celebration (the user, 18 Dec 2026:
 * "on the projector during the round intros we should show the sponsors of those rounds. and on quina we should show
 * all of the sponsors for that round"): everyone who gives one of its prizes, the Quina's givers first in bundle order
 * (the Desgraciat round's one bundle, its `bingo`), then the Line's not already named, then the money-only sponsors
 * spread to that round (D317, moneySponsorsByRound). Each once; a prize with no sponsor, or naming one the plan's list
 * lacks, adds none. None for a round the plan doesn't have, or without a plan.
 */
export function roundSponsors(plan: SponsorPlan | null, roundNumber: number): Sponsor[] {
  const round = plan?.rounds.find((r) => r.number === roundNumber);
  if (!plan || !round) return [];
  const byId = new Map(plan.sponsors.map((s) => [s.id, s]));
  const ids = new Set([...round.bingo, ...round.line].flatMap((p) => (p.sponsorId ? [p.sponsorId] : [])));
  const givers = [...ids].flatMap((id) => (byId.has(id) ? [byId.get(id)!] : []));
  // The money-only sponsors are, by their definition, named by no prize: never one of the givers.
  return [...givers, ...(moneySponsorsByRound(plan).get(roundNumber) ?? [])];
}

/**
 * The sponsors a Celebration shows as stickers: a Quina's (a Bingo, the Desgraciat's last card standing) shows all its
 * round's (roundSponsors: the Line's and the Quina's givers and the money-only ones, as its intro did; the user, 18 Dec
 * 2026, amending D312's "only the prize's"). **None for a Line**, whatever its prize in the plan says: the sponsors take
 * part only in the Quines (the user, 17 Dec 2026: "they only participate in the quinas, not the lineas").
 */
export function celebrationSponsors(plan: SponsorPlan | null, roundNumber: number, kind: WinKind): Sponsor[] {
  return kind === 'line' ? [] : roundSponsors(plan, roundNumber);
}
