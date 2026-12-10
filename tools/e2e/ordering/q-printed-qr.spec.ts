// The venue's printed QRs (data/editions/2026.qr.json, apps/player/logic/venue-qr.ts; the user, 9–10 Dec): a QR
// carries a code, `/26/t/<code>`, and the map says what it opens. A table's code saves that table as a table link with
// its comandes id does; «Exterior»'s (outside the tent) and the spares' open the app's home and save nothing, never «No
// trobem aquesta taula»; the bar's price poster's (`preus-barra`, kind menu) opens the bar's menu with ordering on,
// saving no table; and the cloud serves a code's link (dashes included) as the app, so the printed link opens it. Each
// printed code a phone opens is one `phone.qrOpened` row in the cloud's activity log (U303), never comandes's own ids.
//   npm run test:e2e:ordering -- q-printed-qr
// The mock's tables have their own ids (tools/comandes-mock/seed.ts), not production's that the map names, so with
// ordering on a table's code reads «No trobem aquesta taula» here, as its id would; with ordering off (the dev page
// without the `&comandes=` hint) the code's id is saved for later, which is what shows the code was looked up.
import { expect, test, type Page } from '@playwright/test';
import { Bar } from './h-support.ts';
import { CLOUD, PLAYER, REAL_STRIPE, comandesHint } from './stack.ts';

test.describe.configure({ mode: 'serial' });
test.skip(REAL_STRIPE, 'fake payments (the sandbox run is the last test)');

const bar = new Bar();

test.beforeEach(async () => {
  await bar.reset();
});

/** The player's toast (components/Toast.svelte). */
const toast = (page: Page) => page.locator('.toast-slot');

const savedTable = (page: Page): Promise<string | null> =>
  page.evaluate(() => (JSON.parse(localStorage.getItem('quina.player.v1') ?? '{}') as { table?: string | null }).table ?? null);

test("a table's code with ordering off: its comandes id is saved for later («Taula desada»)", async ({ page }) => {
  await page.goto(`${PLAYER}#/26/t/b3`);
  await expect(page.getByTestId('corner-info')).toBeVisible({ timeout: 20_000 });
  await expect(toast(page)).toContainText('Taula desada', { timeout: 20_000 });
  await expect.poll(() => savedTable(page)).toBe('s0gmy');
});

test("«Exterior»'s and a spare's codes open the home and save nothing, with ordering on or off", async ({ page }) => {
  for (const [code, hint] of [['fora-2', ''], ['extra-1', ''], ['fora-1', comandesHint()], ['extra-8', comandesHint()]] as const) {
    await page.goto('about:blank');
    await page.goto(`${PLAYER}?${hint}#/26/t/${code}`);
    await expect(page.getByTestId('corner-info')).toBeVisible({ timeout: 20_000 });
    if (hint !== '') await expect(page.getByTestId('corner-bar')).toBeVisible({ timeout: 20_000 });
    // Long enough for a table link's arrival (the config, the tables) to have shown anything it would.
    await page.waitForTimeout(2500);
    await expect(page.locator('.drawer--bar[open]'), `${code}: no bar drawer`).toHaveCount(0);
    await expect(page.getByTestId('table-unknown'), `${code}: no «No trobem aquesta taula»`).toHaveCount(0);
    await expect(toast(page), `${code}: no toast`).not.toContainText(/taula/iu);
    expect(await savedTable(page), `${code}: no table saved`).toBeNull();
  }
});

test("the price poster's code opens the bar's menu with ordering on, and saves no table; with ordering off, the home", async ({ page }) => {
  await page.goto(`${PLAYER}#/26/t/preus-barra`);
  await expect(page.getByTestId('corner-info')).toBeVisible({ timeout: 20_000 });
  await page.waitForTimeout(2500);
  await expect(page.locator('.drawer--bar[open]'), 'ordering off: no bar drawer').toHaveCount(0);
  await expect(toast(page), 'ordering off: no toast').not.toContainText(/taula/iu);
  expect(await savedTable(page)).toBeNull();
  await page.goto('about:blank');
  await page.goto(`${PLAYER}?${comandesHint()}#/26/t/preus-barra`);
  await expect(page.locator('.drawer--bar[open] [data-testid="menu"]')).toBeVisible({ timeout: 20_000 });
  await page.waitForTimeout(1500);
  await expect(page.getByTestId('table-unknown'), 'no «No trobem aquesta taula»').toHaveCount(0);
  await expect(toast(page), 'no table toast').not.toContainText(/taula/iu);
  expect(await savedTable(page), 'no table saved').toBeNull();
});

