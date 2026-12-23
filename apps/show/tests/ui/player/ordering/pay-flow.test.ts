// Paying one order (apps/player/ordering/pay/flow.svelte.ts; UX.md § 3.1, § 3.5, § 7) with the real store over a fake
// comandes client and a fake Stripe.js (Node's module hooks hand the flow a fake `@stripe/stripe-js/pure`): the card
// form places the order and confirms it; a declined card keeps the order, and the retry pays that same order through
// `createOnlinePayment`, never placing a second one; a wallet's sheet fails with `paymentFailed` when comandes refuses
// the order; each wallet's own element says whether it works here; paying at handover places it with no payment; the
// store is busy while anything is on its way.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { registerSvelteModules } from '../../support/svelte-modules.ts';
import { CONFIG, EVENT, MENU, MemoryStore, TABLES, TOKEN, awaitingWith, bankTry, cervesa, fakeClient, offline, ok, order, problem } from './fixtures.ts';

/** What the fake Stripe.js does, test by test. */
interface StripeScript {
  confirms: { clientSecret: string; amount: unknown; captureMethod: unknown; paymentMethodConfiguration: unknown; fonts: string[] }[];
  results: { error?: { type: string; code?: string }; paymentIntent?: { status: string } }[];
  submitError: { type: string } | null;
  handlers: Map<string, (event: unknown) => void>;
  /** Each element's life, as Stripe.js keeps it: 'mounted', 'unmounted' or 'destroyed', by its type (a wallet's: its wallet). */
  lives: { type: string; state: string }[];
  /** Each Elements group's amount updates, in the order the groups were made. */
  updates: unknown[][];
}
const script: StripeScript = { confirms: [], results: [], submitError: null, handlers: new Map(), lives: [], updates: [] };
(globalThis as Record<string, unknown>)['__gStripe'] = script;

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === '@stripe/stripe-js/pure') return { url: 'g-fake:stripe', shortCircuit: true };
    // Vite's `?url` imports (pay/stripe-fonts.ts): the file's name, as the build serves it.
    if (specifier.endsWith('.woff2?url')) return { url: `g-fake:url:${specifier.slice(specifier.lastIndexOf('/') + 1, -'?url'.length)}`, shortCircuit: true };
    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    if (url.startsWith('g-fake:url:')) return { format: 'module', source: `export default ${JSON.stringify(`/assets/${url.slice('g-fake:url:'.length)}`)};`, shortCircuit: true };
    if (url !== 'g-fake:stripe') return nextLoad(url, context);
    const source = `
      const s = globalThis.__gStripe;
      export function loadStripe() {
        return Promise.resolve({
          elements(options) {
            const group = { options: { ...options } };
            const updates = [];
            s.updates.push(updates);
            return {
              create(kind, elementOptions) {
                // A wallet's element is named after the one wallet it shows: «expressCheckout.applePay».
                const wallets = elementOptions?.paymentMethods ?? {};
                const type = kind === 'expressCheckout' ? kind + '.' + Object.keys(wallets).find((name) => wallets[name] === 'always') : kind;
                // As Stripe.js: any use of a destroyed element throws, its unmount and destroy included.
                const life = { type, state: 'created' };
                s.lives.push(life);
                const alive = () => {
                  if (life.state === 'destroyed') throw new Error('IntegrationError: This Element has already been destroyed. Please create a new one.');
                };
                return {
                  on(name, fn) { s.handlers.set(type + ':' + name, fn); return this; },
                  mount() { alive(); life.state = 'mounted'; },
                  unmount() { alive(); life.state = 'unmounted'; },
                  destroy() { alive(); life.state = 'destroyed'; },
                };
              },
              update(next) { updates.push(next.amount); Object.assign(group.options, next); },
              submit: async () => (s.submitError === null ? {} : { error: s.submitError }),
              group,
            };
          },
          async confirmPayment({ elements, clientSecret }) {
            const { amount, captureMethod, paymentMethodConfiguration, fonts } = elements.group.options;
            s.confirms.push({ clientSecret, amount, captureMethod, paymentMethodConfiguration, fonts: fonts.map((font) => font.family + ' ' + font.weight + ' ' + font.src) });
            return s.results.shift() ?? { paymentIntent: { status: 'succeeded' } };
          },
        });
      }`;
    return { format: 'module', source, shortCircuit: true };
  },
});
registerSvelteModules();
// The flow reads the design system's tokens from the page and the connection from the navigator.
Object.assign(globalThis, {
  location: new URL('https://quina.barrakudesbegur.org/26/'),
  document: { documentElement: {}, addEventListener: () => {}, removeEventListener: () => {} },
  getComputedStyle: () => ({ getPropertyValue: () => '' }),
  addEventListener: () => {},
  removeEventListener: () => {},
  requestAnimationFrame: (run: () => void) => setTimeout(run, 0),
  // 3-D Secure's browser data, for a payment with the card the bank keeps.
  screen: { colorDepth: 24, width: 390, height: 844 },
});

const { OrderingStore } = await import('../../../../../player/ordering/model.svelte.ts');
const { PayFlow, BANK_OPEN_MS, DONE_HOLD_MS, WALLET_WAIT_MS } = await import('../../../../../player/ordering/pay/flow.svelte.ts');

