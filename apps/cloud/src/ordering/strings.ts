// The words the cloud sends to comandes for the card entries (D403), in Catalan and short: comandes shows an
// `unavailable` entry's reason as it is, to phones and to the bar (its domain.md › Menu entry), and never as «Esgotat».
// The UX agent may revise them; nothing else in the cloud says anything to players.

export const SALE_REASONS = Object.freeze({
  /** A round of this card type is being played. */
  playing: 'Durant la quina',
  /** No round left plays it, or the night is over. */
  offSale: 'Ja no es ven',
});
