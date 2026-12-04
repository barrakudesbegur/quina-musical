// A stand-in for Stripe.js (js.stripe.com) for the ordering specs against tools/comandes-mock's fake payments, where the
// publishable key is `pk_test_mock` and no real PaymentIntent exists. It is served in place of Stripe's script by
// Playwright's routing (never in the app): `Stripe()`, `elements()` in the deferred mode, the Express Checkout Element
// (one per wallet, as the app makes them: a plain button when the test gives the phone that wallet, its
// `availablepaymentmethodschange` saying so, and its click → resolve → confirm events), the Payment Element
// (a plain card-number field), `submit()` and `confirmPayment()`. A payment's outcome follows Stripe's test cards:
// 4242 4242 4242 4242 pays (the mock's control API pays the order, as Stripe's webhook would), 4000 0000 0000 0002 is
// declined, 4000 0027 6000 3184 passes 3-D Secure (or fails it, with `window.__fakeStripe.threeDs = 'fail'`). The test
// drives it through `window.__fakeStripe`: `wallets` (the wallets this phone has: none, 'applePay', 'googlePay' or
// both), `walletCard` (the card a wallet pays with), `connection` ('lost': the confirm call is lost), and reads
// `confirms`, `walletFailures`, `lastSheet` and `mounts` (each wallet element's mounts: a pick never remounts one).
import type { Page } from '@playwright/test';

