// The Cistella's pure logic (apps/player/ordering/logic/checkout.ts; UX.md § 3.4–§ 3.6, § 3.9, § 4.5, § 7): the
// handover and the way to pay shown chosen and what they send, the payment options (the card minimum, an order paid
// before it's prepared), an order left unpaid sent to the bar to pay at the handover, what the order button says, a refusal → what the Cistella shows, Stripe's answers →
// the next phase (a failed payment keeps the order, to pay that same one again), a line's problem and its fix, and the
// order a cart already placed and still has to pay. Amounts are Intl's: «7,50 €» with a no-break space.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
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
  payFirstNote,
  carriedOnNote,
  lineDetails,
  lineName,
  lineQuiet,
  lineGeneric,
  lineSub,
  lineProblem,
  minutesLeft,
  cardNeedsFix,
  bankLock,
  payAction,
  payTroubleText,
  payOptions,
  priceNotice,
  refusalView,
  refusedLine,
  returnUrl,
  unpaidOrderFor,
  waitingOrder,
  walletLines,
  type ActionInput,
  type PayAction,
  type PayPhase,
} from '../../../../../player/ordering/logic/checkout.ts';
import { reconcileCart, type CartLine } from '../../../../../player/ordering/logic/cart.ts';
import type { ComandesError, MenuEntry } from '../../../../../../packages/comandes/index.ts';
import { switchRefused, switchedTo } from '../../../../../player/ordering/logic/pay-later.ts';
import type { OrderRefusal } from '../../../../../player/ordering/logic/place.ts';
import { euro } from '../../../../../player/ordering/logic/money.ts';
import { O } from '../../../../../player/ordering/strings.ts';
import { EVENT, MENU, cartro, cervesa, combinat, menuOf, order, pizza, problem, refresc } from './fixtures.ts';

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

test('the payment options: «Ara» only with card payments on; «En rebre-ho» wherever the event takes it, for any order', () => {
  assert.deepEqual(payOptions(EVENT, 500), { now: false, nowMinimumCents: null, later: true }, 'no stripe: «Ara» hides');
  assert.deepEqual(payOptions(withStripe, 500), { now: true, nowMinimumCents: null, later: true });
  assert.equal(payOptions(withStripe, 50_000).later, true, 'its ceiling is comandes’s to say');
  assert.equal(payOptions({ ...withStripe, unpaidOrderLimits: { maxOpenOrders: 0, maxTotalCents: 0 } }, 500).later, false, 'the event takes no unpaid orders: hidden');
  assert.equal(payOptions(null, 500).later, false);
});

test('said before ordering when it’ll be collected before it’s prepared (comandes’s payFirst), never for only cards', () => {
  const at = (policy: unknown, totalCents: number, balances: number[] = [], onlyCards = false, whereTheyAre = true) =>
    payFirstNote({ payFirst: policy as never }, { totalCents, openUnpaidBalances: balances, onlyCards }, whereTheyAre);
  const above = { mode: 'above', aboveCents: 3000 };
  assert.equal(at(undefined, 9000), null, 'an older comandes says nothing');
  assert.equal(at(above, 3000), null);
  assert.equal(at(above, 3001), 'És una comanda gran: passem a cobrar-te i la preparem.');
  assert.equal(at(above, 3001, [], false, false), 'És una comanda gran: paga-la a la barra i la preparem.', 'an order left unpaid that doesn’t say where they are');
  assert.equal(at(above, 500, [2600]), 'Ja en tens per pagar: passem a cobrar-te i la preparem.', 'what this phone owes already counts');
  assert.equal(at({ mode: 'always', aboveCents: 3000 }, 100), 'Passem a cobrar-te i la preparem.');
  assert.equal(at({ mode: 'always', aboveCents: 3000 }, 1500, [], true), null, 'only bingo cards: nothing to prepare, never held');
  assert.equal(payFirstNote(null, { totalCents: 9000, openUnpaidBalances: [], onlyCards: false }, true), null);
});

test('the card minimum (amountTooLow): paying now off under 0,50\u00a0€, with its reason', () => {
  const low = payOptions(withStripe, 40);
  assert.equal(low.nowMinimumCents, 50);
  assert.equal(payOptions(withStripe, 50).nowMinimumCents, null);
  assert.equal(payOptions(withStripe, 0).nowMinimumCents, null, 'an empty cart says nothing');
  assert.equal(payOptions(withStripe, 80, { minimumCents: 100 }).nowMinimumCents, 100, "comandes's own minimum wins");
  const view = refusalView({ kind: 'amountTooLow', minimumCents: 50 }, NAMES);
  assert.equal(view.notice?.text, 'Amb el mòbil, mínim 0,50\u00a0€. Tria efectiu o datàfon.');
  assert.equal(view.minimumCents, 50);
});