const STRIPE = { publishableKey: 'pk_test_abc', livemode: false, captureMethod: 'automatic_async' as const, paymentMethodConfiguration: 'pmc_1Test' };
const beer = { menuEntryId: cervesa.id, variantId: 'var_cervesa', optionIds: [] };
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function setup(answers: Parameters<typeof fakeClient>[0], storage = new MemoryStore()) {
  script.confirms = [];
  script.results = [];
  script.submitError = null;
  script.handlers.clear();
  script.lives = [];
  script.updates = [];
  const fake = fakeClient({ getEvent: ok({ ...EVENT, stripe: STRIPE }), getMenu: ok(MENU), listTables: ok(TABLES), listOrders: ok({ items: [] }), ...answers });
  let id = 0;
  const store = new OrderingStore({
    config: CONFIG,
    client: fake.client,
    storage,
    cookies: null,
    destination: { destination: null, set: () => {} },
    newId: () => `id-${String(++id)}`,
    sleep: async () => {},
  });
  const cues: string[] = [];
  const done: { orderId: string; paid: boolean }[] = [];
  const refused: string[] = [];
  const left: string[] = [];
  const host = { cue: (cue: string) => cues.push(cue), soundsOn: true, toggleSounds: () => {}, reducedMotion: true, openInstall: () => {}, openCardScan: () => {}, quietWindows: () => [] };
  const make = (initial: ConstructorParameters<typeof PayFlow>[0]['initial'] = { kind: 'idle' }) =>
    new PayFlow({
      store,
      host,
      place: () => ({ handover: { kind: 'pickup' }, paymentChoice: 'payNow', customerName: 'Laia' }),
      amount: () => store.cartView.totalCents,
      walletLines: () => [{ name: '2 × Cervesa', amount: 500 }],
      initial,
      onDone: (orderId, paid) => done.push({ orderId, paid }),
      onRefused: (refusal) => refused.push(refusal.kind),
      pageHref: () => 'https://quina.barrakudesbegur.org/26/?order=ord_0#x',
      leave: (url) => left.push(url),
    });
  return { store, fake, cues, done, refused, left, make };
}

const awaiting = order({ id: 'ord_7', status: 'awaitingPayment', paymentChoice: 'payNow', number: undefined, placedAt: undefined, customerId: 'cus_1' });
const payment = (secret: string) => ({ paymentId: `pay_${secret}`, clientSecret: `pi_${secret}_secret_x`, amountCents: 500, currency: 'eur' as const });

test('the card form: the order placed paying now, then confirmed with its client secret; «Pagada ✓», the paid cue, the order page', async () => {
  const s = setup({ createOrder: ok({ order: awaiting, customer: { customerId: 'cus_1', token: TOKEN }, payment: payment('a') }) });
  await s.store.refresh();
  s.store.add(beer, 2);
  const flow = s.make();
  await flow.load(s.store.event);
  assert.equal(flow.stripeState, 'ready');
  const paying = flow.payWithCard();
  assert.equal(s.store.busy, true, 'the app never reloads mid-payment');
  await paying;
  const [created] = s.fake.named('createOrder');
  assert.equal((created?.params['order'] as { paymentChoice: string }).paymentChoice, 'payNow');
  assert.deepEqual(script.confirms, [
    {
      clientSecret: 'pi_a_secret_x',
      amount: 500,
      captureMethod: 'automatic_async',
      paymentMethodConfiguration: 'pmc_1Test',
      fonts: ['700', '800', '900'].map((weight) => `Nunito ${weight} url(https://quina.barrakudesbegur.org/assets/nunito-latin-${weight}-normal.woff2) format('woff2')`),
    },
  ]);
  assert.deepEqual(flow.phase, { kind: 'done', orderId: 'ord_7', paid: true });
  assert.equal(s.store.paidHere.has('ord_7'), true, '«Pagada ✓» before comandes says it');
  assert.deepEqual(s.cues, ['paid']);
  await sleep(DONE_HOLD_MS + 50);
  assert.deepEqual(s.done, [{ orderId: 'ord_7', paid: true }]);
  assert.equal(s.store.busy, false);
});

test('a declined card keeps the order; «Torna-ho a provar» pays that same order (createOnlinePayment), never a second one', async () => {
  const s = setup({
    createOrder: ok({ order: awaiting, customer: { customerId: 'cus_1', token: TOKEN }, payment: payment('a') }),
    createOnlinePayment: ok(payment('b')),
  });
  await s.store.refresh();
  s.store.add(beer, 2);
  const flow = s.make();
  await flow.load(s.store.event);
  script.results.push({ error: { type: 'card_error', code: 'card_declined' } });
  await flow.payWithCard();
  assert.deepEqual(flow.phase, { kind: 'unpaid', orderId: 'ord_7', amountCents: 500, failure: { kind: 'declined' } });
  assert.equal(flow.refusals, 1, 'the button shakes');
  assert.equal(s.store.busy, false);
  await flow.payWithCard();
  assert.equal(s.fake.named('createOrder').length, 1, 'one order');
  const [again] = s.fake.named('createOnlinePayment');
  assert.equal(again?.params['orderId'], 'ord_7');
  assert.equal(script.confirms[1]?.clientSecret, 'pi_b_secret_x', 'a fresh client secret for what it owes');
  assert.deepEqual(flow.phase, { kind: 'done', orderId: 'ord_7', paid: true });
  await sleep(DONE_HOLD_MS + 50);
});

test('3-D Secure abandoned: «No s’ha completat el pagament», and the order waits to be paid', async () => {
  const s = setup({ createOrder: ok({ order: awaiting, customer: { customerId: 'cus_1', token: TOKEN }, payment: payment('a') }) });
  await s.store.refresh();
  s.store.add(beer, 2);
  const flow = s.make();
  await flow.load(s.store.event);
  script.results.push({ error: { type: 'invalid_request_error', code: 'payment_intent_authentication_failure' } });
  await flow.payWithCard();
  assert.deepEqual(flow.failure, { kind: 'notDone' });
});

test('the card form not filled in: nothing is placed (Stripe shows what’s missing)', async () => {
  const s = setup({});
  await s.store.refresh();
  s.store.add(beer, 2);
  const flow = s.make();
  await flow.load(s.store.event);
  script.submitError = { type: 'validation_error' };
  await flow.payWithCard();
  assert.equal(s.fake.named('createOrder').length, 0);
  assert.deepEqual(flow.phase, { kind: 'idle' });
});

test("a wallet: the sheet opens at once with the lines; comandes's refusal closes it with paymentFailed and shows why", async () => {
  const s = setup({ createOrder: problem('priceChanged', { totalCents: 600, expectedTotalCents: 500 }) });
  await s.store.refresh();
  s.store.add(beer, 2);
  const flow = s.make();
  await flow.load(s.store.event);
  let resolved: unknown = null;
  script.handlers.get('expressCheckout.applePay:click')?.({ resolve: (details: unknown) => (resolved = details), reject: () => {} });
  assert.deepEqual(resolved, { lineItems: [{ name: '2 × Cervesa', amount: 500 }] }, 'no network before the sheet');
  let failed = 0;
  script.handlers.get('expressCheckout.applePay:confirm')?.({ paymentFailed: () => (failed += 1) });
  await sleep(10);
  assert.equal(failed, 1);
  assert.deepEqual(s.refused, ['priceChanged']);
  assert.deepEqual(flow.phase, { kind: 'idle' });
  assert.equal(script.confirms.length, 0, 'nothing confirmed, nothing charged');
});

