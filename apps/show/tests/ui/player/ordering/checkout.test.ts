// The Cistella's pure logic (apps/player/ordering/logic/checkout.ts; UX.md § 3.4–§ 3.6, § 3.9, § 4.5, § 7): the
// handover and the way to pay shown chosen and what they send, the payment options and their limits (the unpaid
// limits, the card minimum), what the order button says, a refusal → what the Cistella shows, Stripe's answers →
// the next phase (a failed payment keeps the order, to pay that same one again), a line's problem and its fix, and the
// order a cart already placed and still has to pay. Amounts are Intl's: «7,50 €» with a no-break space.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  CARD_MINIMUM_CENTS,
  NO_REFUSALS,
  afterConfirm,
  blockNotice,
  cleanText,
  confirmOutcome,
  editable,
  failureOf,
  failureText,
  fixLabel,
  handoverInput,
  laterBlockText,
  carriedOnNote,
  lineDetails,
  lineName,
  lineQuiet,
  lineGeneric,
  lineSub,
  lineProblem,
  minutesLeft,
  cardNeedsFix,
  payAction,
  payTroubleText,
  bankActions,
  payOptions,
  priceNotice,
  refusalView,
  refusedLine,
  returnUrl,
  shownPayment,
  unpaidOrderFor,
  waitingOrder,
  walletLines,
  type ActionInput,
  type PayAction,
  type PayPhase,
} from '../../../../../player/ordering/logic/checkout.ts';
import { reconcileCart, type CartLine } from '../../../../../player/ordering/logic/cart.ts';
import type { MenuEntry } from '../../../../../../packages/comandes/index.ts';
import type { OrderRefusal } from '../../../../../player/ordering/logic/place.ts';
import { O } from '../../../../../player/ordering/strings.ts';
import { EVENT, MENU, cartro, cervesa, combinat, menuOf, order, pizza, refresc } from './fixtures.ts';

const CARDS = ['ent_cartro_normal', 'ent_cartro_especial'];
const STRIPE = { publishableKey: 'pk_test_abc', livemode: false, captureMethod: 'automatic_async' as const, paymentMethodConfiguration: 'pmc_1Test' };
const withStripe = { ...EVENT, stripe: STRIPE };
const line = (over: Partial<CartLine> = {}): CartLine => ({
  id: 'l1',
  menuEntryId: cervesa.id,
  variantId: 'var_cervesa',
  optionIds: [],
  quantity: 2,
  note: null,
  seenUnitCents: 250,
  ...over,
});
const gintonic = line({ id: 'l2', menuEntryId: combinat.id, variantId: 'var_combinat', optionIds: ['opt_gin', 'opt_tonica'], quantity: 2, seenUnitCents: 500 });

test('the handover (Q12 a, D499): both send the saved table or place, a pickup as where to bring it if they don\'t come; with nowhere saved neither can be sent', () => {
  assert.deepEqual(handoverInput('delivery', { kind: 'table', tableId: 'k7m2q' }), { kind: 'delivery', destination: { kind: 'table', tableId: 'k7m2q' } });
  assert.deepEqual(handoverInput('delivery', { kind: 'place', place: 'vora la porta' }), { kind: 'delivery', destination: { kind: 'place', place: 'vora la porta' } });
  assert.equal(handoverInput('delivery', null), null, 'nowhere saved: the button says «Digues on ets»');
  assert.deepEqual(handoverInput('pickup', { kind: 'table', tableId: 'k7m2q' }), { kind: 'pickup', destination: { kind: 'table', tableId: 'k7m2q' } });
  assert.deepEqual(handoverInput('pickup', { kind: 'place', place: 'vora la porta' }), { kind: 'pickup', destination: { kind: 'place', place: 'vora la porta' } });
  assert.equal(handoverInput('pickup', null), null, 'every order says where the player is: «Digues on ets»');
  assert.equal(cleanText('x'.repeat(100), 80).length, 80, 'comandes takes at most 80');
});

test('the payment options: «Ara» only with card payments on; «En rebre-ho» only where allowed, disabled past the limits', () => {
  assert.deepEqual(payOptions(EVENT, [], 500), { now: false, nowMinimumCents: null, later: true, laterBlock: null }, 'no stripe: «Ara» hides');
  assert.deepEqual(payOptions(withStripe, [], 500), { now: true, nowMinimumCents: null, later: true, laterBlock: null });
  const noLater = { ...withStripe, unpaidOrderLimits: { maxOpenOrders: 0, maxTotalCents: 0 } };
  assert.equal(payOptions(noLater, [], 500).later, false, 'the event takes no unpaid orders: hidden');
  const unpaid = order({ id: 'ord_u', status: 'placed', paymentChoice: 'atHandover' });
  assert.deepEqual(payOptions(withStripe, [unpaid], 500).laterBlock, { kind: 'openUnpaid' }, '«Ja en tens una per pagar»');
  assert.deepEqual(payOptions(withStripe, [], 3001).laterBlock, { kind: 'over', maxCents: 3000 }, '«Passa de 30,00 €»');
  const paidNow = order({ id: 'ord_p', status: 'placed', paymentChoice: 'payNow', paymentState: 'paid' });
  assert.equal(payOptions(withStripe, [paidNow], 500).laterBlock, null, 'orders paid now never count');
  assert.deepEqual(payOptions(withStripe, [], 500, { laterRefused: true, minimumCents: null }).laterBlock, { kind: 'openUnpaid' }, 'comandes said so');
  assert.equal(laterBlockText({ kind: 'openUnpaid' }), O.payLaterBusy);
  assert.equal(laterBlockText({ kind: 'over', maxCents: 3000 }), 'Passa de 30,00\u00a0€: paga-la ara');
});