/** The script served as https://js.stripe.com/<train>/stripe.js; `mockBase` is the mock's origin (its control API). */
export function fakeStripeScript(mockBase: string): string {
  return `
(() => {
  const MOCK = ${JSON.stringify(mockBase)};
  const fake = (window.__fakeStripe ??= { wallets: [], walletCard: '4242424242424242', threeDs: 'pass', connection: 'ok', confirms: [], walletFailures: 0, groups: [] });
  fake.mounts ??= {};
  const intentOf = (secret) => secret.split('_secret_')[0];
  async function orderOf(intent) {
    const all = await (await fetch(MOCK + '/_mock/orders')).json();
    const list = Array.isArray(all) ? all : all.orders;
    return list.find((o) => o.payments.some((p) => p.stripePaymentIntentId === intent));
  }
  // As Stripe.js: any use of a destroyed element throws (so a teardown that unmounts one after it went is caught here).
  function lifecycle() {
    let destroyed = false;
    return {
      alive() { if (destroyed) throw new Error('IntegrationError: This Element has already been destroyed. Please create a new one.'); },
      destroy() { this.alive(); destroyed = true; },
    };
  }
  function emitter() {
    const handlers = {};
    return {
      on(type, fn) { (handlers[type] ??= []).push(fn); return this; },
      off(type) { delete handlers[type]; return this; },
      emit(type, event) { for (const fn of handlers[type] ?? []) fn(event); },
    };
  }
  function walletElement(group, options) {
    const ev = emitter();
    const life = lifecycle();
    // The one wallet this element shows (the app sets the others to 'never').
    const methods = options?.paymentMethods ?? {};
    const kind = ['applePay', 'googlePay'].find((name) => methods[name] !== 'never') ?? null;
    let node = null;
    const element = {
      ...ev,
      on: ev.on, emit: ev.emit,
      mount(target) {
        life.alive();
        node = typeof target === 'string' ? document.querySelector(target) : target;
        node.replaceChildren();
        fake.mounts[kind] = (fake.mounts[kind] ?? 0) + 1;
        const has = kind !== null && fake.wallets.includes(kind);
        if (has) {
          // A plain element, not a <button>: the real one is in Stripe's iframe, where the page's styles never reach.
          const button = document.createElement('div');
          button.setAttribute('role', 'button');
          // The words as the brand draws its button type in Spanish (the app's Stripe locale): « Pagar con … », or the mark alone.
          const type = options?.buttonType?.[kind] ?? 'plain';
          const brand = kind === 'applePay' ? 'Apple Pay' : 'Google Pay';
          button.textContent = (type === 'plain' ? brand : (type === 'check-out' || type === 'pay' ? 'Pagar con ' : type + ' · ') + brand) + ' (stand-in)';
          button.dataset.fakeWallet = kind;
          button.dataset.buttonType = type;
          button.style.cssText = 'width:100%;height:' + (options?.buttonHeight ?? 44) + 'px;border-radius:' + (group.options.appearance?.variables?.borderRadius ?? '4px') + ';background:#fff;color:#000;font:600 18px/1 system-ui;border:0;display:grid;place-items:center;cursor:pointer';
          button.onclick = () => {
            let opened = null;
            ev.emit('click', {
              elementType: 'expressCheckout',
              expressPaymentType: kind === 'applePay' ? 'apple_pay' : 'google_pay',
              resolve: (details) => { opened = details ?? {}; },
              reject: () => { opened = false; },
            });
            if (!opened) return;
            fake.lastSheet = opened;
            group.active = 'wallet';
            ev.emit('confirm', {
              elementType: 'expressCheckout',
              expressPaymentType: kind === 'applePay' ? 'apple_pay' : 'google_pay',
              paymentFailed: () => { fake.walletFailures += 1; },
            });
          };
          node.append(button);
        }
        // As Stripe.js: the methods it found (undefined: none), then ready.
        setTimeout(() => {
          ev.emit('availablepaymentmethodschange', { elementType: 'expressCheckout', paymentMethods: has ? { [kind]: { available: true } } : undefined });
          ev.emit('ready', { elementType: 'expressCheckout', availablePaymentMethods: has ? { [kind]: true } : undefined });
        }, 30);
      },
      unmount() { life.alive(); node?.replaceChildren(); node = null; },
      destroy() { life.destroy(); node?.replaceChildren(); node = null; },
      update() { life.alive(); },
    };
    return element;
  }
  function cardElement(group) {
    const ev = emitter();
    const life = lifecycle();
    let node = null;
    const element = {
      ...ev,
      on: ev.on, emit: ev.emit,
      mount(target) {
        life.alive();
        node = typeof target === 'string' ? document.querySelector(target) : target;
        const input = document.createElement('input');
        input.name = 'number';
        input.setAttribute('aria-label', 'Número de tarjeta');
        input.inputMode = 'numeric';
        input.value = group.cardNumber ?? '';
        input.oninput = () => { group.cardNumber = input.value.replace(/\\s/g, ''); };
        input.style.cssText = 'display:block;width:100%;box-sizing:border-box;height:48px;border:3px solid #17132b;border-radius:14px;background:#fff6e5;color:#17132b;font:700 17px system-ui;padding:0 12px';
        node.replaceChildren(input);
        setTimeout(() => ev.emit('ready', { elementType: 'payment' }), 10);
      },
      unmount() { life.alive(); node?.replaceChildren(); node = null; },
      destroy() { life.destroy(); node?.replaceChildren(); node = null; },
      update() { life.alive(); },
    };
    return element;
  }
  window.Stripe = function Stripe(key, options) {
    return {
      elements(options) {
        const group = { options: { ...options }, kinds: [], cardNumber: '', active: null };
        fake.groups.push(group);
        return {
          create(type, options) {
            group.kinds.push(type);
            return type === 'expressCheckout' ? walletElement(group, options) : cardElement(group);
          },
          update(next) { Object.assign(group.options, next); },
          async submit() {
            if (group.kinds.includes('payment') && group.active !== 'wallet' && (group.cardNumber ?? '').length < 12) {
              return { error: { type: 'validation_error', code: 'incomplete_number', message: 'El número de tu tarjeta está incompleto.' } };
            }
            return {};
          },
          __group: group,
        };
      },
      async confirmPayment({ elements, clientSecret, confirmParams, redirect }) {
        const group = elements.__group;
        const card = group.active === 'wallet' ? fake.walletCard : group.cardNumber;
        group.active = null;
        const intent = intentOf(clientSecret);
        fake.confirms.push({ intent, card, amount: group.options.amount, captureMethod: group.options.captureMethod, paymentMethodConfiguration: group.options.paymentMethodConfiguration, returnUrl: confirmParams?.return_url, redirect });
        if (fake.connection === 'lost') return { error: { type: 'api_connection_error', message: 'Network error' } };
        if (card === '4000000000000002') return { error: { type: 'card_error', code: 'card_declined', decline_code: 'generic_decline', message: 'Tu tarjeta ha sido rechazada.' } };
        if (card === '4000002760003184' && fake.threeDs === 'fail') {
          return { error: { type: 'invalid_request_error', code: 'payment_intent_authentication_failure', message: 'No podemos autenticar tu método de pago.' } };
        }
        const order = await orderOf(intent);
        if (order === undefined) return { error: { type: 'invalid_request_error', message: 'No such payment_intent' } };
        await fetch(MOCK + '/_mock/orders/' + order.id + '/pay', { method: 'POST' });
        return { paymentIntent: { id: intent, status: 'succeeded' } };
      },
    };
  };
  window.Stripe.version = 'endive';
})();
`;
}

/** Serve the stand-in for every Stripe.js request of `page` (before the app asks for it). */
export async function useFakeStripe(page: Page, mockBase: string): Promise<void> {
  const script = fakeStripeScript(mockBase);
  await page.route('https://js.stripe.com/**', (route) => route.fulfill({ status: 200, contentType: 'text/javascript', body: script }));
}
