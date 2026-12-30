// «Guió de la nit», the presenters' running script (NightScript.svelte): what the night's plan says about it, the tab
// to open on, and the moments whose words the left column shows by itself (SayNow.svelte). Its words are script-text.ts's.
// Everything that changes with the edition or with an edit in Admin is worked out here from the live plan: how many
// Quines, the card's side each plays (by the name printed on it, card-types.json's), when the throw comes, when each
// announcement of the doors is due, who gave only money and is thanked in which round, and the special round's rules
// (`cheatSheet`). The claim rules («Normes per cantar») stay on Admin's printed sheet only (D414, D461). Pure.
import { outOfPlayOf, roundOnScreen, type RoundKind, type ShowState } from '@quina/protocol';
import { specialRoundRules } from '../../../packages/ui/night-sheet.ts';
import { moneySponsorsByRound, quinaNumber, roundSide, type GamePlan, type RoundPlan } from '../../../packages/ui/plan.ts';
import { roundCardType } from '@quina/protocol';
import type { PrintedCardType } from '../../../packages/ui/data/card-types.ts';
import type { FlowFields } from '../../../packages/ui/flow.ts';

/** The script's parts, in the night's order: one tab each. */
export const SCRIPT_PARTS = ['welcome', 'round', 'claim', 'talk', 'break', 'desgraciat', 'end'] as const;
export type ScriptPart = (typeof SCRIPT_PARTS)[number];

/** A run of Quines that play one side of the normal card. `name`: what's printed on that side, «Quines 1–5». */
export interface SideRun {
  side: number;
  name: string;
  from: number;
  to: number;
}

/** What the script takes from the plan. */
export interface NightFacts {
  /** How many numbered Quines. */
  quines: number;
  /** Every round of the night, the special ones too. */
  total: number;
  /** The normal card's sides, in order. */
  sides: readonly SideRun[];
  /** What's printed on the special card's side each special round plays («Desgraciat», «Especial»), or null for a night
   *  without that round. */
  desgraciatSide: string | null;
  specialSide: string | null;
  /** The breaks with a throw: the round before each, and its minutes. */
  throws: readonly { after: RoundPlan; minutes: number }[];
  specialRules: readonly string[];
}

/** The heading printed on the side a round plays (card-types.json's «QUINES 1–5»), in sentence case; `fallback` while
 *  the printed types aren't known. The cards never say «cara 1» (the user, 17 Dec 2026), so no text here does. */
function printedSide(round: RoundPlan, types: readonly PrintedCardType[], fallback: string): string {
  const heading = types.find((t) => t.type === roundCardType(round))?.sides.find((s) => s.side === roundSide(round))?.heading?.trim();
  return heading ? heading.charAt(0).toLocaleUpperCase('ca') + heading.slice(1).toLocaleLowerCase('ca') : fallback;
}

/** The plan's facts; null without a plan (the script then leaves those lines out). */
export function nightFacts(plan: GamePlan | null, types: readonly PrintedCardType[] = []): NightFacts | null {
  if (!plan) return null;
  const sides: SideRun[] = [];
  for (const round of plan.rounds) {
    const quina = quinaNumber(round, plan.rounds);
    if (quina === null) continue;
    const last = sides.at(-1);
    if (last && last.side === roundSide(round)) last.to = quina;
    else sides.push({ side: roundSide(round), name: '', from: quina, to: quina });
  }
  const normal = plan.rounds.filter((r) => r.kind === 'normal');
  for (const run of sides) run.name = printedSide(normal[run.from - 1]!, types, run.from === run.to ? `Quina ${run.from}` : `Quines ${run.from}–${run.to}`);
  const special = (kind: RoundKind, fallback: string): string | null => {
    const round = plan.rounds.find((r) => r.kind === kind);
    return round ? printedSide(round, types, fallback) : null;
  };
  return {
    quines: normal.length,
    total: plan.rounds.length,
    sides,
    desgraciatSide: special('desgraciat', 'Desgraciat'),
    specialSide: special('special', 'Especial'),
    throws: (plan.schedule.throws ?? []).flatMap((t) => {
      const after = plan.rounds.find((r) => r.number === t.afterRound);
      return after ? [{ after, minutes: t.minutes }] : [];
    }),
    specialRules: specialRoundRules(plan),
  };
}

/** The guide's two reference tabs, then the night's moments. */
export const GUIDE_TABS = ['hours', 'prizes', ...SCRIPT_PARTS] as const;
export type GuideTab = (typeof GUIDE_TABS)[number];

/** At the doors start with round one, during a break use the upcoming round, after the show the last played. */
export function prizeRound(state: ShowState | null, plan: GamePlan | null): number {
  return state ? (roundOnScreen(state, plan)?.number ?? outOfPlayOf(state, plan)?.previous ?? 1) : 1;
}

