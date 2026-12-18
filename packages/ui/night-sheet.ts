// What the two night documents share (D634, Q20 a): Admin's printed Xuleta and the console's «Guió de la nit» stay two
// documents, but the laptop's Plan B keys, the special round's rules and the money-only sponsors come from here, so
// they never say different things.
import { moneySponsors, type GamePlan } from './plan.ts';

export interface ShowKey {
  /** The key(s) as printed ("→ / Retorn"). */
  keys: string;
  action: string;
}

/**
 * The laptop's Plan B keys: the show page's (apps/show README "Show keys"); keep them in sync when the engine's keys
 * change. Its debug keys, D and H, aren't the night's: not listed (whats-left 7.2).
 */
export const SHOW_KEYS: readonly ShowKey[] = [
  { keys: '→ / Retorn', action: "Següent (no durant el Suspens ni amb un teclat obert; durant Aguanta, l'acaba)" },
  { keys: '←', action: "Enrere: desfà l'última cançó" },
  { keys: 'Espai', action: 'Parlem / Reprèn' },
  { keys: 'S', action: 'Suspens' },
  { keys: 'Esc', action: 'Pànic: silenci total' },
  { keys: '+ / −', action: 'Ritme: un pas més lent / més ràpid' },
  { keys: 'A', action: 'Avança sol sí / no' },
  { keys: '0–4', action: 'Fase: automàtica, inicial, mitjana, avançada, final' },
  { keys: '[ / ]', action: 'Desfasament de la pantalla ±5 ms' },
];

/** The special round's rules: the plan's, only when it plans a special round. */
export function specialRoundRules(plan: Pick<GamePlan, 'rounds' | 'cheatSheet'> | null): string[] {
  return plan && plan.rounds.some((r) => r.kind === 'special') ? [...plan.cheatSheet.specialRoundRules] : [];
}

/** The names of the sponsors who gave only money (plan.ts moneySponsors, D312): every sponsor is thanked. */
export function moneySponsorNames(plan: Pick<GamePlan, 'rounds' | 'sponsors'> | null): string[] {
  return plan ? moneySponsors(plan).map((s) => s.name) : [];
}
