// The ordering e2e's one stack (`npm run test:e2e:ordering`, playwright.config.ts here), started once for every spec by
// global-setup.ts on three ports in a row (ORDERING_E2E_PORT, 8850 by default):
// - port + 0, the comandes mock (tools/comandes-mock) in this process: fake payments, or Stripe's sandbox with
//   ORDERING_E2E_STRIPE=real (ORDERING_E2E_STRIPE_KEY_FILE: a file with the pk_test_…; ORDERING_E2E_STRIPE_PMC: the
//   sandbox's payment method configuration, else its default one); its signed webhooks go to the local cloud;
// - port + 1, the player's Vite dev server (`/player/`, ordering through the mock by the `&comandes=` hint);
// - port + 2, the local cloud (`wrangler dev`) serving the show's fresh build at the site's root, with the mock's
//   secret key, webhook secret and proof key, a fresh VAPID pair, a Game whose doors are open and its comandes link
//   saved through Admin's API, so /ordering.json names the mock's event (the production path: the service worker,
//   «Avisa'm», the table link offline).
// The specs read the addresses from here; each one resets the mock (`POST /_mock/reset`) before its tests.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createServer, type ViteDevServer } from 'vite';
import { PROTOCOL_VERSION } from '../../../packages/protocol/index.ts';
import { signWebhook } from '../../../packages/comandes/webhooks.ts';
import { startDevServer, type DevServer } from '../../../apps/cloud/loadtest/dev-server.ts';
import { generateVapidKeys } from '../../../apps/cloud/src/ordering/push-crypto.ts';
import { NIGHT_PLAN, nightJournal } from '../../../apps/cloud/test/support/night-plan.ts';
import { savePlan } from '../../../apps/cloud/test/support/plan.ts';
import { defaultDesignDir } from '../../comandes-mock/design.ts';
import { MOCK_CLIENT_KEY, MOCK_PROOF_KEY, MOCK_SECRET_KEY, SEED } from '../../comandes-mock/seed.ts';
import { startMock, type MockServer } from '../../comandes-mock/server.ts';
import { publishableKeyFrom, stripeCli } from '../../comandes-mock/stripe.ts';

export const REPO = path.resolve(import.meta.dirname, '../../..');
const PORT = Number(process.env['ORDERING_E2E_PORT'] ?? 8850);
/** The mock's origin (its control API at /_mock), and comandes's API on it. */
export const MOCK = `http://localhost:${String(PORT)}`;
export const API = `${MOCK}/v1`;
/** The player on the Vite dev server. */
export const PLAYER = `http://localhost:${String(PORT + 1)}/player/`;
/** The local cloud: the player at /26/, /ordering.json, /push/subscriptions, /hooks/comandes. */
export const CLOUD = `http://127.0.0.1:${String(PORT + 2)}`;
/** Real Stripe test mode (the sandbox, through the logged-in Stripe CLI) instead of the fake payments. */
export const REAL_STRIPE = process.env['ORDERING_E2E_STRIPE'] === 'real';
/** Where every spec's screenshots go, each named after its spec (f-, g-, h-, i-). */
export const SHOTS = process.env['ORDERING_E2E_SHOTS'] ?? path.join(REPO, 'tools/e2e/results/ordering-shots');
/** The Game the cloud plays, with its doors open. */
export const GAME = 'g-ordering-e2e';
/** The fake bank's and Bizum's times, short (r-redsys.spec.ts): an answer in 1,5 s, 6 s to accept, a late payment in 3 s. */
export const BANK = { bizumAnswerMs: 1500, bizumTtlMs: 6000, bizumLapseMs: 9000, payLaterMs: 3000 } as const;
/** A test-only webhook secret, shared by the mock (it signs) and the cloud (it verifies). */
export const WEBHOOK_SECRET = `whsec_${Buffer.from('quina-ordering-e2e-webhook-secret').toString('base64')}`;
/** The player with ordering through the mock (development's hint). */
export const comandesHint = (): string => `comandes=${encodeURIComponent(API)}`;

/** The laptop's link on /ws/show: its hello for the Game, then the journal up to the doors. */
async function openTheDoors(cloud: DevServer): Promise<void> {
  const ws = new WebSocket(`${cloud.ws}/ws/show`);
  const inbox: { type: string }[] = [];
  ws.addEventListener('message', (event) => inbox.push(JSON.parse(String(event.data)) as { type: string }));
  await new Promise((resolve, reject) => {
    ws.addEventListener('open', resolve, { once: true });
    ws.addEventListener('error', reject, { once: true });
  });
  const next = async (type: string): Promise<void> => {
    for (let i = 0; i < 200 && !inbox.some((m) => m.type === type); i += 1) await new Promise((resolve) => setTimeout(resolve, 100));
    const at = inbox.findIndex((m) => m.type === type);
    if (at === -1) throw new Error(`the cloud never sent ${type}`);
    inbox.splice(0, at + 1);
  };
  ws.send(JSON.stringify({ v: PROTOCOL_VERSION, type: 'link.hello', clientId: 'ordering-e2e-laptop', gameId: GAME, lastSeq: 0, sentAtMs: Date.now() }));
  await next('cloud.welcome');
  const { builder, at } = nightJournal(GAME);
  ws.send(JSON.stringify({ v: PROTOCOL_VERSION, type: 'link.journal', gameId: GAME, entries: builder.entries.slice(0, at.get('doors')), sentAtMs: Date.now() }));
  await next('cloud.ack');
  ws.close();
}

