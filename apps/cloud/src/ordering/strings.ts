// The words the cloud sends to comandes for the card entries (D403), in Catalan and short: comandes shows an
// `unavailable` entry's reason as it is, to phones and to the bar (its domain.md › Menu entry), and never as «Esgotat».
// The UX agent may revise them; nothing else in the cloud says anything to players.

export const SALE_REASONS = Object.freeze({
  /** A round of this card type is being played: off sale to players only (D496), the staff sell it; in its last round, to everyone. */
  playing: 'Durant la quina',
  /** No round left plays it, or the night is over: off sale to everyone. */
  offSale: 'Ja no es ven',
});

/**
 * A card entry's price label (comandes ADR 0013), shown next to its price and kept on each line sold at it: the user's
 * wording, «Des de la Quina 3» (sale-windows.ts says which Quina). At most 40 characters (comandes's LIMITS.priceLabel).
 */
export const PRICE_LABEL = Object.freeze({
  fromQuina: (quina: number): string => `Des de la Quina ${String(quina)}`,
  /**
   * A fixed-price card's label (D81, D496): the rounds it still plays, by their screen names (GLOSSARY: «Desgraciat»
   * where space is short, D251; «Quina Especial», never numbered). One round: «Només la Quina Especial»; more: «Desgraciat
   * i Quina Especial».
   */
  plays: (rounds: readonly RoundName[]): string => {
    const [only] = rounds;
    if (rounds.length === 1 && only) return `Només ${only.article} ${only.name}`;
    const names = rounds.map((r) => r.name);
    return names.length <= 1 ? names.join('') : `${names.slice(0, -1).join(', ')} i ${names.at(-1) ?? ''}`;
  },
});

/** A round as a price label names it, with its article («la Quina Especial», «el Desgraciat»). */
export interface RoundName {
  name: string;
  article: 'la' | 'el';
}

/** The rounds' names on the labels (packages/ui/plan.ts roundShortTitle's words: the cloud doesn't import the screens' helpers). */
export const ROUND_NAMES = Object.freeze({
  normal: (quina: number): RoundName => ({ name: `Quina ${String(quina)}`, article: 'la' }),
  desgraciat: { name: 'Desgraciat', article: 'el' } satisfies RoundName,
  special: { name: 'Quina Especial', article: 'la' } satisfies RoundName,
});