test('paying at handover: placed, nothing to confirm, then the order page', async () => {
  const placed = order({ id: 'ord_8', number: 24, status: 'placed', paymentChoice: 'atHandover' });
  const s = setup({ createOrder: ok({ order: placed, customer: { customerId: 'cus_1', token: TOKEN } }) });
  await s.store.refresh();
  s.store.add(beer, 2);
  const flow = s.make();
  await flow.placeLater({ handover: { kind: 'pickup' }, paymentChoice: 'atHandover', customerName: null });
  assert.deepEqual(flow.phase, { kind: 'done', orderId: 'ord_8', paid: false });
  assert.deepEqual(s.cues, [], 'the number’s landing plays `placed` (the Order page)');
  await sleep(DONE_HOLD_MS + 50);
  assert.deepEqual(s.done, [{ orderId: 'ord_8', paid: false }]);
});

test('an order awaiting payment (the Order page): its payment asked for, then confirmed', async () => {
  const kept = new MemoryStore();
  kept.setItem('quina.ordering.v1', JSON.stringify({ v: 1, events: { evt_1: { customer: { token: TOKEN, customerId: 'cus_1' }, cart: [], usedAtMs: 1 } } }));
  const s = setup({ createOnlinePayment: ok(payment('c')), listOrders: ok({ items: [awaiting] }) }, kept);
  const flow = s.make({ kind: 'unpaid', orderId: 'ord_7', amountCents: 500, failure: null });
  await s.store.refresh();
  await flow.load(s.store.event);
  await flow.payWithCard();
  assert.equal(s.fake.named('createOrder').length, 0);
  assert.equal(script.confirms[0]?.clientSecret, 'pi_c_secret_x');
  assert.deepEqual(flow.phase, { kind: 'done', orderId: 'ord_7', paid: true });
  await sleep(DONE_HOLD_MS + 50);
});

test('the elements go once, whichever teardown comes first: the flow’s own (an expired order’s page) or the slot’s', async () => {
  const slot = {} as HTMLElement;
  const states = () => script.lives.map((life) => `${life.type}:${life.state}`);
  // The page goes: the flow's cleanup runs before its slots' (Svelte tears an effect's children down in order).
  const a = setup({});
  await a.store.refresh();
  const first = a.make({ kind: 'unpaid', orderId: 'ord_7', amountCents: 500, failure: null });
  const stop = first.start();
  await first.load(a.store.event);
  const unmountCard = first.attachCard(slot);
  const unmountWallet = first.walletSlots.applePay(slot);
  const unmountOther = first.walletSlots.googlePay(slot);
  assert.deepEqual(states(), ['expressCheckout.applePay:mounted', 'expressCheckout.googlePay:mounted', 'payment:mounted']);
  stop();
  assert.deepEqual(states(), ['expressCheckout.applePay:destroyed', 'expressCheckout.googlePay:destroyed', 'payment:destroyed']);
  assert.doesNotThrow(() => {
    unmountCard?.();
    unmountWallet?.();
    unmountOther?.();
    stop();
  }, 'a destroyed element is left alone');

  // The slot goes first (the card form closed): unmounted, then destroyed with the flow.
  const b = setup({});
  await b.store.refresh();
  const second = b.make();
  const stopB = second.start();
  await second.load(b.store.event);
  second.attachCard(slot)?.();
  assert.deepEqual(states(), ['expressCheckout.applePay:created', 'expressCheckout.googlePay:created', 'payment:unmounted']);
  stopB();
  assert.deepEqual(states(), ['expressCheckout.applePay:destroyed', 'expressCheckout.googlePay:destroyed', 'payment:destroyed']);

  // Stripe destroyed one by itself (it couldn't load: a bad key, no network): its slot's teardown and the flow's still
  // never throw.
  const c = setup({});
  await c.store.refresh();
  const third = c.make();
  const stopC = third.start();
  await third.load(c.store.event);
  const unmountC = third.attachCard(slot);
  const card = script.lives.find((life) => life.type === 'payment');
  assert.ok(card !== undefined);
  card.state = 'destroyed';
  assert.doesNotThrow(() => {
    unmountC?.();
    stopC();
  });
});

test("each wallet's own element says whether it works here; one that never answers counts as not; the amount reaches every group", async (context) => {
  const s = setup({});
  await s.store.refresh();
  s.store.add(beer, 2);
  const flow = s.make();
  const stop = flow.start();
  await flow.load(s.store.event);
  assert.deepEqual(flow.wallets, { applePay: 'unknown', googlePay: 'unknown' });
  const slot = {} as HTMLElement;
  flow.walletSlots.applePay(slot);
  flow.walletSlots.googlePay(slot);
  // An iPhone: Apple Pay's element reports Apple Pay; Google Pay's reports nothing.
  script.handlers.get('expressCheckout.applePay:availablepaymentmethodschange')?.({ paymentMethods: { applePay: { available: true } } });
  assert.deepEqual(flow.wallets, { applePay: 'yes', googlePay: 'unknown' });
  script.handlers.get('expressCheckout.googlePay:availablepaymentmethodschange')?.({ paymentMethods: undefined });
  assert.deepEqual(flow.wallets, { applePay: 'yes', googlePay: 'no' });
  // A load error is a no too.
  script.handlers.get('expressCheckout.applePay:loaderror')?.({});
  assert.deepEqual(flow.wallets, { applePay: 'no', googlePay: 'no' });
  // The cart's total changes: every group's amount follows (each wallet's sheet and the card form show the page's).
  s.store.add(beer, 1);
  flow.syncAmount();
  assert.deepEqual(script.updates, [[750], [750], [750]]);
  stop();

  // An element that never reports: after WALLET_WAIT_MS it counts as not working (the list drops its still card).
  const t = setup({});
  await t.store.refresh();
  const quiet = t.make();
  const stopQuiet = quiet.start();
  await quiet.load(t.store.event);
  context.mock.timers.enable({ apis: ['setTimeout'] });
  quiet.walletSlots.googlePay(slot);
  context.mock.timers.tick(WALLET_WAIT_MS - 1);
  assert.deepEqual(quiet.wallets, { applePay: 'unknown', googlePay: 'unknown' });
  context.mock.timers.tick(1);
  assert.deepEqual(quiet.wallets, { applePay: 'unknown', googlePay: 'no' });
  stopQuiet();
  context.mock.timers.reset();
});

