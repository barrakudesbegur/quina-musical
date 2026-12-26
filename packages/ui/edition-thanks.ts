import type { GamePlan, Sponsor } from '@quina/protocol';

// Sponsor acknowledgements by edition and play order. Keep the v3 plan readable by
// already installed Macs, which reject unknown fields. Prize donors come from the plan.
// Source: Premis paneres, 19 Dec (second export). Croack gives a voucher in Quina 1, not money (21 Dec). Desgraciat is played after Quina 5.
// Only the numeric contributions in Col·laboradors qualify for the opening financial thanks.
// These assignments are explicit because a phone can't infer who donated money from partly hidden prizes.
const cash2026 = {
  1: ['villas-begur'],
  2: ['brava-social-media', 'cales-begur'],
  3: ['ivan-gastronomic', 'ricard-cuadrado'],
  4: ['garatge-mediterra'],
  6: ['pintures-vicens-costa', 'eva-oller'],
  7: ['do2', 'finestres-reylo'],
  8: ['installacions-poch', 'construccions-bolivar'],
  9: ['domus', 'la-bionda'],
  10: ['fusteria-pascual', 'recutrans'],
  11: ['la-havana', 'casa-begur'],
  12: ['p-martin-llamas', 'carles-ponsati'],
} as const;

type Assignments = Readonly<Record<string, Readonly<Record<number, readonly string[]>>>>;
const contributions: Assignments = { '26': cash2026 };

// Keep the existing general thanks for the council. La Palma gives a prize in Quina 8 (D691), so its line here only
// counts if that prize leaves the plan.
export const editionThanks: typeof contributions = {
  ...contributions,
  '26': {
    ...cash2026,
    5: ['ajuntament-begur'],
    9: [...cash2026[9], 'la-palma'],
  },
};

/** Confirmed financial sponsors in play order, for one basket or the whole opening. */
export function financialSponsors(plan: Pick<GamePlan, 'edition' | 'sponsors'> | null, round?: number): Sponsor[] {
  const groups = plan && contributions[plan.edition];
  if (!plan || !groups) return [];
  const ids = round === undefined ? Object.values(groups).flat() : groups[round] ?? [];
  const byId = new Map(plan.sponsors.map((s) => [s.id, s]));
  return ids.flatMap((id) => byId.get(id) ?? []);
}
