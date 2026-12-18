// The mock's words: comandes's (apps/player/ordering/strings.ts at pay-redesign 67d39ce8), so the options differ only
// in how they look. UI content, so Catalan.
export const W = {
  title: 'Com pagues?',
  ways: 'Com pagues',
  bizum: 'Bizum',
  card: 'Targeta',
  cash: 'Efectiu',
  terminal: 'Datàfon',
  phone: 'El teu mòbil',
  phonePlaceholder: '600 00 00 00',
  keptPhone: '612 34 56 78',
  change: 'Canvia',
  forgetPhone: 'Oblida el número',
  keptCard: '···4242',
  keptCardSub: 'Caduca 08/28',
  forgetCard: 'Oblida la targeta: Visa acabada en 4242',
  otherCard: 'Una altra targeta',
  bankLine: 'A la pàgina segura del banc',
  remember: 'Recorda-la per a la propera',
  cashAsk: 'Amb què pagaràs?',
  optional: 'opcional',
  exact: 'Ho tinc just',
  /** comandes's line before a tap (BillsPicker, 585b144) and with «Ho tinc just». */
  cashWhy: 'Així et portem el canvi.',
  exactLine: 'Just, sense canvi',
  terminalLine: 'Et portem el datàfon.',
  orderPay: 'Demanar i pagar',
  total: 'Total',
  vat: 'IVA inclòs, 1,14 €',
  amount: '12,50 €',
  noWithdrawal: 'No hi ha dret de desistiment.',
  seller: 'Ven: Associació de prova · NIF G00000000 · Carrer de prova 1, 00000 Lloc de prova',
  privacy: 'Política de privadesa',
  whoSells: 'Qui ven',
} as const;

export type Way = 'bizum' | 'card' | 'cash' | 'terminal';

/** The main button's second line, as comandes words it. */
export function buttonSub(way: Way, keptCardPicked: boolean): string {
  if (way === 'bizum') return `${W.amount} amb Bizum`;
  if (way === 'card') return keptCardPicked ? W.amount : `${W.amount} amb targeta`;
  return `${W.amount} en rebre-la`;
}