// ---- paying on Redsys (P6; UX.md § 7.5) --------------------------------------------------------------------------
const CUSTOMER = { customerId: 'cus_1', token: TOKEN };
const bankPage = (url: string) => ({ provider: 'redsys', paymentId: 'pay_1', url, amountCents: 500, currency: 'eur' });
const bizumSent = ok({ outcome: 'sent', paymentId: 'pay_2', amountCents: 500, currency: 'eur', expiresAt: '2026-12-27T21:04:00.000Z' });
const placedForBank = ok({ order: awaitingWith(bankTry('pay_1', 'pending')), customer: CUSTOMER, redirect: bankPage('https://bank.test/1') });

async function cart(answers: Parameters<typeof setup>[0]) {
  const s = setup(answers);
  await s.store.refresh();
  s.store.add(beer, 2);
  return { ...s, flow: s.make() };
}

test("the bank's page: the order placed for it, the veil, then its address; the browser's Back wakes the page with the order to pay", async () => {
  const s = await cart({ createOrder: placedForBank, getOrder: ok(awaitingWith(bankTry('pay_1', 'pending'))), createPaymentRedirect: ok(bankPage('https://bank.test/2')) });
  assert.equal(await s.flow.payOnBank(), null);
  assert.deepEqual(s.flow.leaving, { bizum: false, orderId: 'ord_7', amountCents: 500 });
  assert.equal(s.store.busy, true, 'never reloaded into an update on the way out');
  await sleep(5);
  assert.deepEqual(s.left, ['https://bank.test/1']);
  const sent = s.fake.named('createOrder')[0]?.params['order'] as { returnUrl: string };
  assert.equal(sent.returnUrl, 'https://quina.barrakudesbegur.org/26/', 'without a push’s order or the hash');
  s.flow.wake();
  assert.equal(s.flow.leaving, null);
  assert.deepEqual(s.flow.phase, { kind: 'unpaid', orderId: 'ord_7', amountCents: 500, failure: null });
  assert.equal(s.store.busy, false);
  await s.flow.payOnBank();
  await sleep(5);
  assert.equal(s.fake.named('createOrder').length, 1, 'one order, another try on it');
  assert.deepEqual(s.left, ['https://bank.test/1', 'https://bank.test/2']);
});

test('Bizum: the order placed, the request sent, «Enviada» ✓, then the order’s page; nothing is followed to the bank', async () => {
  const s = await cart({ createOrder: placedForBank, requestBizumPayment: bizumSent, getOrder: ok(awaitingWith(bankTry('pay_2', 'pending', { bizumRequest: true }))) });
  assert.equal((await s.flow.payWithBizum('+34700000000'))?.kind, 'wait');
  assert.deepEqual(s.flow.phase, { kind: 'done', orderId: 'ord_7', paid: false });
  await sleep(DONE_HOLD_MS + 50);
  assert.deepEqual(s.done, [{ orderId: 'ord_7', paid: false }]);
  assert.deepEqual([s.left, s.cues], [[], []], 'not paid yet: no cue');
});

test('Bizum answers with its page: the veil says Bizum; no Bizum there: the order waits and the next try pays it, with the card', async () => {
  const s = await cart({
    createOrder: placedForBank,
    requestBizumPayment: [ok({ outcome: 'notBizum' }), ok({ outcome: 'redirect', reason: 'noRequestToPay', redirect: bankPage('https://bank.test/bizum') })],
    createPaymentRedirect: ok(bankPage('https://bank.test/card')),
  });
  assert.deepEqual(await s.flow.payWithBizum('+34600000009'), { kind: 'notBizum' });
  assert.deepEqual(s.flow.phase, { kind: 'unpaid', orderId: 'ord_7', amountCents: 500, failure: null });
  assert.equal(s.flow.refusals, 0, 'said in the panel: nothing shakes');
  await s.flow.payWithBizum('+34600000003');
  assert.deepEqual(s.flow.leaving, { bizum: true, orderId: 'ord_7', amountCents: 500 });
  await sleep(5);
  s.flow.wake();
  await s.flow.payOnBank();
  await sleep(5);
  assert.deepEqual(s.left, ['https://bank.test/bizum', 'https://bank.test/card']);
  assert.equal(s.fake.named('createOrder').length, 1);
});

test('no answer from the bank: the order waits with the reason, the button shakes', async () => {
  const s = await cart({ createOrder: ok({ order: awaitingWith(), customer: CUSTOMER }), createPaymentRedirect: offline });
  assert.deepEqual(await s.flow.payOnBank(), { kind: 'notSent' });
  assert.deepEqual(s.flow.failure, { kind: 'notSent' });
  assert.equal(s.flow.refusals, 1);
  assert.equal(s.flow.leaving, null);
});

test('the bank can’t take it: the order already placed is paid with Stripe on this page, never a second one', async () => {
  const s = await cart({
    createOrder: placedForBank,
    requestBizumPayment: problem('paymentProviderChanged', { provider: 'stripe', reason: 'unavailable' }),
    createOnlinePayment: ok(payment('b')),
  });
  assert.deepEqual(await s.flow.payWithBizum('+34700000000'), { kind: 'providerChanged', reason: 'unavailable' });
  assert.equal(s.store.bankFallback, true);
  assert.equal(s.flow.refusals, 0, 'nothing failed');
  await s.flow.load(s.store.event);
  await s.flow.payWithCard();
  assert.equal(s.fake.named('createOrder').length, 1);
  assert.equal(s.fake.named('createOnlinePayment')[0]?.params['orderId'], 'ord_7');
  assert.deepEqual(s.flow.phase, { kind: 'done', orderId: 'ord_7', paid: true });
  assert.equal(s.store.bankFallback, false);
  await sleep(DONE_HOLD_MS + 50);
});

