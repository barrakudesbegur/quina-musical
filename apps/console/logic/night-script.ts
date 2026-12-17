// «Guió de la nit», the presenters' running script (NightScript.svelte): what the night's plan says about it, the part
// to open on, and the moments whose words the left column shows by itself (SayNow.svelte). Its words are script-text.ts's. Everything that changes with the edition or with an edit in Admin is
// worked out here from the live plan: how many Quines, the card's side each plays, when the throw comes, who gave only
// money and is thanked in which round, and the special round's rules (`cheatSheet`). The claim rules («Normes per
// cantar») stay on Admin's printed sheet only (D414, D461). Pure.
import { outOfPlayOf, roundOnScreen, type RoundKind, type ShowState } from '@quina/protocol';
import { moneySponsorsByRound, quinaNumber, roundSide, type GamePlan, type RoundPlan } from '../../../packages/ui/plan.ts';
import type { FlowFields } from '../../../packages/ui/flow.ts';

/** The script's parts, in the night's order: one tab each. */
export const SCRIPT_PARTS = ['welcome', 'round', 'claim', 'talk', 'break', 'desgraciat', 'end'] as const;
export type ScriptPart = (typeof SCRIPT_PARTS)[number];

/** A run of Quines that play one side of the normal card: «Quines 1–5», side 1. */
export interface SideRun {
  side: number;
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
  /** The side of the special card each special round plays, or null for a night without that round. */
  desgraciatSide: number | null;
  specialSide: number | null;
  /** The breaks with a throw: the round before each, and its minutes. */
  throws: readonly { after: RoundPlan; minutes: number }[];
  specialRules: readonly string[];
}

const sideOf = (plan: GamePlan, kind: RoundKind): number | null => {
  const round = plan.rounds.find((r) => r.kind === kind);
  return round ? roundSide(round) : null;
};

/** The plan's facts; null without a plan (the script then leaves those lines out). */
export function nightFacts(plan: GamePlan | null): NightFacts | null {
  if (!plan) return null;
  const sides: SideRun[] = [];
  for (const round of plan.rounds) {
    const quina = quinaNumber(round, plan.rounds);
    if (quina === null) continue;
    const last = sides.at(-1);
    if (last && last.side === roundSide(round)) last.to = quina;
    else sides.push({ side: roundSide(round), from: quina, to: quina });
  }
  return {
    quines: plan.rounds.filter((r) => r.kind === 'normal').length,
    total: plan.rounds.length,
    sides,
    desgraciatSide: sideOf(plan, 'desgraciat'),
    specialSide: sideOf(plan, 'special'),
    throws: (plan.schedule.throws ?? []).flatMap((t) => {
      const after = plan.rounds.find((r) => r.number === t.afterRound);
      return after ? [{ after, minutes: t.minutes }] : [];
    }),
    specialRules: plan.cheatSheet.specialRoundRules,
  };
}

/** The part that fits the moment: the script opens there. */
export function partNow(state: ShowState | null, flow: FlowFields, plan: GamePlan | null): ScriptPart {
  if (!state) return 'welcome';
  switch (flow.scene) {
    case 'before':
      return 'welcome';
    case 'check':
      return 'claim';
    case 'interval':
      return 'break';
    case 'after':
      return 'end';
    default: {
      const kind = roundOnScreen(state, plan)?.kind;
      return kind === 'desgraciat' ? 'desgraciat' : kind === 'special' ? 'end' : 'round';
    }
  }
}

/**
 * Whom to thank in a part, beside the prizes' own sponsors: the money-only sponsors the plan spreads to its round, the
 * same ones the projector shows in that round's Celebration (moneySponsorsByRound, D312, D317). «Cada quina» takes the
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

/** A moment with words of its own in the left column: the doors, an intro, a break after a round, the night's goodbye
 *  (in the last round's Celebration, where «Acabar la nit» waits) and the end. */
export type SayMoment = { at: 'doors' } | { at: 'intro'; round: RoundPlan } | { at: 'break'; after: RoundPlan | null } | { at: 'goodbye' } | { at: 'after' };

export function sayMoment(state: ShowState | null, flow: FlowFields, plan: GamePlan | null): SayMoment | null {
  if (!state) return null;
  const planned = (number: number | null | undefined): RoundPlan | null => plan?.rounds.find((r) => r.number === number) ?? null;
  switch (flow.scene) {
    case 'before':
      return { at: 'doors' };
    case 'roundStart': {
      const round = planned(flow.intro?.round);
      return round ? { at: 'intro', round } : null;
    }
    case 'interval':
      return { at: 'break', after: planned(outOfPlayOf(state, plan)?.previous) };
    case 'celebration':
      return state.lastRound && flow.celebration?.kind !== 'line' ? { at: 'goodbye' } : null;
    case 'after':
      return { at: 'after' };
    default:
      return null;
  }
}

/** A line cut into plain words and the names in «» (a button, a tab, what people shout), which are drawn heavier. */
export function lineParts(line: string): { text: string; name: boolean }[] {
  return line
    .split(/(«[^»]*»)/)
    .filter(Boolean)
    .map((text) => ({ text, name: text.startsWith('«') }));
}
