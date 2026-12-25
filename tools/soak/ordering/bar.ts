// The bar of the local mock: members who prepare, take, charge and hand over its orders, and a manager who counts the
// stock and reprices the cards at each break. On comandes's staging this needs a member's sign-in, so it runs only here:
// it tries quina's client and the soak's own checks with an order's whole life, not comandes's server.
import * as z from 'zod/mini';
import { OrderSchema, type Order } from '../../../packages/comandes/index.ts';
import { SEED } from '../../comandes-mock/seed.ts';
import { pick } from './plan.ts';
import { send } from './target.ts';
import type { LedgerOrder, World } from './world.ts';

const OrdersSchema = z.object({ orders: z.array(OrderSchema) });
const OPEN: ReadonlySet<string> = new Set(['placed', 'ready']);
const CARD_PRICES = [1350, 1200, 1050, 900, 750];

export class Bar {
  readonly #world: World;
  readonly #origin: string;
  #breaks = 0;

  constructor(world: World, origin: string) {
    this.#world = world;
    this.#origin = origin;
    world.onPlaced = (order, view) => {
      world.spawn('the bar', () => this.#serve(order, view));
    };
  }

  async #post(path: string, body: Record<string, unknown> = {}): Promise<{ readonly status: number; readonly body: unknown }> {
    const response = await send(`${this.#origin}/_mock/${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(15_000),
    });
    const answer: unknown = await response.json();
    return { status: response.status, body: answer };
  }

  /** One step of a member's, or null when the order can't take it (its customer cancelled first). */
  async #step(order: LedgerOrder, action: string, body: Record<string, unknown> = {}): Promise<Order | null> {
    const world = this.#world;
    order.moving += 1;
    try {
      const answer = await this.#post(`orders/${order.id}/${action}`, body);
      const view = OrderSchema.safeParse(answer.body);
      if (answer.status !== 200 || !view.success) {
        if (OPEN.has(order.status)) world.log.finding(world.name, 'barRefused', 'warn', { order: order.id, action, status: answer.status, answer: JSON.stringify(answer.body).slice(0, 300) });
        return null;
      }
      world.log.action(world.name, `bar ${action}`, { order: order.id, number: view.data.number, status: view.data.status, version: view.data.version });
      world.heard(order, view.data);
      world.owe(order, view.data);
      return view.data;
    } finally {
      order.moving -= 1;
    }
  }

  async #serve(order: LedgerOrder, placed: Order): Promise<void> {
    const world = this.#world;
    const { random } = world;
    const pause = (min: number, max: number): Promise<boolean> => world.wait(world.human(min, max));
    const open = (): boolean => OPEN.has(order.status);
    if (order.onHold) {
      if (!(await pause(20, 90)) || !open()) return;
      const paid = await this.#step(order, 'pay');
      if (paid?.hold !== undefined) world.log.finding(world.name, 'orderWrong', 'error', { order: order.id, what: 'still on hold once paid' });
    }
    if (!(await pause(30, 150)) || !open()) return;
    if (random() < 0.02) {
      await this.#step(order, 'reject', { reason: 'No ens en queda' });
      return;
    }
    const lineIds = placed.lines.flatMap((line) => (line.kind === 'unknown' ? [] : [line.id]));
    if (lineIds.length > 1 && random() < 0.3) {
      await this.#step(order, 'ready', { lineIds: lineIds.slice(0, 1) });
      if (!(await pause(15, 60)) || !open()) return;
    }
    const ready = await this.#step(order, 'ready');
    if (ready === null) return;
    if (random() < 0.05) {
      if (!(await pause(3, 10))) return;
      await this.#step(order, 'unready');
      if (!(await pause(10, 40)) || !open()) return;
      await this.#step(order, 'ready');
    }
    if (order.pickup && random() < 0.08) {
      if (!(await pause(30, 90)) || !open()) return;
      await this.#step(order, 'bring', { tableId: pick(random, world.tables).id, take: true });
    }
    if (!(await pause(10, 60)) || !open()) return;
    if (!order.pickup) {
      await this.#step(order, 'taken');
      if (!(await pause(10, 45)) || !open()) return;
    }
    await this.#finish(order);
  }

  /** Paid if it still owes, and handed over. */
  async #finish(order: LedgerOrder): Promise<void> {
    if (order.owesCents > 0) await this.#step(order, 'pay');
    await this.#step(order, 'handed-over');
  }

  async #orders(): Promise<readonly Order[] | null> {
    const response = await send(`${this.#origin}/_mock/orders`, { signal: AbortSignal.timeout(15_000) });
    const list = OrdersSchema.safeParse(await response.json());
    if (list.success) return list.data.orders;
    this.#world.log.finding(this.#world.name, 'badAnswer', 'error', { call: 'GET /_mock/orders' });
    return null;
  }

  async #queueProblems(): Promise<Map<string, string>> {
    const problems = new Map<string, string>();
    const listed = await this.#orders();
    if (listed === null) return problems;
    const open = new Set<string>();
    for (const view of listed) {
      if (!OPEN.has(view.status)) continue;
      open.add(view.id);
      const order = this.#world.orders.get(view.id);
      if (order === undefined && this.#world.sending > 0) continue;
      if (order === undefined) problems.set(`${view.id} unknown`, 'in the bar’s queue, never ordered');
      else if (order.status !== view.status && order.moving === 0) problems.set(`${view.id} ${order.status}`, `${view.status} at the bar, ${order.status} for its customer`);
      else if (view.money.itemsCents !== order.cart.totalCents) problems.set(`${view.id} total`, `total ${String(view.money.itemsCents)}, not ${String(order.cart.totalCents)}`);
    }
    for (const order of this.#world.orders.values()) if (OPEN.has(order.status) && order.moving === 0 && !open.has(order.id)) problems.set(`${order.id} gone`, 'open for its customer, not in the bar’s queue');
    return problems;
  }

  /** The bar's queue holds exactly the orders that are open. Looked at twice: one may be moving. */
  async checkQueue(): Promise<void> {
    const world = this.#world;
    const first = await this.#queueProblems();
    if (first.size === 0 || !(await world.wait(3000))) return;
    for (const [key, what] of await this.#queueProblems()) {
      if (first.has(key)) world.log.finding(world.name, 'queueWrong', 'error', { order: key.split(' ')[0], what });
    }
  }

  async #count(remaining: number): Promise<void> {
    for (const id of Object.values(SEED.stock)) {
      await this.#post(`stock/${id}`, { remaining });
      this.#world.forgetStock(id);
    }
    this.#world.log.action(this.#world.name, 'bar counts stock', { remaining });
  }

  /** A break: little left of what's counted, so phones run into «Esgotat» together, and the cards cost less now. */
  async breakStarts(): Promise<void> {
    this.#breaks += 1;
    await this.#count(6);
    const variantId = SEED.cards.normal.variantId;
    const priceCents = CARD_PRICES[this.#breaks % CARD_PRICES.length] ?? 1500;
    await this.#post(`entries/${SEED.cards.normal.entryId}`, { prices: { variants: [{ variantId, priceCents }] }, priceLabel: `Des de la Quina ${String(this.#breaks * 3)}` });
    this.#world.log.action(this.#world.name, 'bar reprices the cards', { priceCents });
  }

  async breakEnds(): Promise<void> {
    await this.#count(48);
  }

  /** The end of the night: whoever still waits is served, and what nobody paid is cancelled. */
  async closeAll(): Promise<void> {
    const world = this.#world;
    await world.each([...world.orders.values()], async (order) => {
      if (order.status === 'awaitingPayment') await world.cancel(order, 'cleanup');
      if (order.status === 'placed' && order.onHold) await this.#step(order, 'pay');
      if (order.status === 'placed') await this.#step(order, 'ready');
      if (order.status === 'ready') await this.#finish(order);
    });
  }

  /** The mock has no report of its own: its orders, added up, against the ledger. */
  async checkReport(): Promise<{ readonly soldCents: number; readonly orders: number } | null> {
    const world = this.#world;
    const listed = await this.#orders();
    if (listed === null) return null;
    let soldCents = 0;
    for (const view of listed) if (view.status === 'handedOver') soldCents += view.money.paidCents;
    const mine = world.report();
    if (mine['soldCents'] !== soldCents || mine['orders'] !== listed.length) {
      world.log.finding(world.name, 'reportWrong', 'error', { ours: Number(mine['soldCents']), theirs: soldCents, ourOrders: Number(mine['orders']), theirOrders: listed.length });
    }
    return { soldCents, orders: listed.length };
  }
}