test('the bank refused as the order was placed: nothing to pay, the Cistella says it and nothing shakes', async () => {
  const s = await cart({ createOrder: problem('paymentProviderChanged', { provider: 'stripe', reason: 'switched' }) });
  assert.equal(await s.flow.payOnBank(), null);
  assert.deepEqual([s.flow.phase, s.refused, s.flow.refusals], [{ kind: 'idle' }, ['providerChanged'], 0]);
});

test('the event’s payments switched to the bank and back: Stripe’s elements are made again', async () => {
  const s = await cart({});
  await s.flow.load(s.store.event);
  assert.equal(s.flow.stripeState, 'ready');
  await s.flow.load(null);
  assert.equal(s.flow.stripeState, 'off');
  await s.flow.load(s.store.event);
  assert.equal(s.flow.stripeState, 'ready');
});

// ---- an order left unpaid, to pay at the handover instead -----------------------------------------------------------
const switchable = { createOrder: placedForBank, getOrder: ok(awaitingWith(bankTry('pay_1', 'pending'))) };
async function leftUnpaid(answers: Parameters<typeof fakeClient>[0]) {
  const s = await cart({ ...switchable, ...answers });
  await s.flow.payOnBank();
  s.flow.wake();
  return s;
}

test('back from the bank without paying, «Efectiu»: the same order goes to the bar with how it’s paid, «Enviada», then its page; a double tap sends it once', async () => {
  const placed = order({ id: 'ord_7', number: 24, version: 4, customerId: 'cus_1', paymentChoice: 'atHandover' });
  const s = await leftUnpaid({ payOrderAtHandover: ok(placed) });
  await Promise.all([s.flow.sendToBar({ method: 'cash', cashCents: 2000 }), s.flow.sendToBar({ method: 'cash', cashCents: 2000 })]);
  assert.equal(s.fake.named('payOrderAtHandover').length, 1);
  assert.deepEqual(s.fake.named('payOrderAtHandover')[0]?.params['handoverPayment'], { method: 'cash', cashCents: 2000 });
  assert.equal(s.fake.named('createOrder').length, 1);
  assert.deepEqual([s.flow.phase, s.flow.onPlaced, s.store.busy], [{ kind: 'done', orderId: 'ord_7', paid: false }, true, true]);
  assert.deepEqual(s.cues, [], 'the number’s landing plays `placed` (the Order page)');
  await sleep(DONE_HOLD_MS + 50);
  assert.deepEqual([s.done, s.store.busy], [[{ orderId: 'ord_7', paid: false }], false]);
});

test('paid meanwhile: «Pagada» and the paid moment, once', async () => {
  const money = { itemsCents: 500, giveAwayCents: 0, dueCents: 500, paidCents: 500, balanceCents: 0, refundedCents: 0, pendingCents: 0, vat: [] };
  const s = await leftUnpaid({ payOrderAtHandover: ok(order({ id: 'ord_7', number: 24, version: 4, customerId: 'cus_1', paymentState: 'paid', money })) });
  await s.flow.sendToBar({ method: 'card' });
  assert.deepEqual(s.flow.phase, { kind: 'done', orderId: 'ord_7', paid: true });
  assert.deepEqual(s.cues, ['paid']);
  await sleep(DONE_HOLD_MS + 50);
});

test('no answer, too many unpaid, or gone meanwhile: the order waits with the reason, and picking another way clears it', async () => {
  const s = await leftUnpaid({ payOrderAtHandover: [offline, offline, offline, problem('unpaidLimitReached'), problem('invalidTransition')] });
  s.store.setPayPick('cash');
  await s.flow.sendToBar({ method: 'cash' });
  assert.deepEqual([s.flow.failure, s.flow.refusals], [{ kind: 'notSent' }, 1], 'the same button tries again');
  s.flow.pickedAnother();
  assert.equal(s.flow.failure, null);
  await s.flow.sendToBar({ method: 'cash' });
  assert.deepEqual(s.flow.failure, { kind: 'unpaidLimit' });
  assert.ok(s.store.payPick !== 'cash' && s.store.payPick !== null, 'this one has to be paid now: the first way to pay now');
  await s.flow.sendToBar({ method: 'cash' });
  assert.deepEqual([s.flow.failure, s.flow.phase.kind], [null, 'unpaid'], 'the page follows the order as read again');
});

test('the bank’s page never opens: the veil goes by itself and says it, never a dead end', async (context) => {
  context.mock.timers.enable({ apis: ['setTimeout'] });
  const s = setup(switchable);
  await s.store.refresh();
  s.store.add(beer, 2);
  const flow = s.make();
  await flow.payOnBank();
  context.mock.timers.tick(BANK_OPEN_MS - 1);
  assert.notEqual(flow.leaving, null);
  context.mock.timers.tick(1);
  assert.equal(flow.leaving, null);
  assert.deepEqual([flow.failure, s.store.busy], [{ kind: 'bankNotOpened' }, false]);
});

// ---- the card the bank keeps (Redsys pay-by-reference, comandes 18 Dec) ------------------------------------------------
const KEPT_EVENT = { ...EVENT, stripe: STRIPE, redsys: { livemode: false, bizumRequest: true, savedCards: true } };
test('retrying a timed-out placement preserves the opt-in and key until the order is confirmed', async (context) => {
  context.mock.timers.enable({ apis: ['Date'], now: Date.now() });
  const s = await cart({
    getEvent: ok(KEPT_EVENT),
    createOrder: [() => { context.mock.timers.tick(61_000); return offline; }, placedForBank],
  });
  s.store.setSaveCard(true);
  await s.flow.payOnBank(s.store.saveCardTicked);
  assert.equal(s.store.saveCardTicked, true);
  await s.flow.payOnBank(s.store.saveCardTicked);
  const calls = s.fake.named('createOrder');
  assert.equal(calls.length, 2);
  assert.deepEqual(calls[0]?.params, calls[1]?.params);
  assert.equal(s.store.saveCardTicked, false);
  assert.equal(s.flow.leaving?.orderId, 'ord_7');
  s.flow.wake();
});

