// Stripe.js for paying from the phone (UX.md § 7; comandes's api.md › Paying from the customer's phone): loaded from
// js.stripe.com, never bundled (PCI), once per publishable key, when the cart gets its first item (BarDrawer asks) or the
// Cistella opens, never on the home. Its Elements run in the deferred-intent flow: created with the amount shown, EUR and
// comandes's `captureMethod` (`PublicEvent.stripe`) before any order exists; the order is placed when the player pays,
// and its PaymentIntent's client secret confirms it. Two Elements groups, one per element, so each submits and confirms
// only its own: the Express Checkout Element (Apple Pay, Google Pay) and the Payment Element (the card form). The
// options and the look are stripe-options.ts; the flow is flow.svelte.ts.
import { loadStripe } from '@stripe/stripe-js/pure';
import type { Stripe } from '@stripe/stripe-js';
import type { PublicEvent } from '../../../../packages/comandes/index.ts';

const loads = new Map<string, Promise<Stripe | null>>();

/** Stripe.js with this key, Spanish (Stripe has no Catalan): one load per key; a failed one can be tried again. */
export function stripeFor(publishableKey: string): Promise<Stripe | null> {
  const known = loads.get(publishableKey);
  if (known !== undefined) return known;
  const load = loadStripe(publishableKey, { locale: 'es' }).then(
    (stripe) => stripe,
    () => null,
  );
  loads.set(publishableKey, load);
  void load.then((stripe) => {
    if (stripe === null) loads.delete(publishableKey);
  });
  return load;
}

/** Start loading Stripe.js for this event, if it takes card payments (§ 7.3: the cart's first item). */
export function preloadStripe(event: PublicEvent | null): void {
  if (event?.stripe !== undefined) void stripeFor(event.stripe.publishableKey);
}