async function startPayments(): Promise<Parameters<typeof startMock>[0]['payments']> {
  if (!REAL_STRIPE) return 'fake';
  const file = process.env['ORDERING_E2E_STRIPE_KEY_FILE'];
  const publishableKey = file === undefined ? null : publishableKeyFrom(fs.readFileSync(file, 'utf8'));
  if (publishableKey === null) throw new Error('ORDERING_E2E_STRIPE=real needs ORDERING_E2E_STRIPE_KEY_FILE: a file with the sandbox’s pk_test_…');
  return {
    cli: stripeCli(),
    publishableKey,
    paymentMethodConfiguration: process.env['ORDERING_E2E_STRIPE_PMC'] ?? null,
    onLiveMode: (what) => {
      throw new Error(`Stripe answered in live mode (${what}): the e2e runs in the sandbox only`);
    },
  };
}

/** Builds the show, then starts the mock, the dev server and the cloud; resolves to the stop. */
export async function startOrderingStack(log: (line: string) => void = console.log): Promise<() => Promise<void>> {
  const stops: (() => Promise<void>)[] = [];
  const stop = async (): Promise<void> => {
    for (const each of stops.reverse()) await each().catch((error: unknown) => log(`stopping: ${String(error)}`));
  };
  try {
    const started = Date.now();
    execFileSync('npm', ['run', 'build'], { cwd: path.join(REPO, 'apps/show'), stdio: 'ignore' });
    const assets = fs.mkdtempSync(path.join(os.tmpdir(), 'quina-ordering-e2e-assets-'));
    stops.push(() => Promise.resolve(fs.rmSync(assets, { recursive: true, force: true })));
    execFileSync(process.execPath, ['scripts/assets.ts', '--repertoire', 'default', '--ui', path.join(REPO, 'apps/show/dist'), '--out', assets], { cwd: path.join(REPO, 'apps/cloud'), stdio: 'ignore' });
    log(`ordering e2e: the show built and assembled (${String(Math.round((Date.now() - started) / 1000))} s)`);

    const design = defaultDesignDir();
    const mock: MockServer = await startMock({
      port: PORT,
      designDir: fs.existsSync(path.join(design, 'illustrations')) ? design : null,
      payments: await startPayments(),
      webhook: { url: `${CLOUD}/hooks/comandes`, secret: WEBHOOK_SECRET, sign: signWebhook },
      webhookRetryDelaysMs: [250, 500, 1000],
      bank: BANK,
    });
    stops.push(() => mock.close());

    // The fonts and the rest of the install come from the workspace's node_modules, wherever it really lives (an
    // agent's worktree links to another); the dependency cache is this run's own, never another checkout's.
    const installed = path.dirname(fs.realpathSync(path.join(REPO, 'node_modules/@fontsource')));
    const vite: ViteDevServer = await createServer({
      configFile: path.join(REPO, 'apps/show/vite.config.ts'),
      cacheDir: path.join(REPO, 'tools/e2e/results/.vite-ordering'),
      server: { port: PORT + 1, strictPort: true, host: 'localhost', fs: { allow: [REPO, installed] } },
      logLevel: 'warn',
    });
    await vite.listen();
    stops.push(() => vite.close());

    const vapid = await generateVapidKeys();
    const cloud = await startDevServer({
      port: PORT + 2,
      assets,
      vars: {
        // The local mock counts as comandes's staging (ORDERING_DEV_HOSTS, set by startDevServer), so its keys go under
        // the staging names; the production names stay unset, as on a cloud that only ever talks to staging.
        COMANDES_STAGING_SECRET_KEY: MOCK_SECRET_KEY,
        COMANDES_STAGING_WEBHOOK_SECRET: WEBHOOK_SECRET,
        COMANDES_STAGING_PROOF_KEY: MOCK_PROOF_KEY,
        VAPID_PUBLIC_KEY: vapid.publicKey,
        VAPID_PRIVATE_KEY: vapid.privateKey,
      },
    });
    stops.push(() => cloud.stop());
    const plan = await savePlan(cloud.http, NIGHT_PLAN);
    if (plan.status !== 200) throw new Error(`the cloud refused the plan: ${String(plan.status)}`);
    await openTheDoors(cloud);
    const link = { enabled: true, apiBase: API, clientKey: MOCK_CLIENT_KEY, eventId: SEED.eventId, cardEntries: { normal: SEED.cards.normal.entryId, especial: SEED.cards.special.entryId } };
    const saved = await fetch(`${cloud.http}/api/ordering/link`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(link) });
    if (saved.status !== 200) throw new Error(`the cloud refused the comandes link: ${String(saved.status)} ${await saved.text()}`);
    log(`ordering e2e: mock ${MOCK} (${REAL_STRIPE ? 'Stripe sandbox' : 'fake payments'}), player ${PLAYER}, cloud ${CLOUD} (${String(Math.round((Date.now() - started) / 1000))} s)`);
    return stop;
  } catch (error) {
    await stop();
    throw error;
  }
}
