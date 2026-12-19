// The part of ordering that loads only once this Game orders from the bar (shell.svelte.ts imports it on demand, in
// its own chunk): comandes's client with its zod schemas, the store, the bar drawer with its screens, the table
// picker, and «Qui ven i condicions». Nothing else imports these files directly, so the app's first chunk stays without them.
import { createComandesClient } from '../../../packages/comandes/index.ts';
import { OrderingStore, type OrderingStoreOptions } from './model.svelte.ts';
import { pushFor } from './push.svelte.ts';

export { tableArrival } from './logic/table.ts';
// The app's own ordering moments (a table saved, an order ready) buzz through ordering's chunk: they come only once it's loaded.
export { haptic } from './haptics.ts';
export { default as BarDrawer } from './components/BarDrawer.svelte';
export { default as TablePicker } from './components/TablePicker.svelte';
export { default as LegalDrawer } from './components/LegalDrawer.svelte';

/** The store for one comandes event, with its client (the config's API and client key); null for a key that isn't one. */
export function createOrderingStore(options: Omit<OrderingStoreOptions, 'client'>): OrderingStore | null {
  const key = clientKey(options.config.clientKey);
  if (key === null) return null;
  const client = createComandesClient({ baseUrl: options.config.apiBase, clientKey: key });
  return new OrderingStore({ ...options, client });
}

/**
 * «Avisa'm» as ordering turns on (agent H): what the browser can do, and this event's follow renewed; and an order that
 * closes while the page sees it takes its notification off the lock screen (push.svelte.ts `closesNotification`).
 */
export function followPush(store: OrderingStore): void {
  const push = pushFor(store);
  void push.start();
  store.onOrderChange(({ order, previous }) => {
    void push.orderChanged(order, previous);
    // The first order supplies the customer proof required for the cloud subscription.
    if (push.on && push.canFollow()) void push.auto();
  });
}

/** The config's key as comandes's type has it (`cpk_…`), or null. */
function clientKey(key: string): `cpk_${string}` | null {
  return key.startsWith('cpk_') ? `cpk_${key.slice(4)}` : null;
}