test('no refusals yet: nothing more than the event says', () => {
  assert.deepEqual(NO_REFUSALS, { minimumCents: null });
});

const STRIPE_WAY = { kind: 'stripe' } as const;
const BIZUM_WAY = { kind: 'bank', bizum: true } as const;
const BANK_WAY = { kind: 'bank', bizum: false } as const;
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
  way: STRIPE_WAY,
  stripe: 'ready',
  method: 'card',
  totalCents: 750,
  page: 'cart',
  handover: 'delivery',
};

const EURO = euro(750);
const ORDER_PAY = 'Demanar i pagar';
/** Disabled: why (its label), and the action with its amount under it (`sub`). */
const blockedAs = (action: string, why: string, missing: 'place' | 'line' | 'pay' | null = null): PayAction => ({ kind: 'blocked', label: why, sub: action, missing });

test('the one button: its words follow «Com pagues?» (18 Dec), and why it can’t be tapped (prevention before the tap)', () => {
  assert.deepEqual(payAction(READY), { kind: 'go', label: ORDER_PAY, sub: `${EURO} amb targeta` });
  assert.deepEqual(payAction({ ...READY, method: 'applePay' }), { kind: 'wallet', wallet: 'applePay', amount: EURO }, 'Apple Pay picked: its own button, the amount beside it');
  assert.deepEqual(payAction({ ...READY, method: 'googlePay' }), { kind: 'wallet', wallet: 'googlePay', amount: EURO });
  assert.deepEqual(payAction({ ...READY, method: null }), { kind: 'busy', label: ORDER_PAY, sub: EURO }, 'busy while the wallets answer (no way picked yet)');
  assert.deepEqual(payAction({ ...READY, method: 'applePay', payment: 'atHandover' }), { kind: 'go', label: ORDER_PAY, sub: `${EURO} en rebre-la` }, '«Efectiu» or «Datàfon»: ours');
  assert.deepEqual(payAction({ ...READY, way: BIZUM_WAY, method: 'bizum', stripe: 'off' }), { kind: 'go', label: ORDER_PAY, sub: `${EURO} amb Bizum` });
  assert.deepEqual(payAction({ ...READY, way: BIZUM_WAY, method: 'card', stripe: 'off' }), { kind: 'go', label: ORDER_PAY, sub: `${EURO} amb targeta` });
  assert.deepEqual(payAction({ ...READY, way: BANK_WAY, method: 'card', stripe: 'off' }), { kind: 'go', label: ORDER_PAY, sub: EURO }, 'card or Bizum on the bank’s page');
  assert.deepEqual(payAction({ ...READY, way: { kind: 'none' }, method: null, stripe: 'off', payment: 'atHandover' }), { kind: 'go', label: ORDER_PAY, sub: `${EURO} en rebre-la` });
  assert.deepEqual(payAction({ ...READY, method: 'applePay', online: false }), blockedAs(EURO, 'Sense connexió'), 'offline: ours, saying why, not the wallet');
  assert.deepEqual(payAction({ ...READY, stripe: 'loading' }), { kind: 'busy', label: ORDER_PAY, sub: `${EURO} amb targeta` }, '§ 4.5: busy until Stripe is ready');
  assert.deepEqual(payAction({ ...READY, stripe: 'failed' }), { kind: 'reload', label: `Tornar-ho a provar · ${EURO}` });
  assert.deepEqual(payAction({ ...READY, online: false }), blockedAs(`${EURO} amb targeta`, 'Sense connexió'));
  assert.deepEqual(payAction({ ...READY, block: { kind: 'orderingPaused' } }), blockedAs(`${EURO} amb targeta`, 'Ara no es pot demanar'));
  assert.deepEqual(payAction({ ...READY, cardIssue: true, orderable: false }), blockedAs(`${EURO} amb targeta`, 'Treu el cartró per demanar', 'line'), 'a card line: a tap shows that line');
  assert.deepEqual(payAction({ ...READY, orderable: false }), blockedAs(`${EURO} amb targeta`, 'Ajusta la cistella', 'line'), 'a line to fix: a tap shows it');
  assert.deepEqual(payAction({ ...READY, menuReady: false, orderable: false }), blockedAs(`${EURO} amb targeta`, O.menuLoading));
  assert.deepEqual(payAction({ ...READY, handoverReady: false }), blockedAs(`${EURO} amb targeta`, 'Digues on ets', 'place'), 'the place is missing: a tap shows it');
  assert.deepEqual(payAction({ ...READY, handoverReady: false, payment: 'atHandover' }), blockedAs(`${EURO} en rebre-la`, 'Digues on ets', 'place'));
  assert.deepEqual(payAction({ ...READY, payment: 'atHandover', handover: 'pickup' }), { kind: 'go', label: ORDER_PAY, sub: `${EURO} en recollir-la` }, 'a pickup');
  assert.deepEqual(payAction({ ...READY, payment: null }), blockedAs(`${EURO} amb targeta`, 'Ara no es pot demanar'));
  // D632: a phone's first order, nothing picked: «Tria com pagues» with the amount, muted; a tap takes them to the cards.
  const unpicked: ActionInput = { ...READY, payment: null, method: null, unpicked: true };
  assert.deepEqual(payAction(unpicked), blockedAs(EURO, 'Tria com pagues', 'pay'), 'nothing picked yet: the cards first');
  assert.deepEqual(payAction({ ...unpicked, way: BIZUM_WAY, stripe: 'off' }), blockedAs(EURO, 'Tria com pagues', 'pay'), 'on the bank too');
  assert.deepEqual(payAction({ ...unpicked, handoverReady: false }), blockedAs(EURO, 'Digues on ets', 'place'), 'the place is said first');
  assert.deepEqual(payAction({ ...unpicked, orderable: false }), blockedAs(EURO, 'Ajusta la cistella', 'line'), 'a line to fix first');
  assert.deepEqual(payAction({ ...unpicked, online: false }), blockedAs(EURO, 'Sense connexió'));
  assert.deepEqual(payAction({ ...READY, waitS: 5 }), blockedAs(`${EURO} amb targeta`, 'Espera 5 s'), 'rateLimited counts down');
  assert.deepEqual(payAction({ ...READY, stripe: 'off' }), blockedAs(`${EURO} amb targeta`, 'Ara no es pot demanar'));
  assert.equal(bankLock(BIZUM_WAY, 'payNow'), true);
  assert.equal(bankLock(BIZUM_WAY, 'atHandover'), false);
  assert.equal(bankLock(STRIPE_WAY, 'payNow'), false);
});

