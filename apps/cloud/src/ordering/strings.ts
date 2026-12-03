// The words the cloud sends to comandes for the card entries (D403), in Catalan and short: comandes shows an
// `unavailable` entry's reason as it is, to phones and to the bar (its domain.md › Menu entry), and never as «Esgotat».
// The UX agent may revise them; nothing else in the cloud says anything to players.

export const SALE_REASONS = Object.freeze({
  /** A round of this card type is being played. */
  playing: 'Durant la quina',
  /** No round left plays it, or the night is over. */
  offSale: 'Ja no es ven',
});

/**
 * A card entry's price label (comandes ADR 0013), shown next to its price and kept on each line sold at it: the user's
 * wording, «Des de la Quina 3» (sale-windows.ts says which Quina). At most 40 characters (comandes's LIMITS.priceLabel).
 */
export const PRICE_LABEL = Object.freeze({
  fromQuina: (quina: number): string => `Des de la Quina ${String(quina)}`,
});