const KEPT = { brand: 'visa', last4: '1234', expiry: '2028-08' };
const keptAnswers = (pay: unknown, extra: Parameters<typeof fakeClient>[0] = {}) => ({
  getEvent: ok(KEPT_EVENT),
  createOrder: placedForBank,
  getSavedCard: ok({ card: KEPT }),
  getOrder: ok(awaitingWith(bankTry('pay_3', 'pending'))),
  paySavedCard: pay,
  ...extra,
});
/** A customer with a card kept: the token from an earlier visit, so the event's read brings the card. */
async function keptCart(answers: Parameters<typeof fakeClient>[0]) {
  const storage = new MemoryStore();
  const first = setup(answers, storage);
  await first.store.refresh();
  first.store.add(beer, 2);
  const placed = await first.store.placeOrder({ handover: { kind: 'pickup' }, paymentChoice: 'payNow', customerName: null }, { bank: { returnUrl: 'https://quina.barrakudesbegur.org/26/' } });
  assert.ok(placed.ok);
  await first.store.loadSavedCard();
  first.fake.calls.length = 0;
  return { ...first, flow: first.make() };
}

test('the card kept: the order placed for Redsys, its redirect not followed, then paid with the card from this browser; «Pagada ✓»', async () => {
  const s = await keptCart(keptAnswers(ok({ outcome: 'paid', paymentId: 'pay_3', amountCents: 500, currency: 'eur' })));
  assert.deepEqual(s.store.savedCard, KEPT);
  const next = await s.flow.payWithKeptCard();
  assert.deepEqual(next, { kind: 'paid' });
  assert.equal(s.fake.named('createOrder').length, 1, 'the cart’s order placed');
  const [paid] = s.fake.named('paySavedCard');
  assert.equal(paid?.params['orderId'], 'ord_7');
  assert.deepEqual(paid?.params['browser'], { language: navigator.language, colorDepth: 24, screenWidth: 390, screenHeight: 844, timeZoneOffset: new Date().getTimezoneOffset(), javaEnabled: false });
  assert.equal(paid?.params['returnUrl'], 'https://quina.barrakudesbegur.org/26/');
  assert.deepEqual(s.left, [], 'nothing followed to the bank');
  assert.deepEqual(s.flow.phase, { kind: 'done', orderId: 'ord_7', paid: true });
  assert.equal(s.store.paidHere.has('ord_7'), true);
  await sleep(DONE_HOLD_MS + 50);
  assert.deepEqual(s.cues, ['paid']);
});

test('the card kept, the bank wants 3-D Secure: its page behind the veil; pending: «Enviada», then the order waits as confirming, never charged twice', async () => {
  const confirm = await keptCart(keptAnswers(ok({ outcome: 'confirm', redirect: bankPage('https://bank.test/3ds') })));
  await confirm.flow.payWithKeptCard();
  assert.deepEqual(confirm.flow.leaving, { bizum: false, orderId: 'ord_7', amountCents: 500 });
  await sleep(5);
  assert.deepEqual(confirm.left, ['https://bank.test/3ds']);
  confirm.flow.wake();

  const pending = await keptCart(keptAnswers(ok({ outcome: 'pending', paymentId: 'pay_3', amountCents: 500, currency: 'eur' })));
  assert.deepEqual(await pending.flow.payWithKeptCard(), { kind: 'pending' });
  assert.deepEqual(pending.flow.phase, { kind: 'done', orderId: 'ord_7', paid: false });
  assert.equal(pending.store.bankReturns['ord_7']?.outcome, 'ok', 'the order page says «Confirmant el pagament…»');
  const order = pending.store.order('ord_7');
  assert.ok(order !== null);
  assert.deepEqual(pending.store.bankViewOf(order, Date.now()), { kind: 'confirming' });
  await sleep(DONE_HOLD_MS + 50);
  assert.deepEqual(pending.done, [{ orderId: 'ord_7', paid: false }]);
  assert.equal(pending.fake.named('paySavedCard').length, 1);
});

test('the card kept refused: the order waits with why, the button shakes, «Targeta» is the bank’s page now; forgotten: the card goes', async () => {
  const s = await keptCart(keptAnswers(ok({ outcome: 'refused', forgotten: false }), { createPaymentRedirect: ok(bankPage('https://bank.test/2')) }));
  assert.deepEqual(await s.flow.payWithKeptCard(), { kind: 'refused', forgotten: false });
  assert.deepEqual(s.flow.phase, { kind: 'unpaid', orderId: 'ord_7', amountCents: 500, failure: { kind: 'keptRefused' } });
  assert.equal(s.flow.refusals, 1);
  assert.deepEqual([s.store.savedCard, s.store.otherCard], [KEPT, true]);
  // The bank's page pays that same order.
  await s.flow.payOnBank();
  await sleep(5);
  assert.deepEqual(s.left, ['https://bank.test/2']);
  assert.equal(s.fake.named('createOrder').length, 1);

  const gone = await keptCart(keptAnswers(ok({ outcome: 'refused', forgotten: true })));
  await gone.flow.payWithKeptCard();
  assert.equal(gone.store.savedCard, null);
});

