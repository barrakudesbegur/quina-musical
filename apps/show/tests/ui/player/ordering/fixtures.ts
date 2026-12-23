// Wire-shaped comandes data for the player's ordering tests (packages/comandes's own fixtures, plus a beer, a limited
// pizza and a card entry), and a fake comandes client that answers from a script and records every call. Not a test
// file itself.
import { OrderSchema, type ComandesClient, type Menu, type MenuEntry, type Order, type PublicEvent, type Tables } from '../../../../../../packages/comandes/index.ts';
import { combinat, refresc, wireOrder, AT } from '../../../../../../packages/comandes/fixtures.test-data.ts';

export { combinat, refresc, AT };

const base = { stationId: 'sta_barra', vatRate: 10, allowNotes: false, customerVisible: true, combinations: [], optionGroups: [], updatedAt: AT } as const;

export const cervesa: MenuEntry = {
  ...base,
  id: 'ent_cervesa',
  productId: 'prd_cervesa',
  categoryId: 'cat_cerveses',
  name: 'Cervesa',
  alcohol: true,
  sortOrder: 0,
  availability: { kind: 'available' },
  variants: [{ id: 'var_cervesa', name: 'Cervesa', priceCents: 250 }],
};

export const pizza: MenuEntry = {
  ...base,
  id: 'ent_pizza',
  productId: 'prd_pizza',
  categoryId: 'cat_menjar',
  name: 'Tall de pizza',
  alcohol: false,
  sortOrder: 1,
  availability: { kind: 'limited', remaining: 3 },
  variants: [{ id: 'var_pizza', name: 'Tall de pizza', priceCents: 300 }],
};

export const cartro: MenuEntry = {
  ...base,
  id: 'ent_cartro_normal',
  productId: 'prd_cartro_normal',
  categoryId: 'cat_cartrons',
  name: 'Cartró normal',
  alcohol: false,
  sortOrder: 0,
  availability: { kind: 'available' },
  variants: [{ id: 'var_cartro_normal', name: 'Cartró normal', priceCents: 750 }],
};

export function menuOf(...entries: MenuEntry[]): Menu {
  return {
    categories: [
      { id: 'cat_cartrons', name: 'Cartrons', sortOrder: 0 },
      { id: 'cat_cerveses', name: 'Cerveses', sortOrder: 1 },
      { id: 'cat_combinats', name: 'Combinats', sortOrder: 2 },
      { id: 'cat_refrescs', name: 'Refrescs', sortOrder: 3 },
      { id: 'cat_menjar', name: 'Menjar', sortOrder: 4 },
    ],
    entries,
    seq: 10,
  };
}

export const MENU = menuOf(cartro, cervesa, combinat, refresc, pizza);

/** The menu's entries by id, as the store's `entryOf` hands the cart's rules. */
export const entryOf = (menuEntryId: string): MenuEntry | null => MENU.entries.find((entry) => entry.id === menuEntryId) ?? null;

export const EVENT: PublicEvent = {
  id: 'evt_1',
  slug: 'quina',
  name: 'Quina',
  status: 'open',
  timeZone: 'Europe/Madrid',
  currency: 'eur',
  defaultVatRate: 10,
  customerOrdering: { paused: false },
  unpaidOrderLimits: { maxOpenOrders: 1, maxTotalCents: 3000 },
  notices: { ageRestriction: '+18', noWithdrawal: 'Sense dret', notAnInvoice: 'No és factura' },
  seq: 10,
};

export const TABLES: Tables = {
  tables: [
    { id: 'k7m2q', label: '🌵', areaId: 'area_carpa' },
    { id: 'p4w8n', label: '1', areaId: 'area_carpa' },
    { id: 'h6y2s', label: '4', areaId: 'area_fora' },
    { id: 'z2c6f', label: '2' },
  ],
  areas: [
    { id: 'area_carpa', label: 'Carpa' },
    { id: 'area_fora', label: 'Zona descoberta' },
  ],
  version: 1,
  // comandes sends the venue map with the list (a map with these four tables placed, and the Carpa's rectangle).
  map: {
    width: 360,
    height: 200,
    tables: [
      { id: 'k7m2q', shape: 'rect', x: 40, y: 60, width: 56, height: 52, rotation: 0 },
      { id: 'p4w8n', shape: 'rect', x: 110, y: 60, width: 56, height: 52, rotation: 0 },
      { id: 'h6y2s', shape: 'round', x: 250, y: 60, width: 52, height: 52, rotation: 0 },
      { id: 'z2c6f', shape: 'rect', x: 180, y: 150, width: 56, height: 52, rotation: 0 },
    ],
    landmarks: [],
    areas: [{ id: 'area_carpa', label: 'Carpa', x: 4, y: 20, width: 150, height: 80 }],
  },
};