test('the card the bank keeps: «… amb ···1234» on both pages, «Pagant» while it’s charged, the bank’s words while its 3-D Secure opens; never for Bizum', () => {
  const kept = { ...READY, way: BIZUM_WAY, method: 'card' as const, stripe: 'off' as const, kept: '···1234' };
  assert.deepEqual(payAction(kept), { kind: 'go', label: ORDER_PAY, sub: `${EURO} amb ···1234` });
  assert.deepEqual(payAction({ ...kept, page: 'order' }), { kind: 'go', label: `Pagar ${EURO}`, sub: 'amb ···1234' });
  assert.deepEqual(payAction({ ...kept, way: BANK_WAY, kept: 'la targeta desada' }), { kind: 'go', label: ORDER_PAY, sub: `${EURO} amb la targeta desada` });
  assert.deepEqual(payAction({ ...kept, method: 'bizum' }), { kind: 'go', label: ORDER_PAY, sub: `${EURO} amb Bizum` });
  assert.deepEqual(payAction({ ...kept, phase: { kind: 'working', via: 'kept', step: 'paying' } }), { kind: 'busy', label: O.paying });
  assert.deepEqual(payAction({ ...kept, phase: { kind: 'working', via: 'kept', step: 'leaving' } }), { kind: 'busy', label: O.bankOpening });
  const refused = payAction({ ...kept, kept: null, phase: { kind: 'unpaid', orderId: 'ord_1', amountCents: 1250, failure: { kind: 'keptRefused' } } });
  assert.equal(refused.kind === 'go' ? refused.label : null, O.bizumRetry, 'refused: «Tornar-ho a provar» on the bank’s page');
  assert.equal(failureText({ kind: 'keptRefused' }), O.keptRefused);
  assert.equal(cardNeedsFix({ kind: 'keptRefused' }), false, 'no field to fix: the bank’s page');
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
    case 'busy':
      return [action.label, action.sub ?? ''].join(' ');
    case 'reload':
    case 'done':
      return action.label;
    default:
      return action satisfies never;
  }
}