test('the card minimum (amountTooLow): «Ara» disabled under 0,50\u00a0€ with its reason, «En rebre-ho» chosen', () => {
  assert.equal(CARD_MINIMUM_CENTS, 50);
  const low = payOptions(withStripe, [], 40);
  assert.equal(low.nowMinimumCents, 50);
  assert.equal(shownPayment('payNow', low), 'atHandover');
  assert.equal(payOptions(withStripe, [], 50).nowMinimumCents, null);
  assert.equal(payOptions(withStripe, [], 0).nowMinimumCents, null, 'an empty cart says nothing');
  assert.equal(payOptions(withStripe, [], 80, { laterRefused: false, minimumCents: 100 }).nowMinimumCents, 100, "comandes's own minimum wins");
  const view = refusalView({ kind: 'amountTooLow', minimumCents: 50 }, NAMES);
  assert.equal(view.notice?.text, 'Amb targeta, mínim 0,50\u00a0€. Tria «En rebre-ho».');
  assert.equal(view.minimumCents, 50);
});

test('the way to pay shown chosen: the last choice while allowed, else the other one', () => {
  const both = payOptions(withStripe, [], 500);
  assert.equal(shownPayment('payNow', both), 'payNow');
  assert.equal(shownPayment('atHandover', both), 'atHandover');
  const laterBlocked = payOptions(withStripe, [], 5000);
  assert.equal(shownPayment('atHandover', laterBlocked), 'payNow', 'over the limit: «Ara»');
  const noStripe = payOptions(EVENT, [], 500);
  assert.equal(shownPayment('payNow', noStripe), 'atHandover', 'card payments off');
  assert.equal(shownPayment('payNow', payOptions(EVENT, [], 5000)), null, 'neither: nothing can be ordered');
  assert.deepEqual(NO_REFUSALS, { laterRefused: false, minimumCents: null });
});

const READY: ActionInput = {
  phase: { kind: 'idle' },
  placing: null,
  online: true,
  block: null,
  menuReady: true,
  orderable: true,
  cardIssue: false,
  payment: 'payNow',
  handoverReady: true,
  waitS: 0,
  stripe: 'ready',
  method: 'card',
  totalCents: 750,
};

const EURO = '7,50 €';
/** Disabled: why (its label), and the action with its amount under it (`sub`). */
const blockedAs = (action: string, why: string, missing: 'place' | 'line' | null = null): PayAction => ({ kind: 'blocked', label: why, sub: action, missing });

test('the order button: what it says, and why it can’t be tapped (prevention before the tap)', () => {
  assert.deepEqual(payAction(READY), { kind: 'go', label: `Demana i paga ${EURO}`, sub: null });
  assert.deepEqual(payAction({ ...READY, method: 'applePay' }), { kind: 'wallet', wallet: 'applePay', amount: EURO }, 'Apple Pay picked: its own button, the amount beside it');
  assert.deepEqual(payAction({ ...READY, method: 'googlePay' }), { kind: 'wallet', wallet: 'googlePay', amount: EURO });
  assert.deepEqual(payAction({ ...READY, method: null }), { kind: 'busy', label: `Demana i paga ${EURO}` }, 'busy while the wallets answer');
  assert.deepEqual(payAction({ ...READY, method: 'applePay', payment: 'atHandover' }), { kind: 'go', label: `Demana · ${EURO}`, sub: 'Pagues en rebre-ho' }, 'paying at handover: ours, whatever the pick');
  assert.deepEqual(payAction({ ...READY, method: 'applePay', online: false }), blockedAs(`Demana i paga ${EURO}`, 'Sense connexió'), 'offline: ours, saying why, not the wallet');
  assert.deepEqual(payAction({ ...READY, payment: 'atHandover' }), { kind: 'go', label: `Demana · ${EURO}`, sub: 'Pagues en rebre-ho' });
  assert.deepEqual(payAction({ ...READY, stripe: 'loading' }), { kind: 'busy', label: `Demana i paga ${EURO}` }, '§ 4.5: busy until Stripe is ready');
  assert.deepEqual(payAction({ ...READY, stripe: 'failed' }), { kind: 'reload', label: `Torna-ho a provar · ${EURO}` });
  assert.deepEqual(payAction({ ...READY, online: false }), blockedAs(`Demana i paga ${EURO}`, 'Sense connexió'));
  assert.deepEqual(payAction({ ...READY, block: { kind: 'orderingPaused' } }), blockedAs(`Demana i paga ${EURO}`, 'Ara no es pot demanar'));
  assert.deepEqual(payAction({ ...READY, cardIssue: true, orderable: false }), blockedAs(`Demana i paga ${EURO}`, 'Treu el cartró per demanar', 'line'), 'a card line: a tap shows that line');
  assert.deepEqual(payAction({ ...READY, orderable: false }), blockedAs(`Demana i paga ${EURO}`, 'Ajusta la cistella', 'line'), 'a line to fix: a tap shows it');
  assert.deepEqual(payAction({ ...READY, menuReady: false, orderable: false }), blockedAs(`Demana i paga ${EURO}`, O.menuLoading));
  assert.deepEqual(payAction({ ...READY, handoverReady: false }), blockedAs(`Demana i paga ${EURO}`, 'Digues on ets', 'place'), 'the place is missing: a tap shows it');
  assert.deepEqual(payAction({ ...READY, handoverReady: false, payment: 'atHandover' }), blockedAs(`Demana · ${EURO}`, 'Digues on ets', 'place'));
  assert.deepEqual(payAction({ ...READY, payment: null }), blockedAs(`Demana i paga ${EURO}`, 'Ara no es pot demanar'));
  assert.deepEqual(payAction({ ...READY, waitS: 5 }), blockedAs(`Demana i paga ${EURO}`, 'Espera 5 s'), 'rateLimited counts down');
  assert.deepEqual(payAction({ ...READY, stripe: 'off' }), blockedAs(`Demana i paga ${EURO}`, 'Ara no es pot demanar'));
});

