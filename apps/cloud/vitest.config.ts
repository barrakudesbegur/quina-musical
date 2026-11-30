// The Worker and the GameRoom, tested in workerd (Miniflare) with the real wrangler.jsonc. The dev Access bypass
// is on, as in `wrangler dev`; it only works on localhost URLs (test/node/access.test.ts covers the real checks).
import { cloudflareTest, readD1Migrations } from '@cloudflare/vitest-plugin';
import { defineConfig } from 'vitest/config';
import { generateVapidKeys } from './src/ordering/push-crypto.ts';

export default defineConfig(async () => {
  // ── Ordering pushes (D401): the local D1 gets migrations/ordering/ (test/worker/ordering-setup.ts applies them), and
  // the pushes' secrets are test-only values made afresh for each run, never real keys. ORDERING_DEV_HOSTS stays unset:
  // the workerd tests run the deployed rule for comandes's hosts.
  const orderingMigrations = await readD1Migrations('migrations/ordering');
  const vapid = await generateVapidKeys();
  const webhookSecret = `whsec_${btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(24))))}`;
  // comandes's proof key for the phones' customerProof: a test-only cpr_ key (comandes's own test vectors' key).
  const proofKey = 'cpr_0123456789abcdefghjkmnpqrstvwxyz';
  const ordering = { ORDERING_MIGRATIONS: orderingMigrations, VAPID_PUBLIC_KEY: vapid.publicKey, VAPID_PRIVATE_KEY: vapid.privateKey, COMANDES_WEBHOOK_SECRET: webhookSecret, COMANDES_PROOF_KEY: proofKey };
  // ── end of ordering pushes ──
  return {
    plugins: [
      cloudflareTest({
        wrangler: { configPath: './wrangler.jsonc' },
        // A local R2 bucket for the media sync (deployed, it's off until the user creates the bucket).
        miniflare: {
          bindings: {
            ACCESS_DEV: 'true',
            ...ordering,
            // ---- Ordering through comandes (agent B): a test secret key, and the static files the GameRoom reads (only
            // cards/card-types.json, the 2026 card types' prices: dist/ has none in tests) ----
            COMANDES_SECRET_KEY: 'csk_test_vitest',
          },
          r2Buckets: ['MEDIA'],
          assets: { directory: new URL('./test/fixtures/assets', import.meta.url).pathname, binding: 'ASSETS' },
        },
      }),
    ],
    test: {
      include: ['test/worker/**/*.test.ts'],
      setupFiles: ['test/worker/ordering-setup.ts'],
    },
  };
});