test("the cloud serves a code's link as the app (dashes included), and the address settles on the home", async ({ page }) => {
  const opened = await page.goto(`${CLOUD}/26/t/extra-4`);
  expect(opened?.status()).toBe(200);
  await expect(page.getByTestId('corner-info')).toBeVisible({ timeout: 30_000 });
  await expect(page).toHaveURL(`${CLOUD}/26/`);
  await page.waitForTimeout(2000);
  await expect(page.locator('.drawer--bar[open]')).toHaveCount(0);
  await expect(page.getByTestId('table-unknown')).toHaveCount(0);
  expect(await savedTable(page)).toBeNull();
});

test("comandes's own table link still saves its table, with ordering on", async ({ page }) => {
  await page.goto(`${PLAYER}?${comandesHint()}#/26/t/k7m2q`);
  await expect(page.locator('.drawer--bar[open] [data-testid="menu"]')).toBeVisible({ timeout: 20_000 });
  await expect.poll(() => savedTable(page)).toBe('k7m2q');
});

/** The local cloud's `phone.qrOpened` rows since `sinceMs` (GET /api/activity: the dev bypass on 127.0.0.1). */
async function qrRows(sinceMs: number): Promise<Record<string, unknown>[]> {
  const response = await fetch(`${CLOUD}/api/activity?src=cloud&since=${String(sinceMs)}`);
  expect(response.status).toBe(200);
  return (await response.text())
    .split('\n')
    .filter(Boolean)
    .map((line) => JSON.parse(line) as Record<string, unknown>)
    .filter((row) => row['kind'] === 'phone.qrOpened');
}

test("each printed code the phone opens is one phone.qrOpened row in the cloud's activity log; comandes's own id and a reload add none (U303)", async ({ page }) => {
  const since = Date.now();
  await page.goto(`${CLOUD}/26/t/fora-2`);
  await expect(page.getByTestId('corner-info')).toBeVisible({ timeout: 30_000 });
  await expect.poll(async () => (await qrRows(since)).map((r) => r['code']), { timeout: 20_000 }).toEqual(['fora-2']);
  const [row] = await qrRows(since);
  expect(row).toMatchObject({ edition: '26', code: 'fora-2', qrKind: 'outside', label: 'Exterior', tableId: null, savedData: 'fresh', cards: 0, destination: null, sameTable: null, standalone: false });
  expect(Number(row?.['agoMs'])).toBeLessThan(20_000);
  // A reload is the home's address: nothing more. Then a table's code, on the same phone: its own row, the phone no longer new.
  await page.reload();
  await expect(page.getByTestId('corner-info')).toBeVisible({ timeout: 30_000 });
  await page.goto(`${CLOUD}/26/t/c2`);
  await expect(page.getByTestId('corner-info')).toBeVisible({ timeout: 30_000 });
  await expect.poll(async () => (await qrRows(since)).map((r) => r['code']), { timeout: 20_000 }).toEqual(['fora-2', 'c2']);
  expect((await qrRows(since))[1]).toMatchObject({ code: 'c2', qrKind: 'table', label: 'C2', tableId: 'cnxzc', savedData: 'kept', ordering: true });
  // comandes's own table link opens the app and sends nothing.
  await page.goto(`${CLOUD}/26/t/k7m2q`);
  await expect(page.getByTestId('corner-info')).toBeVisible({ timeout: 30_000 });
  await page.waitForTimeout(3000);
  expect((await qrRows(since)).map((r) => r['code'])).toEqual(['fora-2', 'c2']);
  // Nothing personal: no card numbers, no place, no phone id; the QR's own fields, the phone's counts and the show's place.
  for (const r of await qrRows(since)) {
    expect(Object.keys(r).sort()).toEqual(
      ['v', 'src', 'sessionId', 'seq', 'atMs', 'monoMs', 'gameId', 'kind', 'edition', 'code', 'qrKind', 'label', 'tableId', 'agoMs', 'savedData', 'cards', 'destination', 'sameTable', 'standalone', 'installed', 'ordering', 'openedAtMs', 'scene', 'round'].sort(),
    );
  }
});