/** What the button shows: our button's label and its second line, or the amount beside the wallet's own button. */
function shown(action: PayAction): string {
  switch (action.kind) {
    case 'wallet':
      return action.amount;
    case 'go':
      return [action.label, action.sub ?? ''].join(' ');
    case 'blocked':
      return `${action.label} ${action.sub}`;
    case 'reload':
    case 'busy':
    case 'done':
      return action.label;
    default:
      return action satisfies never;
  }
}

test('the order button always says the amount (the user, 4 Dec): every way to pay, every setting, until the order is on its way', () => {
  const methods = ['applePay', 'googlePay', 'card', null] as const;
  const payments = ['payNow', 'atHandover', null] as const;
  const phases: readonly PayPhase[] = [
    { kind: 'idle' },
    { kind: 'unpaid', orderId: 'o', amountCents: 750, failure: null },
    { kind: 'unpaid', orderId: 'o', amountCents: 750, failure: { kind: 'declined' } },
  ];
  const settings: readonly Partial<ActionInput>[] = [
    {},
    { online: false },
    { block: { kind: 'orderingPaused' } },
    { block: { kind: 'eventNotOpen' } },
    { menuReady: false, orderable: false },
    { cardIssue: true, orderable: false },
    { orderable: false },
    { handoverReady: false },
    { waitS: 12 },
    { stripe: 'off' },
    { stripe: 'loading' },
    { stripe: 'failed' },
    { placing: 'reconnecting' },
  ];
  let checked = 0;
  for (const method of methods)
    for (const payment of payments)
      for (const phase of phases)
        for (const setting of settings) {
          const action = payAction({ ...READY, method, payment, phase, ...setting });
          const words = shown(action);
          assert.ok(words.includes(EURO), `${JSON.stringify({ method, payment, phase: phase.kind, setting })}: «${words}» has no amount`);
          checked += 1;
        }
  assert.equal(checked, 4 * 3 * 3 * 13);
});

test('the order button while working, done, and with an order left unpaid', () => {
  // Once the order is on its way (the tap made), «Pagant», «Enviant» and the done face need no amount (the user).
  assert.deepEqual(payAction({ ...READY, phase: { kind: 'working', via: 'card', step: 'sending' } }), { kind: 'busy', label: 'Pagant' });
  assert.deepEqual(payAction({ ...READY, phase: { kind: 'working', via: 'later', step: 'sending' } }), { kind: 'busy', label: 'Enviant' });
  assert.deepEqual(payAction({ ...READY, phase: { kind: 'working', via: 'card', step: 'sending' }, placing: 'reconnecting' }), { kind: 'busy', label: 'Reconnectant' });
  assert.deepEqual(payAction({ ...READY, phase: { kind: 'done', orderId: 'o', paid: true } }), { kind: 'done', label: 'Pagada' });
  assert.deepEqual(payAction({ ...READY, phase: { kind: 'done', orderId: 'o', paid: false } }), { kind: 'done', label: 'Enviada' });
  const failed: PayPhase = { kind: 'unpaid', orderId: 'o', amountCents: 300, failure: { kind: 'declined' } };
  assert.deepEqual(payAction({ ...READY, phase: failed, totalCents: 300 }), { kind: 'go', label: 'Torna-ho a provar · 3,00 €', sub: null });
  assert.deepEqual(payAction({ ...READY, phase: { ...failed, failure: null }, totalCents: 300 }), { kind: 'go', label: 'Paga · 3,00 €', sub: null });
  assert.deepEqual(payAction({ ...READY, phase: failed, orderable: false, payment: 'atHandover' }), { kind: 'go', label: `Torna-ho a provar · ${EURO}`, sub: null }, 'the order is placed: the cart’s checks no longer apply');
  assert.deepEqual(payAction({ ...READY, phase: failed, totalCents: 300, method: 'googlePay' }), { kind: 'wallet', wallet: 'googlePay', amount: '3,00 €' });
  assert.deepEqual(payAction({ ...READY, phase: failed, totalCents: 300, online: false }), blockedAs('Torna-ho a provar · 3,00 €', 'Sense connexió'));
});

test('the card form needs the player’s eyes (the user, 4 Dec: "scroll to the wrong inputs"): its details, or the card refused', () => {
  for (const kind of ['validation', 'declined', 'funds', 'expired', 'cvc'] as const) assert.equal(cardNeedsFix({ kind }), true, kind);
  assert.equal(cardNeedsFix({ kind: 'stripe', message: 'Tu tarjeta no es válida.' }), true);
  for (const kind of ['notDone', 'notSent', 'failed'] as const) assert.equal(cardNeedsFix({ kind }), false, kind);
});

