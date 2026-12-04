// Preloaded into every test file of the Mac app's suite (`node --test --import ./supervisor/test-exit.ts`, package.json):
// a file whose tests have all ended but whose process stays up (a supervisor, a server or a child left running by a
// test that failed in its own setup) fails, naming what keeps it alive, instead of holding the run for good (4 Dec
// 2026: link-restart.test.ts held one for 5 hours). Not --test-force-exit: that exits as the last test ends, and on a
// loaded machine it lost a whole file's results on their way to the runner (view.test.ts's 24 tests, counted as
// nothing, the run green).
import { after } from 'node:test';

/** Long enough for what a test's teardown leaves to end by itself (a child's exit, a socket's close). */
export const AFTER_TESTS_GRACE_MS = 10_000;

after(() => {
  setTimeout(() => {
    console.error(`still running ${AFTER_TESTS_GRACE_MS / 1000} s after its tests ended, held by: ${process.getActiveResourcesInfo().join(', ')}`);
    process.exit(1);
  }, AFTER_TESTS_GRACE_MS).unref();
});