/** A typed order (the wire's, parsed as the client would). */
export function order(overrides: Record<string, unknown> = {}): Order {
  const wire = wireOrder(overrides);
  for (const [key, value] of Object.entries(wire)) if (value === undefined) delete wire[key];
  return OrderSchema.parse(wire);
}

/** A try on the bank's side (Redsys) for `awaitingWith`'s 5,00 €; `provider: undefined`: Stripe's. */
export function bankTry(id: string, status: 'pending' | 'failed' | 'succeeded', extra: Record<string, unknown> = {}): Record<string, unknown> {
  const wire: Record<string, unknown> = { id, orderId: 'ord_7', method: 'customerPhone', provider: 'redsys', amountCents: 500, refundedCents: 0, status, createdAt: AT, ...extra };
  for (const [key, value] of Object.entries(wire)) if (value === undefined) delete wire[key];
  return wire;
}

/** `ord_7`, paying now, awaiting its payment, with these tries. */
export const awaitingWith = (...payments: Record<string, unknown>[]): Order =>
  order({ id: 'ord_7', status: 'awaitingPayment', paymentChoice: 'payNow', number: undefined, placedAt: undefined, customerId: 'cus_1', payments });

export const TOKEN = 'ct_0123456789abcdefghjkmnpqrstvwxyz';
export const TOKEN_2 = 'ct_zyxwvtsrqpnmkjhgfedcba9876543210';
/** Customer proofs (comandes's test vectors: packages/contract/test/customer-proof.test.ts). */
export const PROOF = 'JQQzlrCbqG426jfYIugCbXZ80UmNcHx2SxZ6pcDbIx8';
export const PROOF_2 = 'vvw6NzAI1CeCRZeOF4uZCO2gC8vNev2sWgx54zWlUvo';

export const CONFIG = {
  enabled: true,
  apiBase: 'http://localhost:8750/v1',
  clientKey: 'cpk_qv1nam0ckc11entkey00000000000000',
  eventId: 'evt_1',
  cardEntries: { normal: 'ent_cartro_normal', especial: 'ent_cartro_especial' },
  push: { vapidPublicKey: 'BPpush' },
} as const;

type Answer<K extends keyof ComandesClient> = Awaited<ReturnType<ComandesClient[K]>>;

/** A stream the test drives: its handlers, and whether it was closed. */
export interface FakeStream {
  readonly kind: 'public' | 'customer';
  readonly lastEventId: string | undefined;
  readonly token?: string;
  handlers: { onEvent(event: unknown): void; onStatus?(status: unknown): void };
  closed: boolean;
  /** How many times the store called `retryNow` (on `online`, or the page visible again). */
  wakes: number;
}

/**
 * A fake ComandesClient: each method answers from `answers[name]` (a value, or a function of the call's params; a list
 * answers in turn, the last one again), and every call is in `calls`.
 */