test("Stripe's errors: our Catalan line for the common ones, Stripe's message otherwise", () => {
  assert.deepEqual(failureOf({ type: 'card_error', code: 'card_declined', decline_code: 'generic_decline' }), { kind: 'declined' });
  assert.deepEqual(failureOf({ type: 'card_error', code: 'card_declined', decline_code: 'insufficient_funds' }), { kind: 'funds' });
  assert.deepEqual(failureOf({ type: 'card_error', code: 'expired_card' }), { kind: 'expired' });
  assert.deepEqual(failureOf({ type: 'card_error', code: 'incorrect_cvc' }), { kind: 'cvc' });
  assert.deepEqual(failureOf({ type: 'invalid_request_error', code: 'payment_intent_authentication_failure' }), { kind: 'notDone' }, '3-D Secure abandoned');
  assert.deepEqual(failureOf({ type: 'card_error', code: 'processing_error' }), { kind: 'notDone' });
  assert.deepEqual(failureOf({ type: 'card_error', code: 'card_velocity_exceeded', message: 'Has superado el límite.' }), { kind: 'stripe', message: 'Has superado el límite.' });
  assert.deepEqual(failureOf({ type: 'api_error' }), { kind: 'failed' });
  assert.equal(failureText({ kind: 'declined' }), 'La targeta no ha passat. Prova’n una altra.');
  assert.equal(failureText({ kind: 'funds' }), 'No hi ha prou saldo a la targeta.');
  assert.equal(failureText({ kind: 'notDone' }), 'No s’ha completat el pagament.');
  assert.equal(failureText({ kind: 'notSent' }), O.notSent);
});

test('confirmPayment → the next phase: paid; processing or lost (the order page reads the truth); failed keeps the order', () => {
  assert.deepEqual(confirmOutcome({ paymentIntent: { status: 'succeeded' } }), { kind: 'paid' });
  assert.deepEqual(confirmOutcome({ paymentIntent: { status: 'processing' } }), { kind: 'processing' });
  assert.deepEqual(confirmOutcome({ paymentIntent: { status: 'requires_payment_method' } }), { kind: 'failed', failure: { kind: 'notDone' } });
  assert.deepEqual(confirmOutcome({ error: { type: 'api_connection_error' } }), { kind: 'unknown' });
  assert.deepEqual(confirmOutcome({ error: { type: 'validation_error', code: 'incomplete_number' } }), { kind: 'incomplete' });
  assert.deepEqual(confirmOutcome({ error: { type: 'card_error', code: 'card_declined' } }), { kind: 'failed', failure: { kind: 'declined' } });
  assert.deepEqual(confirmOutcome({}), { kind: 'unknown' });
  assert.deepEqual(afterConfirm({ kind: 'paid' }, 'o1', 300), { kind: 'done', orderId: 'o1', paid: true });
  assert.deepEqual(afterConfirm({ kind: 'unknown' }, 'o1', 300), { kind: 'done', orderId: 'o1', paid: false });
  assert.deepEqual(afterConfirm({ kind: 'failed', failure: { kind: 'declined' } }, 'o1', 300), { kind: 'unpaid', orderId: 'o1', amountCents: 300, failure: { kind: 'declined' } }, 'the same order is paid again');
  assert.deepEqual(afterConfirm({ kind: 'incomplete' }, 'o1', 300), { kind: 'unpaid', orderId: 'o1', amountCents: 300, failure: null });
});

const NAMES = { entry: (id: string) => (id === cervesa.id ? 'Cervesa' : '?'), variant: () => 'Coca-Cola', option: () => 'Gin' };

test('a refusal → what the Cistella shows (§ 3.4): the words, the limits, the wait, the line', () => {
  const view = (refusal: OrderRefusal) => refusalView(refusal, NAMES);
  assert.deepEqual(view({ kind: 'priceChanged', totalCents: 900, lines: [] }).notice, { text: 'Han canviat els preus. Revisa-ho.', look: 'error' });
  assert.deepEqual(
    view({ kind: 'priceChanged', totalCents: 600, lines: [{ lineIndex: 0, menuEntryId: cervesa.id, unitPriceCents: 600, priceLabel: 'Des de la Quina 4' }] }).notice,
    { text: 'Cervesa: ara és des de la Quina 4. Revisa-ho.', look: 'error' },
    'a label that changed (ADR 0013) names the label now',
  );
  assert.equal(view({ kind: 'priceChanged', totalCents: 600, lines: [{ lineIndex: 0, menuEntryId: cervesa.id, unitPriceCents: 600 }] }).notice?.text, 'Han canviat els preus. Revisa-ho.', 'a label taken off: the prices');
  assert.equal(view({ kind: 'soldOut', menuEntryId: cervesa.id, variantId: null, remaining: 2 }).notice?.text, 'Cervesa: en queden 2');
  assert.equal(view({ kind: 'soldOut', menuEntryId: cervesa.id, variantId: null, remaining: 0 }).notice?.text, 'Cervesa: s’ha esgotat');
  assert.equal(view({ kind: 'soldOut', menuEntryId: refresc.id, variantId: 'var_cola', remaining: 1 }).notice?.text, 'Coca-Cola: en queden 1', 'a variant’s stock item');
  assert.equal(view({ kind: 'optionSoldOut', menuEntryId: combinat.id, optionId: 'opt_gin', remaining: null }).notice?.text, 'Gin: s’ha esgotat');
  assert.equal(view({ kind: 'optionSoldOut', menuEntryId: combinat.id, optionId: 'opt_gin', remaining: 2 }).notice?.text, 'Gin: en queden 2');
  assert.equal(view({ kind: 'unavailable', menuEntryId: cervesa.id, reason: null }).notice?.text, 'Cervesa ara no es ven: treu-ho per demanar.');
  assert.deepEqual(view({ kind: 'orderingPaused' }).notice, { text: O.paused, look: 'paused' });
  assert.deepEqual(view({ kind: 'eventNotOpen', when: 'after' }).notice, { text: 'La barra ha tancat. Gràcies!', look: 'closed' });
  assert.deepEqual(view({ kind: 'eventNotOpen', when: 'before' }).notice?.text, 'La barra encara no ha obert.');
  const limit = view({ kind: 'unpaidLimitReached' });
  assert.equal(limit.notice?.text, 'Ja tens una comanda per pagar. Paga aquesta ara.');
  assert.equal(limit.laterRefused, true);
  assert.equal(view({ kind: 'rateLimited', retryAfterS: 4.2 }).waitS, 5);
  assert.equal(view({ kind: 'invalid', lineIndex: 1 }).notice?.text, O.checkCart);
  assert.equal(view({ kind: 'blocked' }).notice?.text, 'No pots demanar des d’aquest mòbil. Parla amb la barra.');
  assert.equal(view({ kind: 'notSent' }).notice?.text, 'No s’ha pogut enviar. Torna-ho a provar.');
  assert.equal(view({ kind: 'failed' }).notice?.text, 'Alguna cosa ha fallat. Torna-ho a provar.');
  assert.equal(view({ kind: 'unknownTable' }).notice?.text, 'No trobem aquesta taula.');
  assert.equal(view({ kind: 'failed' }).shake, true, 'the button shakes, the thud, the buzz');
  assert.deepEqual(view({ kind: 'busy' }), { notice: null, laterRefused: false, minimumCents: null, waitS: 0, shake: false });
});