test('the order button always says the amount (the user, 4 Dec): every way to pay, every setting, on both pages, until the order is on its way', () => {
  const ways = [
    { way: STRIPE_WAY, methods: ['applePay', 'googlePay', 'card', null] },
    { way: BIZUM_WAY, methods: ['bizum', 'card'] },
    { way: BANK_WAY, methods: ['card'] },
  ] as const;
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
    { again: 'retry' },
    { again: 'resend' },
  ];
  let checked = 0;
  for (const { way, methods } of ways)
    for (const method of methods)
      for (const payment of payments)
        for (const phase of phases)
          for (const page of ['cart', 'order'] as const)
            for (const setting of settings) {
              const action = payAction({ ...READY, way, method, payment, phase, page, ...setting });
              const words = shown(action);
              assert.ok(words.includes(EURO), `${JSON.stringify({ way, method, payment, phase: phase.kind, page, setting })}: «${words}» has no amount`);
              checked += 1;
            }
  assert.equal(checked, 7 * 3 * 3 * 2 * 15);
});

test('the order button while working, done, and on an order left unpaid (its page, or the Cistella again)', () => {
  // Once the order is on its way (the tap made), «Pagant», «Enviant» and the done face need no amount (the user).
  assert.deepEqual(payAction({ ...READY, phase: { kind: 'working', via: 'card', step: 'sending' } }), { kind: 'busy', label: 'Pagant' });
  assert.deepEqual(payAction({ ...READY, phase: { kind: 'working', via: 'later', step: 'sending' } }), { kind: 'busy', label: 'Enviant' });
  assert.deepEqual(payAction({ ...READY, phase: { kind: 'working', via: 'bizum', step: 'sending' } }), { kind: 'busy', label: 'Enviant' });
  assert.deepEqual(payAction({ ...READY, phase: { kind: 'working', via: 'bank', step: 'leaving' } }), { kind: 'busy', label: O.bankOpening });
  assert.deepEqual(payAction({ ...READY, phase: { kind: 'working', via: 'card', step: 'sending' }, placing: 'reconnecting' }), { kind: 'busy', label: 'Reconnectant' });
  assert.deepEqual(payAction({ ...READY, phase: { kind: 'done', orderId: 'o', paid: true } }), { kind: 'done', label: 'Pagada' });
  assert.deepEqual(payAction({ ...READY, phase: { kind: 'done', orderId: 'o', paid: false } }), { kind: 'done', label: 'Enviada' });
  const failed: PayPhase = { kind: 'unpaid', orderId: 'o', amountCents: 300, failure: { kind: 'declined' } };
  const order = { ...READY, page: 'order' } as const;
  assert.deepEqual(payAction({ ...order, phase: failed, totalCents: 300 }), { kind: 'go', label: 'Tornar-ho a provar', sub: `${euro(300)} amb targeta` });
  assert.deepEqual(payAction({ ...order, phase: { ...failed, failure: null }, totalCents: 300 }), { kind: 'go', label: `Pagar ${euro(300)}`, sub: 'amb targeta' });
  assert.deepEqual(payAction({ ...READY, phase: { ...failed, failure: null }, totalCents: 300 }), { kind: 'go', label: 'Demanar i pagar', sub: `${euro(300)} amb targeta` }, 'the Cistella says it as ever');
  assert.deepEqual(payAction({ ...order, phase: failed, orderable: false }), { kind: 'go', label: 'Tornar-ho a provar', sub: `${EURO} amb targeta` }, 'the order is placed: the cart’s checks no longer apply');
  assert.deepEqual(payAction({ ...order, phase: failed, totalCents: 300, method: 'googlePay' }), { kind: 'wallet', wallet: 'googlePay', amount: euro(300) });
  assert.deepEqual(payAction({ ...order, phase: failed, totalCents: 300, online: false }), blockedAs(`${euro(300)} amb targeta`, 'Sense connexió'));
  const bizum = { ...order, way: BIZUM_WAY, method: 'bizum', stripe: 'off', phase: { ...failed, failure: null }, totalCents: 1250 } as const;
  assert.deepEqual(payAction({ ...bizum, again: 'resend' }), { kind: 'go', label: 'Tornar a enviar', sub: `${euro(1250)} amb Bizum` });
  assert.deepEqual(payAction({ ...bizum, again: 'retry' }), { kind: 'go', label: 'Tornar-ho a provar', sub: `${euro(1250)} amb Bizum` });
  assert.deepEqual(payAction({ ...bizum, again: 'retry', method: 'card' }), { kind: 'go', label: `Pagar ${euro(1250)}`, sub: 'amb targeta' }, 'another way: its own words');
  assert.deepEqual(payAction({ ...bizum, payment: 'atHandover' }), { kind: 'go', label: 'Pagar quan me la portin', sub: euro(1250) });
  assert.deepEqual(payAction({ ...bizum, payment: 'atHandover', block: { kind: 'orderingPaused' } }).kind, 'go', 'a paused bar still takes it');
  assert.equal(payAction({ ...bizum, block: { kind: 'eventNotOpen' } }).kind, 'blocked');
});