export function fakeClient(answers: Partial<Record<keyof ComandesClient, unknown>> = {}) {
  const calls: { name: string; params: Record<string, unknown> }[] = [];
  const streams: FakeStream[] = [];
  const counts = new Map<string, number>();
  const answer = async (name: string, params: Record<string, unknown>): Promise<unknown> => {
    calls.push({ name, params });
    let a = answers[name as keyof ComandesClient];
    if (Array.isArray(a)) {
      const n = counts.get(name) ?? 0;
      counts.set(name, n + 1);
      a = a[Math.min(n, a.length - 1)];
    }
    if (typeof a === 'function') return (a as (p: Record<string, unknown>) => unknown)(params);
    return a ?? { ok: false, error: { kind: 'network', reason: 'offline' } };
  };
  const stream = (kind: 'public' | 'customer') => (params: Record<string, unknown>) => {
    const s: FakeStream = {
      kind,
      lastEventId: params['lastEventId'] as string | undefined,
      token: params['customerToken'] as string | undefined,
      handlers: params['handlers'] as FakeStream['handlers'],
      closed: false,
      wakes: 0,
    };
    streams.push(s);
    return { close: () => (s.closed = true), retryNow: () => void (s.wakes += 1), get lastEventId() { return null; } };
  };
  const client = {
    getEvent: (p: Record<string, unknown>) => answer('getEvent', p) as Promise<Answer<'getEvent'>>,
    getMenu: (p: Record<string, unknown>) => answer('getMenu', p) as Promise<Answer<'getMenu'>>,
    listTables: (p: Record<string, unknown>) => answer('listTables', p) as Promise<Answer<'listTables'>>,
    createCustomer: (p: Record<string, unknown>) => answer('createCustomer', p) as Promise<Answer<'createCustomer'>>,
    getMyCustomer: (p: Record<string, unknown>) => answer('getMyCustomer', p) as Promise<Answer<'getMyCustomer'>>,
    createOrder: (p: Record<string, unknown>) => answer('createOrder', p) as Promise<Answer<'createOrder'>>,
    listOrders: (p: Record<string, unknown>) => answer('listOrders', p) as Promise<Answer<'listOrders'>>,
    getOrder: (p: Record<string, unknown>) => answer('getOrder', p) as Promise<Answer<'getOrder'>>,
    cancelOrder: (p: Record<string, unknown>) => answer('cancelOrder', p) as Promise<Answer<'cancelOrder'>>,
    payOrderAtHandover: (p: Record<string, unknown>) => answer('payOrderAtHandover', p) as Promise<Answer<'payOrderAtHandover'>>,
    setHandoverPayment: (p: Record<string, unknown>) => answer('setHandoverPayment', p) as Promise<Answer<'setHandoverPayment'>>,
    createOnlinePayment: (p: Record<string, unknown>) => answer('createOnlinePayment', p) as Promise<Answer<'createOnlinePayment'>>,
    createCardForm: (p: Record<string, unknown>) => answer('createCardForm', p) as Promise<Answer<'createCardForm'>>,
    payCardForm: (p: Record<string, unknown>) => answer('payCardForm', p) as Promise<Answer<'payCardForm'>>,
    createPaymentRedirect: (p: Record<string, unknown>) => answer('createPaymentRedirect', p) as Promise<Answer<'createPaymentRedirect'>>,
    requestBizumPayment: (p: Record<string, unknown>) => answer('requestBizumPayment', p) as Promise<Answer<'requestBizumPayment'>>,
    getSavedCard: (p: Record<string, unknown>) => answer('getSavedCard', p) as Promise<Answer<'getSavedCard'>>,
    forgetSavedCard: (p: Record<string, unknown>) => answer('forgetSavedCard', p) as Promise<Answer<'forgetSavedCard'>>,
    paySavedCard: (p: Record<string, unknown>) => answer('paySavedCard', p) as Promise<Answer<'paySavedCard'>>,
    updateMenuEntry: (p: Record<string, unknown>) => answer('updateMenuEntry', p) as Promise<Answer<'updateMenuEntry'>>,
    streamEvent: stream('public'),
    streamCustomerOrders: stream('customer'),
  } as unknown as ComandesClient;
  return { client, calls, streams, named: (name: string) => calls.filter((c) => c.name === name) };
}

export const ok = <T>(value: T) => ({ ok: true as const, value });
export const problem = (code: string, extra: Record<string, unknown> = {}, httpStatus = 409) => ({
  ok: false as const,
  error: { kind: 'problem' as const, problem: { type: `https://comandes.test/${code}`, title: code, status: httpStatus, code, httpStatus, ...extra } },
});
export const offline = { ok: false as const, error: { kind: 'network' as const, reason: 'offline' as const } };

/** An in-memory Storage. */
export class MemoryStore {
  readonly map = new Map<string, string>();
  getItem(key: string): string | null {
    return this.map.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.map.set(key, value);
  }
  removeItem(key: string): void {
    this.map.delete(key);
  }
}

/** A cookie jar as the page sees it (one path), keeping the assignments it was given. */
export class FakeCookies {
  readonly path = '/26/';
  readonly secure = true;
  readonly readable = true;
  readonly writes: string[] = [];
  private readonly jar = new Map<string, string>();
  read(): string {
    return [...this.jar].map(([k, v]) => `${k}=${v}`).join('; ');
  }
  write(assignment: string): void {
    this.writes.push(assignment);
    const [pair] = assignment.split(';');
    const at = pair.indexOf('=');
    const name = pair.slice(0, at);
    const value = pair.slice(at + 1);
    if (/Max-Age=0/.test(assignment)) this.jar.delete(name);
    else this.jar.set(name, value);
  }
}