/** The tab the guide opens on: the one it was left on in this session, else «Horari» (the user, 26 Dec 2026). */
export const guideTab = (left: string | null): GuideTab => GUIDE_TABS.find((id) => id === left) ?? 'hours';

/**
 * Whom to thank in a part, beside the prizes' own sponsors: the money-only sponsors the plan spreads to its round, the
 * same ones the projector shows when that round's Quina is won (moneySponsorsByRound, D312, D317). «Cada quina» takes the
 * round on screen, or the next Quina when that one is another kind (Quina 1 at the doors); the Desgraciat and the
 * Especial, their own round. Null: nobody, or no such round.
 */
export function thanksFor(part: ScriptPart, plan: GamePlan | null, onScreen: number | null): { round: RoundPlan; names: readonly string[] } | null {
  if (!plan) return null;
  const kind: RoundKind | null = part === 'round' ? 'normal' : part === 'desgraciat' ? 'desgraciat' : part === 'end' ? 'special' : null;
  if (!kind) return null;
  const round = plan.rounds.find((r) => r.kind === kind && (kind !== 'normal' || r.number >= (onScreen ?? 1)));
  const names = round ? thanksIn(plan, round.number) : [];
  return round && names.length ? { round, names } : null;
}

/** The money-only sponsors to thank in a round, by name: its intro reads them after its prizes. */
export const thanksIn = (plan: GamePlan | null, round: number): readonly string[] => (plan ? (moneySponsorsByRound(plan).get(round) ?? []).map((s) => s.name) : []);

/** The name of the card's side a round is the first to play, when they must turn the card over for it: Quina 6's
 *  «Quines 6–10». Null for every other round. */
export function turnTo(facts: NightFacts | null, plan: GamePlan | null, number: number): string | null {
  const round = plan?.rounds.find((r) => r.number === number);
  const quina = plan && round ? quinaNumber(round, plan.rounds) : null;
  return facts?.sides.slice(1).find((run) => run.from === quina)?.name ?? null;
}

/** A moment with words of its own in the left column (the doors have their announcements instead): an intro, a break after a round, the night's goodbye
 *  (in the last round's Celebration, where «Acabar la nit» waits) and the end. */
export type SayMoment = { at: 'intro'; round: RoundPlan } | { at: 'break'; after: RoundPlan | null; next: RoundPlan | null } | { at: 'goodbye' } | { at: 'after' };

export function sayMoment(state: ShowState | null, flow: FlowFields, plan: GamePlan | null): SayMoment | null {
  if (!state) return null;
  const planned = (number: number | null | undefined): RoundPlan | null => plan?.rounds.find((r) => r.number === number) ?? null;
  switch (flow.scene) {
    case 'roundStart': {
      const round = planned(flow.intro?.round);
      return round ? { at: 'intro', round } : null;
    }
    case 'interval': {
      const between = outOfPlayOf(state, plan);
      return { at: 'break', after: planned(between?.previous), next: planned(between?.next?.number) };
    }
    case 'celebration':
      return state.lastRound && flow.celebration?.kind !== 'line' ? { at: 'goodbye' } : null;
    case 'after':
      return { at: 'after' };
    default:
      return null;
  }
}

/** The doors' announcements, in minutes before the plan's start (D560: the presenters say what the recorded voices did). */
export const ANNOUNCE_MIN = [60, 45, 30, 15, 5, 3] as const;
export type AnnounceMin = (typeof ANNOUNCE_MIN)[number];
/** An announcement is still the one to make this long after its time. */
const ANNOUNCE_GRACE_MS = 2 * 60_000;

export interface Announcement {
  min: AnnounceMin;
  /** When it's due; null without a start in the plan. */
  atMs: number | null;
  /** The next one to make is `next`; the ones whose time has gone are `past`. None is either without a start. */
  state: 'past' | 'next' | 'later';
}

export function announcements(startAtMs: number | null, nowMs: number): Announcement[] {
  let next = false;
  return ANNOUNCE_MIN.map((min) => {
    if (startAtMs === null) return { min, atMs: null, state: 'later' };
    const atMs = startAtMs - min * 60_000;
    if (atMs + ANNOUNCE_GRACE_MS < nowMs) return { min, atMs, state: 'past' };
    const first = !next;
    next = true;
    return { min, atMs, state: first ? 'next' : 'later' };
  });
}

/** A line cut into plain words and the names in «» (a button, a tab, what people shout), which are drawn heavier. */
export function lineParts(line: string): { text: string; name: boolean }[] {
  return line
    .split(/(«[^»]*»)/)
    .filter(Boolean)
    .map((text) => ({ text, name: text.startsWith('«') }));
}