test('notices before any tap: the bar paused or not open, and a changed price', () => {
  assert.equal(blockNotice(null, 'open'), null);
  assert.deepEqual(blockNotice({ kind: 'orderingPaused' }, 'open'), { text: O.paused, look: 'paused' });
  assert.deepEqual(blockNotice({ kind: 'orderingPaused', message: 'Obrim a les 17:00.' }, 'open'), { text: 'Obrim a les 17:00.', look: 'paused' }, "comandes's own words, as the Menú shows them");
  assert.deepEqual(blockNotice({ kind: 'eventNotOpen' }, 'draft'), { text: 'La barra encara no ha obert.', look: 'closed' });
  assert.deepEqual(blockNotice({ kind: 'eventNotOpen' }, 'closed'), { text: 'La barra ha tancat. Gràcies!', look: 'closed' });
  const dearer = menuOf({ ...cervesa, variants: [{ id: 'var_cervesa', name: 'Cervesa', priceCents: 300 }] });
  assert.deepEqual(priceNotice(reconcileCart([line()], dearer, CARDS).lines), { text: 'Han canviat els preus. Revisa-ho.', look: 'error' });
  const card = line({ id: 'c', menuEntryId: cartro.id, variantId: 'var_cartro_normal', quantity: 1, seenUnitCents: 500 });
  assert.deepEqual(priceNotice(reconcileCart([card], MENU, CARDS).lines), { text: 'El preu del cartró ha canviat.', look: 'error' });
  assert.equal(priceNotice(reconcileCart([line()], MENU, CARDS).lines), null);
});

test('a card carried on past a Quina says so on its line, and needs no notice; any other relabelled line says its label', () => {
  const card = line({ id: 'k', menuEntryId: cartro.id, variantId: 'var_cartro_normal', quantity: 1, seenUnitCents: 750, seenPriceLabel: 'Des de la Quina 3' });
  const cheaper = menuOf({ ...cartro, priceLabel: 'Des de la Quina 4', variants: [{ id: 'var_cartro_normal', name: 'Cartró normal', priceCents: 600 }] });
  const lines = reconcileCart([card], cheaper, CARDS).lines;
  const [view] = lines;
  assert.ok(view);
  assert.equal(carriedOnNote(view), 'El teu cartró ara és des de la Quina 4, i costa menys.');
  assert.equal(priceNotice(lines), null, 'the line says it: no red notice');
  assert.equal(carriedOnNote({ card: true, relabel: { from: 'Des de la Quina 3', to: 'Des de la Quina 4', price: 'same' } }), 'El teu cartró ara és des de la Quina 4.');
  assert.equal(carriedOnNote({ card: true, relabel: { from: 'Des de la Quina 3', to: 'Des de la Quina 4', price: 'higher' } }), 'El teu cartró ara és des de la Quina 4, i costa més.');
  assert.equal(carriedOnNote({ card: false, relabel: { from: null, to: 'Oferta' } as never }), 'Ara és oferta.');
  assert.equal(carriedOnNote({ card: true, relabel: { from: 'Des de la Quina 3', to: null, price: 'lower' } }), 'El preu ha canviat.');
  assert.equal(carriedOnNote({ card: true, relabel: null }), null);
});

test("a line's words: the picks in the groups' order, the variant when there's a choice, the note", () => {
  const view = reconcileCart([{ ...gintonic, note: 'sense gel' }], MENU, CARDS).lines[0];
  assert.ok(view);
  assert.equal(lineName(view), 'Combinat');
  assert.equal(lineQuiet(view), 'Gin · Tònica', 'no line names on this menu: the product, its picks quiet after it');
  assert.equal(lineDetails(view), '«sense gel»');
  const cola = reconcileCart([line({ menuEntryId: refresc.id, variantId: 'var_cola', seenUnitCents: 200 })], MENU, CARDS).lines[0];
  assert.ok(cola);
  assert.equal(lineQuiet(cola), 'Coca-Cola');
  assert.equal(lineDetails(cola), '');
  // With line names (comandes ADR 0011): one line, the picks the name doesn't say, a card's price label first.
  const named = menuOf(
    { ...combinat, combinations: combinat.combinations.map((c) => ({ ...c, lineName: { one: 'Gintònic', other: 'Gintònics' } })) },
    { ...refresc, variants: refresc.variants.map((v) => (v.id === 'var_cola' ? { ...v, lineName: { one: 'Coca-Cola', other: 'Coca-Coles' } } : v)) },
    { ...cartro, priceLabel: 'Des de la Quina 3', lineName: { one: 'Cartró normal', other: 'Cartrons normals' } },
  );
  const [gt, coke, card] = reconcileCart(
    [gintonic, line({ id: 'r', menuEntryId: refresc.id, variantId: 'var_cola', seenUnitCents: 200 }), line({ id: 'k', menuEntryId: cartro.id, variantId: 'var_cartro_normal', quantity: 1, seenUnitCents: 750 })],
    named,
    CARDS,
  ).lines;
  assert.ok(gt && coke && card);
  assert.deepEqual([lineName(gt), lineQuiet(gt)], ['Gintònic', '']);
  assert.deepEqual([lineName(coke), lineQuiet(coke)], ['Coca-Cola', '']);
  assert.deepEqual([lineName(card), lineQuiet(card)], ['Cartró normal', 'Des de la Quina 3']);
  // The generic name faded under the line's own (the user, 4 Dec: "Estrella, shows Birra under it"), then the quiet part.
  assert.deepEqual([lineGeneric(gt), lineSub(gt)], ['Combinat', 'Combinat']);
  assert.deepEqual([lineGeneric(coke), lineSub(coke)], ['Refresc', 'Refresc']);
  assert.deepEqual([lineGeneric(card), lineSub(card)], [null, 'Des de la Quina 3'], 'a card goes by its own name: only its label');
  assert.deepEqual([lineGeneric(view), lineSub(view)], [null, 'Gin · Tònica'], 'no line name: the product itself, its picks');
  assert.equal(lineSub({ ...coke, entry: null }), '', 'off the menu: nothing to add');
  assert.equal(editable(combinat), true);
  assert.equal(editable(refresc), true, 'a variant to pick');
  assert.equal(editable(cervesa), false);
  assert.equal(editable(null), false);
});

