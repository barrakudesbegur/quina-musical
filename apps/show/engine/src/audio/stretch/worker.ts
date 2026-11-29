// The worker side of the stretch pool, host-free: the host's worker entry gives it its message port and a loaded
// Rubber Band module (one per worker), and it runs each job as it comes.
import type { StretchReply, StretchRequest } from './pool.ts';
import { stretch, type RubberBandModule } from './rbcore.ts';

/** The worker's end of its channel to the pool. */
export interface StretchWorkerScope {
  onRequest(listener: (request: StretchRequest) => void): void;
  /** `transfer`: the output buffers, moved rather than copied. */
  reply(reply: StretchReply, transfer: ArrayBuffer[]): void;
}

export function serveStretchJobs(scope: StretchWorkerScope, module: Promise<RubberBandModule>): void {
  scope.onRequest(async ({ id, job }) => {
    try {
      const chans = stretch(await module, job);
      scope.reply({ id, ok: true, chans }, chans.map((c) => c.buffer));
    } catch (error) {
      scope.reply({ id, ok: false, error: String(error instanceof Error ? error.message : error) }, []);
    }
  });
}
