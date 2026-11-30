// Agent H's specs (the Comandes tab, the Order page, «Avisa'm»): a comandes mock in this process and the player on a
// Vite dev server, each on its own port, started once per file. A phone is a browser context whose localStorage holds
// a comandes customer's token, as if it had ordered; its orders are made at the mock's API and moved with the mock's
// control API (ready, taken, handed over, rejected, paid at the bar), as the bar would.
import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import type { Browser, BrowserContext, Page } from '@playwright/test';
import { defaultDesignDir } from '../../comandes-mock/design.ts';
import { SEED, MOCK_CLIENT_KEY } from '../../comandes-mock/seed.ts';
import { startMock, type MockServer } from '../../comandes-mock/server.ts';

export const REPO = path.resolve(import.meta.dirname, '../../..');
/** Where the screenshots go: `<worktree>/../h-shots/` (H_SHOTS overrides). */
export const SHOTS = process.env['H_SHOTS'] ?? path.resolve(REPO, '../h-shots');
export const PHONES = [
  { name: '390', viewport: { width: 390, height: 844 } },
  { name: '360', viewport: { width: 360, height: 780 } },
] as const;

export interface Stack {
  readonly mock: MockServer;
  readonly player: string;
  readonly api: string;
  stop(): Promise<void>;
}

/** The mock (fake payments, short expiry) and the player's dev server. */
export async function startStack({ mockPort, vitePort, expireAfterMs = 900_000 }: { mockPort: number; vitePort: number; expireAfterMs?: number }): Promise<Stack> {
  const design = defaultDesignDir();
  const designDir = fs.existsSync(path.join(design, 'illustrations')) ? design : null;
  const mock = await startMock({ port: mockPort, designDir, payments: 'fake', expireAfterMs });
  const vite: ChildProcess = spawn(path.join(REPO, 'node_modules/.bin/vite'), ['--port', String(vitePort), '--strictPort', '--host', 'localhost'], {
    cwd: path.join(REPO, 'apps/show'),
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('vite did not start')), 30_000);
    vite.stdout?.on('data', (chunk: Buffer) => {
      // Without its colours (Playwright sets FORCE_COLOR).
      if (chunk.toString().replace(/\x1b\[[0-9;]*m/g, '').includes('Local:')) {
        clearTimeout(timer);
        resolve();
      }
    });
    vite.on('exit', (code) => reject(new Error(`vite exited ${String(code)}`)));
  });
  return {
    mock,
    player: `http://localhost:${String(vitePort)}/player/`,
    api: `${mock.origin}/v1`,
    async stop() {
      vite.kill();
      await mock.close();
    },
  };
}

interface Entry {
  readonly id: string;
  readonly name: string;
  readonly variants: readonly { readonly id: string; readonly priceCents: number }[];
}

export interface Placed {
  readonly order: { readonly id: string; readonly number?: number; readonly status: string };
  readonly customer?: { readonly token: string; readonly customerId: string };
}

/** The bar's side: the mock's API and control API. */
export class Bar {
  private readonly stack: Stack;

  constructor(stack: Stack) {
    this.stack = stack;
  }

  private headers(token: string | null): Record<string, string> {
    return { 'Comandes-Client': MOCK_CLIENT_KEY, 'Content-Type': 'application/json', ...(token === null ? {} : { Authorization: `Bearer ${token}` }) };
  }

  async reset(): Promise<void> {
    await fetch(`${this.stack.mock.origin}/_mock/reset`, { method: 'POST' });
  }

  async entry(name: string): Promise<Entry> {
    const menu = (await (await fetch(`${this.stack.api}/events/${SEED.eventId}/menu`, { headers: this.headers(null) })).json()) as { entries: Entry[] };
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
    const response = await fetch(`${this.stack.api}/events/${SEED.eventId}/orders`, {
      method: 'POST',
      headers: { ...this.headers(options.token), 'Idempotency-Key': `"h-${crypto.randomUUID()}"` },
      body: JSON.stringify(body),
    });
    const json = (await response.json()) as Placed;
    if (!response.ok) throw new Error(`the mock refused the order: ${JSON.stringify(json)}`);
    return json;
  }

  /** A member's step: ready, unready, taken, handed-over, cancel, reject, pay. */
  async step(orderId: string, step: string, body: unknown = {}): Promise<void> {
    const response = await fetch(`${this.stack.mock.origin}/_mock/orders/${orderId}/${step}`, { method: 'POST', body: JSON.stringify(body) });
    if (!response.ok) throw new Error(`${step} on ${orderId}: ${String(response.status)} ${await response.text()}`);
  }
}

/** A phone that has ordered as `customer` (its token in the player's localStorage), at `url`. */
export async function phone(browser: Browser, viewport: { width: number; height: number }, customer: Placed['customer'] | null): Promise<{ context: BrowserContext; page: Page; errors: string[] }> {
  const context = await browser.newContext({ viewport, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  if (customer) {
    const kept = { v: 1, checkout: {}, events: { [SEED.eventId]: { customer: { token: customer.token, customerId: customer.customerId }, cart: [], usedAtMs: 1 } } };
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
export async function openPlayer(page: Page, stack: Stack, extra = ''): Promise<void> {
  await page.goto(`${stack.player}?comandes=${encodeURIComponent(stack.api)}${extra}`);
  await page.locator('[data-testid="corner-bar"]').waitFor({ timeout: 20_000 });
}

/** The bar drawer, from the corner. */
export async function openBar(page: Page): Promise<void> {
  await page.locator('[data-testid="corner-bar"]').click();
  await page.locator('.drawer--bar[open]').waitFor();
}

export async function shot(page: Page, name: string): Promise<void> {
  fs.mkdirSync(SHOTS, { recursive: true });
  await page.screenshot({ path: path.join(SHOTS, `${name}.png`) });
}

/** Page errors worth failing on (the dev page has no game feed and no fonts' allow list). */
export const realErrors = (errors: readonly string[]): string[] => errors.filter((e) => !/WebSocket|ws:\/\/|cards\.json|ResizeObserver/.test(e));