test("a line's problem and its one-tap fix (§ 4.5's prevention, § 3.11)", () => {
  const cart = [line({ id: 'p1', menuEntryId: pizza.id, variantId: 'var_pizza', quantity: 2, seenUnitCents: 300 }), line({ id: 'p2', menuEntryId: pizza.id, variantId: 'var_pizza', quantity: 3, seenUnitCents: 300 })];
  const views = reconcileCart(cart, MENU, CARDS).lines;
  const [first, second] = views;
  assert.ok(first && second);
  assert.deepEqual(lineProblem(first, cart), { text: 'Tall de pizza: en queden 3', fix: { kind: 'remove' } }, 'the other line already takes all 3');
  assert.deepEqual(lineProblem(second, cart), { text: 'Tall de pizza: en queden 3', fix: { kind: 'keep', quantity: 1 } });
  const soldOut = reconcileCart([line()], menuOf({ ...cervesa, availability: { kind: 'soldOut' } }), CARDS).lines[0];
  assert.ok(soldOut);
  assert.deepEqual(lineProblem(soldOut, [line()]), { text: 'Cervesa: s’ha esgotat', fix: { kind: 'remove' } });
  const cardLine = line({ id: 'c', menuEntryId: cartro.id, variantId: 'var_cartro_normal', quantity: 1, seenUnitCents: 750 });
  const offSale = reconcileCart([cardLine], menuOf({ ...cartro, availability: { kind: 'unavailable', reason: 'Durant la quina' } }), CARDS).lines[0];
  assert.ok(offSale);
  assert.deepEqual(lineProblem(offSale, [cardLine]), { text: 'Cartró normal ara no es ven: treu-ho per demanar.', fix: { kind: 'remove' } });
  const gone = reconcileCart([line()], menuOf(), CARDS).lines[0];
  assert.ok(gone);
  assert.deepEqual(lineProblem(gone, [line()]), { text: '', fix: { kind: 'remove' } }, 'gone from the menu: its name reads «Ara no es ven»');
  const ginGone = reconcileCart([gintonic], menuOf({ ...combinat, optionGroups: combinat.optionGroups.map((g) => ({ ...g, options: g.options.map((o) => (o.id === 'opt_gin' ? { ...o, soldOut: true } : o)) })) }), CARDS).lines[0];
  assert.ok(ginGone);
  assert.deepEqual(lineProblem(ginGone, [gintonic]), { text: 'Gin: s’ha esgotat', fix: { kind: 'edit' } });
  const fine = reconcileCart([gintonic], MENU, CARDS).lines[0];
  assert.ok(fine);
  assert.equal(lineProblem(fine, [gintonic]), null);
  const named = refusedLine({ kind: 'invalid', lineIndex: 0 }, [fine]);
  assert.deepEqual(named, { lineId: fine.line.id, problem: { text: O.checkCart, fix: { kind: 'edit' } } });
  assert.deepEqual(lineProblem(fine, [gintonic], named?.problem ?? null), { text: O.checkCart, fix: { kind: 'edit' } }, 'a refusal named it');
  assert.equal(fixLabel({ kind: 'remove' }), 'Treu-ho');
  assert.equal(fixLabel({ kind: 'keep', quantity: 2 }), 'Deixa’n 2');
  assert.equal(fixLabel({ kind: 'edit' }), 'Canvia');
});

test("the wallet's sheet lists the orderable lines, summing to the total", () => {
  const view = reconcileCart([line(), gintonic], MENU, CARDS);
  assert.deepEqual(walletLines(view.lines), [
    { name: '2 × Cervesa', amount: 500 },
    { name: '2 × Combinat', amount: 1000 },
  ]);
  const named = menuOf({ ...cervesa, lineName: { one: 'Estrella', other: 'Estrelles' } }, combinat);
  assert.equal(walletLines(reconcileCart([line()], named, CARDS).lines)[0]?.name, '2 Estrelles', 'a line name with its plural');
  assert.equal(walletLines(view.lines).reduce((sum, item) => sum + item.amount, 0), view.totalCents);
});

