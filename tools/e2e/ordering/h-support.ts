// The bar and the phones for the ordering specs, on the shared stack (stack.ts): a phone is a browser context whose
// localStorage holds a comandes customer's token, as if it had ordered; its orders are made at the mock's API and
// moved with the mock's control API (ready, taken, handed over, rejected, paid at the bar, expired), as the bar would.
import fs from 'node:fs';
import path from 'node:path';
import type { Browser, BrowserContext, Page } from '@playwright/test';
import { MOCK_CLIENT_KEY, SEED } from '../../comandes-mock/seed.ts';
import { useFakeStripe } from './g-fake-stripe.ts';
import { API, MOCK, PLAYER, REAL_STRIPE, SHOTS, comandesHint } from './stack.ts';

/** The order number after «el», as the app says it («el 23», «l’1»: apps/player/ordering/strings-shell.ts). */
export { theNumber } from '../../../apps/player/ordering/strings-shell.ts';

export const PHONES = [
  { name: '390', viewport: { width: 390, height: 844 } },
  { name: '360', viewport: { width: 360, height: 780 } },
] as const;

interface Entry {
  readonly id: string;
  readonly name: string;
  readonly variants: readonly { readonly id: string; readonly priceCents: number }[];
}

export interface Placed {
  readonly order: { readonly id: string; readonly number?: number; readonly status: string };
  readonly customer?: { readonly token: string; readonly customerId: string; readonly customerProof: string };
}

/** The bar's side: the mock's API and control API. */
export class Bar {
  private headers(token: string | null): Record<string, string> {
    return { 'Comandes-Client': MOCK_CLIENT_KEY, 'Content-Type': 'application/json', ...(token === null ? {} : { Authorization: `Bearer ${token}` }) };
  }

  async reset(): Promise<void> {
    await fetch(`${MOCK}/_mock/reset`, { method: 'POST' });
  }

  async entry(name: string): Promise<Entry> {
    const menu = (await (await fetch(`${API}/events/${SEED.eventId}/menu`, { headers: this.headers(null) })).json()) as { entries: Entry[] };
    const found = menu.entries.find((e) => e.name === name || e.id === name);
    if (!found) throw new Error(`no ${name} on the mock's menu`);
    return found;
  }

  /** An order as a phone places it: `token` null for the customer's first (it creates the customer). */
  async place(lines: readonly { entry: Entry; quantity: number }[], options: { token: string | null; handover?: unknown; payNow?: boolean }): Promise<Placed> {
    const body = {
      lines: lines.map(({ entry, quantity }) => ({ kind: 'menuEntry', menuEntryId: entry.id, variantId: entry.variants[0]?.id, optionIds: [], quantity })),
      handover: options.handover ?? { kind: 'pickup' },
      paymentChoice: options.payNow === true ? 'payNow' : 'atHandover',
      expectedTotalCents: lines.reduce((sum, { entry, quantity }) => sum + (entry.variants[0]?.priceCents ?? 0) * quantity, 0),
    };
    const response = await fetch(`${API}/events/${SEED.eventId}/orders`, {
      method: 'POST',
      headers: { ...this.headers(options.token), 'Idempotency-Key': `"h-${crypto.randomUUID()}"` },
      body: JSON.stringify(body),
    });
    const json = (await response.json()) as Placed;
    if (!response.ok) throw new Error(`the mock refused the order: ${JSON.stringify(json)}`);
    return json;
  }

  /**
   * A member's step: ready, unready, taken, handed-over, cancel, reject, pay, expire. `{ lineIds }` makes ready, unready
   * or hands over only those lines (a part); `{ reason }` a rejection's.
   */
  async step(orderId: string, step: string, body: unknown = {}): Promise<void> {
    const response = await fetch(`${MOCK}/_mock/orders/${orderId}/${step}`, { method: 'POST', body: JSON.stringify(body) });
    if (!response.ok) throw new Error(`${step} on ${orderId}: ${String(response.status)} ${await response.text()}`);
  }
}

/**
 * A phone that has ordered as `customer` (its token in the player's localStorage). Stripe.js is the stand-in
 * (g-fake-stripe.ts) unless the stack runs in Stripe's sandbox.
 */
export async function phone(browser: Browser, viewport: { width: number; height: number }, customer: Placed['customer'] | null): Promise<{ context: BrowserContext; page: Page; errors: string[] }> {
  const context = await browser.newContext({ viewport, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  if (!REAL_STRIPE) await useFakeStripe(page, MOCK);
  if (customer) {
    const kept = { v: 1, checkout: {}, events: { [SEED.eventId]: { customer, cart: [], usedAtMs: 1 } } };
    await page.addInitScript((data) => {
      if (sessionStorage.getItem('h-seeded') === null) {
        localStorage.setItem('quina.ordering.v1', data);
        sessionStorage.setItem('h-seeded', '1');
      }
    }, JSON.stringify(kept));
  }
  return { context, page, errors };
}

/** The player with ordering through the mock (development's `&comandes=`). */
export async function openPlayer(page: Page, extra = ''): Promise<void> {
  await page.goto(`${PLAYER}?${comandesHint()}${extra}`);
  await page.locator('[data-testid="corner-bar"]').waitFor({ timeout: 20_000 });
}

/** The bar drawer, from the corner. */
export async function openBar(page: Page): Promise<void> {
  await page.locator('[data-testid="corner-bar"]').click();
  await page.locator('.drawer--bar[open]').waitFor();
}

/** A screenshot named after agent H's spec. */
export async function shot(page: Page, name: string): Promise<void> {
  fs.mkdirSync(SHOTS, { recursive: true });
  await page.screenshot({ path: path.join(SHOTS, `h-${name}.png`) });
}

/** Page errors worth failing on (the dev page has no game feed). */
export const realErrors = (errors: readonly string[]): string[] => errors.filter((e) => !/WebSocket|ws:\/\/|cards\.json|ResizeObserver/.test(e));
