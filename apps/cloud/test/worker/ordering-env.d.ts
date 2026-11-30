// The test-only binding vitest.config.ts adds for the ordering pushes' local D1.
declare namespace Cloudflare {
  interface Env {
    /** migrations/ordering/, read by vitest.config.ts. */
    ORDERING_MIGRATIONS: import('cloudflare:test').D1Migration[];
  }
}
