// The Worker and the GameRoom, tested in workerd (Miniflare) with the real wrangler.jsonc. The dev Access bypass
// is on, as in `wrangler dev`; it only works on localhost URLs (test/node/access.test.ts covers the real checks).
import { cloudflareTest, readD1Migrations } from '@cloudflare/vitest-plugin';
import { defineConfig } from 'vitest/config';
import { generateVapidKeys } from './src/ordering/push-crypto.ts';

export default defineConfig(async () => {
  // ── Ordering through comandes (D401, D403, D404): the local D1 gets migrations/ordering/ (test/worker/ordering-setup.ts
  // applies them), and comandes's secrets, both environments' (src/ordering/secrets.ts), are test-only values, the
  // webhook secrets made afresh for each run: never real keys. ORDERING_DEV_HOSTS is pinned off: the workerd tests run the
  // deployed rule for comandes's hosts. Wrangler merges a .dev.vars beside wrangler.jsonc into these tests' env (CI copies
  // .dev.vars.example, which turns dev hosts on for `wrangler dev`), and these bindings win over it.
  const orderingMigrations = await readD1Migrations('migrations/ordering');
  const vapid = await generateVapidKeys();
  const webhookSecret = () => `whsec_${btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(24))))}`;
  const ordering = {
    ORDERING_DEV_HOSTS: 'false',
    ORDERING_MIGRATIONS: orderingMigrations,
    VAPID_PUBLIC_KEY: vapid.publicKey,
    VAPID_PRIVATE_KEY: vapid.privateKey,
    // Staging's (the tests' links are on staging). Its proof key is comandes's own test vectors' key.
    COMANDES_STAGING_SECRET_KEY: 'csk_test_vitest',
    COMANDES_STAGING_WEBHOOK_SECRET: webhookSecret(),
    COMANDES_STAGING_PROOF_KEY: 'cpr_0123456789abcdefghjkmnpqrstvwxyz',
    // Production's, each different from staging's.
    COMANDES_SECRET_KEY: 'csk_test_vitest_production',
    COMANDES_WEBHOOK_SECRET: webhookSecret(),
    COMANDES_PROOF_KEY: 'cpr_vitestproductionproofkey0000000',
  };
  // ── end of ordering ──
  return {
    plugins: [
      cloudflareTest({
        wrangler: { configPath: './wrangler.jsonc' },
        miniflare: {
          bindings: {
            ACCESS_DEV: 'true',
            ...ordering,
          },
          // A local R2 bucket for the media sync (deployed, it's off until the user creates the bucket).
          r2Buckets: ['MEDIA'],
          // The static files the GameRoom reads for ordering: only cards/card-types.json, the 2026 card types' prices
          // (dist/ has none in tests).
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