test('the card form needs the player’s eyes (the user, 4 Dec: "scroll to the wrong inputs"): its details, or the card refused', () => {
  for (const kind of ['validation', 'declined', 'funds', 'expired', 'cvc'] as const) assert.equal(cardNeedsFix({ kind }), true, kind);
  assert.equal(cardNeedsFix({ kind: 'stripe', message: 'Tu tarjeta no es válida.' }), true);
  for (const kind of ['notDone', 'notSent', 'bankNotOpened', 'closed', 'blocked', 'unpaidLimit', 'failed'] as const) assert.equal(cardNeedsFix({ kind }), false, kind);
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
  assert.equal(limit.notice?.text, 'Tens massa comandes per pagar. Paga aquesta ara.');
  assert.equal(limit.payNow, true);
  assert.equal(view({ kind: 'rateLimited', retryAfterS: 4.2 }).waitS, 5);
  assert.equal(view({ kind: 'invalid', lineIndex: 1 }).notice?.text, O.checkCart);
  assert.equal(view({ kind: 'blocked' }).notice?.text, 'No pots demanar des d’aquest mòbil. Parla amb la barra.');
  assert.equal(view({ kind: 'notSent' }).notice?.text, 'No s’ha pogut enviar. Torna-ho a provar.');
  assert.equal(view({ kind: 'failed' }).notice?.text, 'Alguna cosa ha fallat. Torna-ho a provar.');
  assert.equal(view({ kind: 'unknownTable' }).notice?.text, 'No trobem aquesta taula.');
  assert.equal(view({ kind: 'failed' }).shake, true, 'the button shakes, the thud, the buzz');
  assert.deepEqual(view({ kind: 'busy' }), { notice: null, payNow: false, minimumCents: null, waitS: 0, shake: false });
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
test("«Com pagues?» by who takes the payments: the bank pays now too; `providerChanged` is no refusal to show", () => {
  assert.equal(payOptions(EVENT, 500, undefined, { kind: 'bank', bizum: true }).now, true);
  assert.equal(payOptions(withStripe, 500, undefined, { kind: 'none' }).now, false);
  assert.equal(payOptions(EVENT, 40, undefined, { kind: 'bank', bizum: false }).nowMinimumCents, 50);
  const changed = { kind: 'providerChanged', reason: 'switched' } as const;
  const shown = refusalView(changed, { entry: () => '', variant: () => '', option: () => '' });
  assert.deepEqual([shown.notice, shown.shake], [null, false]);
  assert.equal(refusedLine(changed, []), null);
});

test('what comandes answers to the switch: placed, paid meanwhile, gone, or why it still waits', () => {
  assert.deepEqual(switchedTo({ status: 'placed', paymentState: 'unpaid' }), { kind: 'placed' });
  assert.deepEqual(switchedTo({ status: 'ready', paymentState: 'unpaid' }), { kind: 'placed' });
  assert.deepEqual(switchedTo({ status: 'placed', paymentState: 'paid' }), { kind: 'paid' });
  assert.deepEqual(switchedTo({ status: 'expired', paymentState: 'unpaid' }), { kind: 'changed' });
  const of = (code: string, extra = {}) => switchRefused((problem(code, extra) as unknown as { error: ComandesError }).error);
  assert.deepEqual(of('invalidTransition'), { kind: 'changed' });
  assert.deepEqual(of('notFound'), { kind: 'changed' });
  const why = (next: ReturnType<typeof switchRefused>) => (next.kind === 'refused' ? failureText(next.failure) : next.kind);
  assert.equal(why(of('eventNotOpen', { eventStatus: 'closed' })), 'La barra està tancada.');
  assert.equal(why(of('customerBlocked')), O.blocked);
  assert.equal(why(of('unpaidLimitReached')), 'Tens massa comandes per pagar. Paga aquesta ara.');
  assert.equal(why(of('internal')), O.failed);
  assert.equal(why(switchRefused({ kind: 'network', reason: 'offline' })), O.notSent);
});