test('no card kept any more, or cards off: hidden, nothing shakes; no answer: the order waits with why', async () => {
  const none = await keptCart(keptAnswers(problem('notFound', {}, 404)));
  assert.deepEqual(await none.flow.payWithKeptCard(), { kind: 'noCard', off: false });
  assert.equal(none.store.savedCard, null);
  assert.deepEqual([none.flow.phase, none.flow.refusals], [{ kind: 'unpaid', orderId: 'ord_7', amountCents: 500, failure: null }, 0]);

  // Cards switched off meanwhile: the event is read again, and says so.
  const offEvent = { ...KEPT_EVENT, redsys: { ...KEPT_EVENT.redsys, savedCards: false } };
  const off = await keptCart(keptAnswers(problem('featureDisabled', { feature: 'savedCards' }, 503), { getEvent: [ok(KEPT_EVENT), ok(offEvent)] }));
  assert.deepEqual(await off.flow.payWithKeptCard(), { kind: 'noCard', off: true });
  await sleep(5);
  assert.equal(off.store.savedCard, null);
  assert.equal(off.store.event?.redsys?.savedCards, false);

  const lost = await keptCart(keptAnswers(offline));
  assert.deepEqual(await lost.flow.payWithKeptCard(), { kind: 'notSent' });
  assert.deepEqual(lost.flow.failure, { kind: 'notSent' });
  const keys = new Set(lost.fake.named('paySavedCard').map((call) => call.params['idempotencyKey']));
  assert.equal(keys.size, 1, 'one payment, one key, across the retries');
});

// ---- the card typed on this page (Redsys's frame, comandes ADR 0021) ---------------------------------------------
const TYPED_EVENT = { ...EVENT, stripe: STRIPE, redsys: { livemode: false, bizumRequest: true, savedCards: true, cardForm: true } };
const TYPED = { form: 'form_1', operationId: 'a998ca443f05c8ff' };
/** The box, as the flow sees it: what the frame gives, and what the flow asks of it afterwards. */
function box(...cards: (typeof TYPED | 'bank' | null)[]) {
  const asked: string[] = [];
  return {
    asked,
    typed: () => {
      asked.push('typed');
      return Promise.resolve(cards.length > 1 ? (cards.shift() ?? null) : (cards[0] ?? null));
    },
    renew: (why: string | null = null) => void asked.push(`renew:${why ?? ''}`),
    fail: () => void asked.push('fail'),
  };
}
const typedCart = (pay: unknown, extra: Parameters<typeof fakeClient>[0] = {}) =>
  cart({
    getEvent: ok(TYPED_EVENT),
    createOrder: placedForBank,
    getOrder: ok(awaitingWith(bankTry('pay_3', 'pending'))),
    createPaymentRedirect: ok(bankPage('https://bank.test/2')),
    payCardForm: pay,
    ...extra,
  });
const typedPaid = ok({ outcome: 'paid', paymentId: 'pay_3', amountCents: 500, currency: 'eur' });

test('a card typed here: the frame gives it first, then the order is placed and charged with it, on this page; «Pagada ✓»', async () => {
  const s = await typedCart(typedPaid);
  assert.deepEqual(await s.flow.payWithTypedCard(box(TYPED)), { kind: 'paid' });
  assert.equal(s.fake.named('createOrder').length, 1);
  const [paid] = s.fake.named('payCardForm');
  assert.deepEqual([paid?.params['orderId'], paid?.params['form'], paid?.params['operationId'], paid?.params['saveCard']], ['ord_7', 'form_1', 'a998ca443f05c8ff', undefined]);
  assert.equal(paid?.params['returnUrl'], 'https://quina.barrakudesbegur.org/26/');
  assert.deepEqual(s.left, []);
  assert.deepEqual(s.flow.phase, { kind: 'done', orderId: 'ord_7', paid: true });
  await sleep(DONE_HOLD_MS + 50);
  assert.deepEqual(s.cues, ['paid']);
});

test('a card with something wrong places nothing; a frame that can’t give it: the bank’s page, by itself', async () => {
  const s = await typedCart(typedPaid);
  assert.equal(await s.flow.payWithTypedCard(box(null)), null);
  assert.deepEqual([s.flow.phase, s.flow.refusals, s.store.busy], [{ kind: 'idle' }, 1, false]);
  assert.equal(s.fake.named('createOrder').length, 0);

  await s.flow.payWithTypedCard(box('bank'), true);
  assert.deepEqual(s.flow.leaving, { bizum: false, orderId: 'ord_7', amountCents: 500 });
  assert.equal((s.fake.named('createOrder')[0]?.params['order'] as { saveCard?: boolean }).saveCard, true);
  assert.equal(s.fake.named('payCardForm').length, 0);
  s.flow.wake();
});

test('a typed card refused, then another pays the same order; a form used up asks for the card again', async () => {
  const s = await typedCart([ok({ outcome: 'refused' }), problem('validation', { issues: [] }, 400), typedPaid]);
  const typed = box(TYPED);
  assert.deepEqual(await s.flow.payWithTypedCard(typed), { kind: 'refused' });
  assert.deepEqual(s.flow.phase, { kind: 'unpaid', orderId: 'ord_7', amountCents: 500, failure: { kind: 'declined' } });
  assert.deepEqual(await s.flow.payWithTypedCard(typed), { kind: 'again' });
  assert.deepEqual(s.flow.failure, null);
  assert.deepEqual(typed.asked, ['typed', 'renew:', 'typed', 'renew:Torna a escriure la targeta.']);
  assert.deepEqual(await s.flow.payWithTypedCard(typed), { kind: 'paid' });
  assert.equal(s.fake.named('createOrder').length, 1, 'never a second order');
});

test('a typed card the bank wants to check: its screen behind the veil; saveCard goes with the payment', async () => {
  const s = await typedCart(ok({ outcome: 'confirm', redirect: bankPage('https://bank.test/check') }));
  s.store.setSaveCard(true);
  await s.flow.payWithTypedCard(box(TYPED), s.store.saveCardTicked);
  assert.equal(s.fake.named('payCardForm')[0]?.params['saveCard'], true);
  assert.equal(s.store.saveCardTicked, false);
  assert.deepEqual(s.flow.leaving, { bizum: false, orderId: 'ord_7', amountCents: 500 });
  await sleep(5);
  assert.deepEqual(s.left, ['https://bank.test/check']);
  s.flow.wake();
});

