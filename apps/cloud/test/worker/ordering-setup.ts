// Before each workerd test file: the local quina-ordering D1 gets its migrations (vitest.config.ts reads them from
// migrations/ordering/). Applying them twice is harmless: D1 records which ran.
import { applyD1Migrations, env } from 'cloudflare:test';

await applyD1Migrations(env.ORDERING_DB, env.ORDERING_MIGRATIONS);
