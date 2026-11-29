// Offline renders in Node (node-web-audio-api): its OfflineAudioContext now and then refuses a suspend asked before
// startRendering() (engine/src/offline-render.ts SuspendRaced). A render that raced is rendered again from scratch,
// up to six times; `render` must build its own context each time.
import { SuspendRaced } from '../../engine/src/offline-render.ts';

export const SUSPEND_ATTEMPTS = 6;

/** `render()` until no suspend raced; how many times one did comes back with the result. */
export async function renderWithSuspends<T>(render: () => Promise<T>, attempts = SUSPEND_ATTEMPTS): Promise<{ result: T; races: number }> {
  let races = 0;
  for (;;) {
    try {
      return { result: await render(), races };
    } catch (error) {
      if (!(error instanceof SuspendRaced) || ++races >= attempts) throw error;
    }
  }
}