test('the order this cart already placed and still has to pay is found again (never a second order)', () => {
  const mine = { id: 'x', menuEntryId: combinat.id, variantId: 'var_combinat', optionIds: ['opt_gin', 'opt_tonica'], quantity: 2 };
  const cart = [line(mine)];
  const awaiting = order({ id: 'ord_a', status: 'awaitingPayment', paymentChoice: 'payNow', number: undefined });
  assert.equal(unpaidOrderFor(cart, [awaiting])?.id, 'ord_a');
  assert.equal(unpaidOrderFor([line({ ...mine, quantity: 3 })], [awaiting]), null, 'a cart changed since is a new order');
  assert.equal(unpaidOrderFor(cart, [order({ id: 'ord_b', status: 'awaitingPayment', paymentChoice: 'atHandover' })]), null);
  assert.equal(unpaidOrderFor(cart, [order({ id: 'ord_c', status: 'placed', paymentChoice: 'payNow' })]), null);
  assert.equal(unpaidOrderFor([], [awaiting]), null);
});

test("rateLimited points to the phone's order still waiting for its payment (comandes keeps only a couple waiting)", () => {
  const waiting = order({ id: 'ord_w', status: 'awaitingPayment', paymentChoice: 'payNow', number: undefined });
  assert.equal(waitingOrder([order({ id: 'ord_p', status: 'placed', paymentChoice: 'payNow' }), waiting])?.id, 'ord_w');
  assert.equal(waitingOrder([order({ id: 'ord_l', status: 'awaitingPayment', paymentChoice: 'atHandover' })]), null);
  assert.equal(waitingOrder([]), null);
});

test('the expiry minutes and the page Stripe comes back to', () => {
  const now = Date.parse('2026-12-27T20:00:00.000Z');
  assert.equal(minutesLeft('2026-12-27T20:11:30.000Z', now), 12);
  assert.equal(minutesLeft('2026-12-27T19:59:00.000Z', now), 1, 'never «0 min»');
  assert.equal(minutesLeft(undefined, now), null);
  assert.equal(returnUrl('https://quina.barrakudesbegur.org/26/', 'ord_1'), 'https://quina.barrakudesbegur.org/26/?order=ord_1');
  assert.equal(returnUrl('http://localhost:8792/player/?demo=play#x', 'ord_1'), 'http://localhost:8792/player/?demo=play&order=ord_1');
});

test('shared stock (the Nestea cans): the line past what’s left is flagged with its fix, and a refusal points at its line', () => {
  const link = { stockItemId: 'sti_nestea', quantity: 1 };
  const refrescN: MenuEntry = { ...refresc, variants: [...refresc.variants, { id: 'var_nestea', name: 'Nestea', priceCents: 200, stockLink: link, soldOut: false, remaining: 2 }] };
  const mixer = (soldOut: boolean, remaining?: number) => ({ id: 'opt_nestea', name: 'Nestea', priceDeltaCents: 0, soldOut, stockLink: link, ...(remaining === undefined ? {} : { remaining }) });
  const combinatN = (soldOut: boolean, remaining?: number): MenuEntry => ({
    ...combinat,
    optionGroups: combinat.optionGroups.map((g) => (g.id === 'grp_mixer' ? { ...g, options: [...g.options, mixer(soldOut, remaining)] } : g)),
  });
  const nestea = line({ id: 'r', menuEntryId: refresc.id, variantId: 'var_nestea', quantity: 1, seenUnitCents: 200 });
  const ginNestea = line({ id: 'c', menuEntryId: combinat.id, variantId: 'var_combinat', optionIds: ['opt_gin', 'opt_nestea'], quantity: 3, seenUnitCents: 500 });
  const cart = [nestea, ginNestea];
  const view = reconcileCart(cart, menuOf(refrescN, combinatN(false, 2)), CARDS);
  const [first, second] = view.lines;
  assert.ok(first && second);
  assert.equal(first.issue, null, 'the Refresc takes 1 of the 2 first');
  assert.deepEqual(lineProblem(second, cart), { text: 'Nestea: en queden 1', fix: { kind: 'keep', quantity: 1 } });
  assert.equal(view.orderable, false);
  assert.equal(view.totalCents, 200);
  const gone = reconcileCart([ginNestea], menuOf(refrescN, combinatN(true, 0)), CARDS).lines[0];
  assert.ok(gone);
  assert.deepEqual(lineProblem(gone, [ginNestea]), { text: 'Nestea: s’ha esgotat', fix: { kind: 'edit' } });
  const variantGone = reconcileCart([nestea], menuOf({ ...refrescN, variants: refrescN.variants.map((v) => (v.id === 'var_nestea' ? { ...v, soldOut: true, remaining: 0 } : v)) }), CARDS).lines[0];
  assert.ok(variantGone);
  assert.deepEqual(lineProblem(variantGone, [nestea]), { text: 'Nestea: s’ha esgotat', fix: { kind: 'edit' } }, '«Canvia» to another Refresc');

  // comandes counted 7 left (the menu says nothing above 5): the refusal points at the line itself.
  const refrescPlenty: MenuEntry = { ...refrescN, variants: refrescN.variants.map(({ remaining: _r, ...v }) => v) };
  const plenty = reconcileCart(cart, menuOf(refrescPlenty, combinatN(false)), CARDS).lines;
  assert.equal(plenty[1]?.issue, null);
  assert.deepEqual(refusedLine({ kind: 'optionSoldOut', menuEntryId: combinat.id, optionId: 'opt_nestea', remaining: 2 }, plenty), {
    lineId: 'c',
    problem: { text: 'Nestea: en queden 2', fix: { kind: 'keep', quantity: 2 } },
  });
  const withNestea = reconcileCart([nestea], menuOf(refrescPlenty), CARDS).lines;
  assert.deepEqual(refusedLine({ kind: 'soldOut', menuEntryId: refresc.id, variantId: 'var_nestea', remaining: 0 }, withNestea), {
    lineId: 'r',
    problem: { text: 'Nestea: s’ha esgotat', fix: { kind: 'edit' } },
  });
  assert.equal(refusedLine({ kind: 'priceChanged', totalCents: 1, lines: [] }, withNestea), null);
});