test('a typed card’s lost answer is asked again with the same key; still charging, or another on its way: the order waits, never charged again', async () => {
  const s = await typedCart([offline, problem('idempotencyKeyInUse', {}, 409), ok({ outcome: 'pending', paymentId: 'pay_3', amountCents: 500, currency: 'eur' })]);
  assert.deepEqual(await s.flow.payWithTypedCard(box(TYPED)), { kind: 'pending' });
  const calls = s.fake.named('payCardForm');
  assert.equal(calls.length, 3);
  assert.equal(new Set(calls.map((call) => call.params['idempotencyKey'])).size, 1);
  assert.equal(s.store.bankReturns['ord_7']?.outcome, 'ok', 'the order page says «Confirmant el pagament…»');

  // Every answer lost: the order itself says a card is being charged for it.
  const charging = { ...bankTry('pay_3', 'pending'), confirming: true };
  const first = awaitingWith(charging);
  let reading = { ...first, version: first.version + 1 };
  const silent = await typedCart(offline, { getOrder: () => ok(reading) });
  assert.deepEqual(await silent.flow.payWithTypedCard(box(TYPED)), { kind: 'pending' });
  const order = silent.store.order('ord_7');
  assert.ok(order !== null);
  assert.deepEqual(silent.store.bankViewOf(order, Date.now() + 10 * 60_000), { kind: 'confirming' }, 'never «late» while comandes is still at it');
  // Let go without a word, by the clock and so in the same version: what the phone keeps about the charge goes with it.
  reading = { ...awaitingWith(bankTry('pay_3', 'pending')), version: reading.version };
  await silent.store.refreshOrder('ord_7');
  const after = silent.store.order('ord_7');
  assert.ok(after !== null);
  assert.equal(silent.store.bankReturns['ord_7']?.charge, true);
  assert.deepEqual(silent.store.bankViewOf(after, Date.now()), { kind: 'confirming' }, 'the charge was a moment ago');
  assert.equal(silent.store.bankViewOf(after, Date.now() + 10_000), null, 'it can be paid again');
  // It never got there: said, and to be tried again.
  const never = await typedCart(offline);
  assert.deepEqual(await never.flow.payWithTypedCard(box(TYPED)), { kind: 'notSent' });

  const other = await typedCart(problem('conflict', {}, 409));
  assert.deepEqual(await other.flow.payWithTypedCard(box(TYPED)), { kind: 'pending' });
  assert.deepEqual(other.flow.phase, { kind: 'done', orderId: 'ord_7', paid: false });
});

test('while a card is being charged for the order, no other way pays it: its page waits for that one', async () => {
  const conflict = problem('conflict', {}, 409);
  const charging = awaitingWith({ ...bankTry('pay_3', 'pending'), confirming: true });
  const s = await typedCart(typedPaid, { createPaymentRedirect: conflict, requestBizumPayment: conflict, createOnlinePayment: conflict, getOrder: ok(charging) });
  // The order placed, and left unpaid on the bank's page.
  await s.flow.payOnBank();
  s.flow.wake();
  for (const pay of [() => s.flow.payOnBank(), () => s.flow.payWithBizum('+34700000000')]) {
    assert.deepEqual(await pay(), { kind: 'charging' });
    assert.deepEqual(s.flow.phase, { kind: 'done', orderId: 'ord_7', paid: false });
    await sleep(DONE_HOLD_MS + 50);
    s.flow.phase = { kind: 'unpaid', orderId: 'ord_7', amountCents: 500, failure: null };
  }
  assert.deepEqual(await s.store.payOrder('ord_7'), { ok: false, refusal: 'charging' });
  assert.equal(s.fake.named('createOrder').length, 1);
});

test('what the order owes changed: nothing charged, the order read again, and another form for the card', async () => {
  const s = await typedCart(problem('amountChanged', {}, 409));
  const typed = box(TYPED);
  assert.deepEqual(await s.flow.payWithTypedCard(typed), { kind: 'changed' });
  assert.deepEqual(typed.asked, ['typed', 'renew:']);
  assert.equal(s.flow.failure, null);
  assert.ok(s.fake.named('getOrder').length > 0);
});

test('cards no longer typed here: the order placed goes on to the bank’s page, and the event is read again', async () => {
  const s = await typedCart(problem('featureDisabled', { feature: 'cardForm' }, 503));
  const typed = box(TYPED);
  await s.flow.payWithTypedCard(typed);
  assert.deepEqual(typed.asked, ['typed', 'fail']);
  assert.equal(s.fake.named('createOrder').length, 1);
  await sleep(5);
  assert.deepEqual(s.left, ['https://bank.test/2']);
  assert.ok(s.fake.named('getEvent').length > 1);
  s.flow.wake();
});

test('the card kept refused where cards are typed here: «Escriu-ne una altra», not the bank’s page', async () => {
  const s = await keptCart(keptAnswers(ok({ outcome: 'refused', forgotten: false }), { getEvent: ok(TYPED_EVENT) }));
  await s.flow.payWithKeptCard();
  assert.deepEqual(s.flow.failure, { kind: 'keptRefusedHere' });
  s.store.cardFrameRefused = true;
  await s.flow.payWithKeptCard();
  assert.deepEqual(s.flow.failure, { kind: 'keptRefused' });
});

test('«Recorda-la per a la propera»: saveCard with the order placed for the bank’s page, and with another try on it; never for Bizum', async () => {
  const s = await cart({ getEvent: ok(KEPT_EVENT), createOrder: placedForBank, createPaymentRedirect: ok(bankPage('https://bank.test/2')), requestBizumPayment: bizumSent });
  await s.flow.payOnBank(true);
  assert.equal((s.fake.named('createOrder')[0]?.params['order'] as { saveCard?: boolean }).saveCard, true);
  await sleep(5);
  s.flow.wake();
  await s.flow.payOnBank(true);
  assert.equal(s.fake.named('createPaymentRedirect')[0]?.params['saveCard'], true);
  s.flow.wake();
  await s.flow.payOnBank();
  assert.equal(s.fake.named('createPaymentRedirect')[1]?.params['saveCard'], undefined, 'unticked: not sent');

  const b = await cart({ getEvent: ok(KEPT_EVENT), createOrder: placedForBank, requestBizumPayment: bizumSent });
  await b.flow.payWithBizum('+34700000000');
  assert.equal((b.fake.named('createOrder')[0]?.params['order'] as { saveCard?: boolean }).saveCard, undefined);
  await sleep(DONE_HOLD_MS + 50);
});
