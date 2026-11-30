// Amounts as the phone writes them (UX.md § 13): euro cents, VAT included, in Catalan, «7,50 €». The phone only
// shows and adds prices up; comandes computes every amount it charges (packages/comandes pricing.ts).

const EURO = new Intl.NumberFormat('ca', { style: 'currency', currency: 'EUR' });

/** «7,50 €» for 750. */
export function euro(cents: number): string {
  return EURO.format(cents / 100);
}