test('the payment\u2019s trouble in «Com pagues?»: Stripe that didn\u2019t load while paying now, else the last failure', () => {
  assert.equal(payTroubleText('failed', null), 'No s\u2019ha pogut carregar el pagament.');
  assert.equal(payTroubleText('failed', { kind: 'declined' }), 'No s\u2019ha pogut carregar el pagament.', 'loading again comes first');
  assert.equal(payTroubleText('ready', { kind: 'declined' }), 'La targeta no ha passat. Prova\u2019n una altra.');
  assert.equal(payTroubleText('off', { kind: 'stripe', message: 'Tarjeta inválida' }), 'Tarjeta inválida');
  assert.equal(payTroubleText('off', null), null, 'paying at handover: Stripe isn\u2019t wanted, nothing to say');
  assert.equal(payTroubleText('loading', null), null);
  assert.equal(payTroubleText('ready', null), null);
});

// ---- paying on Redsys (P6; UX.md § 4.5, § 7.5) -------------------------------------------------------------------
const BANK: Parameters<typeof bankActions>[0] = {
  phase: { kind: 'idle' },
  placing: null,
  online: true,
  block: null,
  menuReady: true,
  orderable: true,
  cardIssue: false,
  payment: 'payNow',
  handoverReady: true,
  waitS: 0,
  bizum: true,
  again: null,
  totalCents: 1250,
};
const unpaidPhase = { kind: 'unpaid', orderId: 'ord_7', amountCents: 1250, failure: null } as const;

test("the bank's buttons: Bizum over the card, or the one to the bank's page, each saying where it is paid", () => {
  const card = { kind: 'go', label: 'Pagar amb targeta', sub: null };
  assert.deepEqual(bankActions(BANK), { primary: { kind: 'go', label: 'Pagar 12,50\u00a0€ amb Bizum', sub: null }, card, line: O.bankWhere });
  assert.deepEqual(bankActions({ ...BANK, bizum: false }), { primary: { kind: 'go', label: 'Demana i paga 12,50\u00a0€', sub: null }, card: null, line: O.bankWhereAll });
  assert.deepEqual(bankActions({ ...BANK, bizum: false, phase: unpaidPhase }).primary, { kind: 'go', label: 'Paga · 12,50\u00a0€', sub: null });
  assert.deepEqual(bankActions({ ...BANK, phase: unpaidPhase, again: 'retry' }).primary, { kind: 'go', label: O.bizumRetry, sub: 'Pagar 12,50\u00a0€ amb Bizum' }, 'the amount stays');
  assert.deepEqual(bankActions({ ...BANK, phase: unpaidPhase, again: 'resend' }).primary, { kind: 'go', label: O.bizumResend, sub: 'Pagar 12,50\u00a0€ amb Bizum' });
  assert.deepEqual(bankActions({ ...BANK, payment: 'atHandover' }), { primary: { kind: 'go', label: 'Demana · 12,50\u00a0€', sub: O.orderLaterSub }, card: null, line: null }, '«En rebre-ho» as ever');
});

test("the bank's buttons can't order: both refuse the same way, the card's in its own words; busy, the one tapped says it", () => {
  const nowhere = bankActions({ ...BANK, handoverReady: false });
  assert.deepEqual(nowhere.primary, { kind: 'blocked', label: O.placeNeeded, sub: 'Pagar 12,50\u00a0€ amb Bizum', missing: 'place' });
  assert.deepEqual(nowhere.card, { kind: 'blocked', label: O.bankCard, sub: null, missing: 'place' });
  assert.equal(bankActions({ ...BANK, online: false }).primary.kind, 'blocked');
  const sending = bankActions({ ...BANK, phase: { kind: 'working', via: 'bizum', step: 'sending' } });
  assert.deepEqual([sending.primary, sending.card?.kind], [{ kind: 'busy', label: O.sending }, 'go']);
  const opening = bankActions({ ...BANK, phase: { kind: 'working', via: 'bank', step: 'leaving' } });
  assert.deepEqual([opening.primary.kind, opening.card], ['go', { kind: 'busy', label: O.bankOpening }]);
  assert.deepEqual(bankActions({ ...BANK, bizum: false, phase: { kind: 'working', via: 'bank', step: 'leaving' } }).primary, { kind: 'busy', label: O.bankOpening });
  assert.deepEqual(bankActions({ ...BANK, placing: 'reconnecting', phase: { kind: 'working', via: 'bizum', step: 'sending' } }).primary, { kind: 'busy', label: O.reconnecting });
  assert.deepEqual(bankActions({ ...BANK, phase: { kind: 'done', orderId: 'ord_7', paid: false } }).primary, { kind: 'done', label: O.sent });
});

test("«Com pagues?» by who takes the payments: the bank pays now too; `providerChanged` is no refusal to show", () => {
  assert.equal(payOptions(EVENT, [], 500, undefined, { kind: 'bank', bizum: true }).now, true);
  assert.equal(payOptions(withStripe, [], 500, undefined, { kind: 'none' }).now, false);
  assert.equal(payOptions(EVENT, [], 40, undefined, { kind: 'bank', bizum: false }).nowMinimumCents, 50);
  const changed = { kind: 'providerChanged', reason: 'switched' } as const;
  const shown = refusalView(changed, { entry: () => '', variant: () => '', option: () => '' });
  assert.deepEqual([shown.notice, shown.shake], [null, false]);
  assert.equal(refusedLine(changed, []), null);
});
