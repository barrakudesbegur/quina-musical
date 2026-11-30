// The player's ordering through comandes (D401), end to end: `npm run test:e2e:ordering`. One stack for every spec
// (stack.ts: the comandes mock, the player's dev server and the local cloud, started by global-setup.ts on
// ORDERING_E2E_PORT and the two after it, 8850–8852 by default), one phone at a time, headless Chrome with touch at
// phone sizes. Not part of `npm run test:e2e` (tools/e2e/playwright.config.ts leaves this folder out).
//   npm run test:e2e:ordering                       every spec
//   npm run test:e2e:ordering -- h-orders.spec.ts   one of them
//   ORDERING_E2E_STRIPE=real ORDERING_E2E_STRIPE_KEY_FILE=<file with pk_test_…> npm run test:e2e:ordering -- g-checkout
//                                                   the Cistella with Stripe's own fields, in the sandbox
import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: '.',
  testMatch: '*.spec.ts',
  globalSetup: './global-setup.ts',
  // One mock, one cloud: the specs reset and read them, so one test at a time.
  workers: 1,
  fullyParallel: false,
  timeout: 120_000,
  expect: { timeout: 15_000 },
  reporter: process.env.CI ? [['list'], ['html', { open: 'never', outputFolder: '../report-ordering' }]] : 'list',
  outputDir: '../results/ordering',
  use: {
    channel: process.env.PLAYWRIGHT_BROWSERS === 'bundled' ? undefined : 'chrome',
    headless: true,
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    hasTouch: true,
    isMobile: true,
    // Never a sound out loud: the player's cues play into a fake sink.
    launchOptions: { args: ['--disable-audio-output'] },
    // A control that never becomes actionable fails in seconds, not at the test's timeout.
    actionTimeout: 15_000,
    // A failed test's trace without DOM snapshots: their network capture waits for the comandes streams (SSE) to end,
    // which they never do, so saving the trace hung each failure for minutes. The screenshots and steps stay.
    trace: { mode: 'retain-on-failure', snapshots: false, screenshots: true, sources: true },
  },
});
