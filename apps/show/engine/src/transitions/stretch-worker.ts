/// <reference path="../../../night/rubberband-wasm.d.ts" />
// A stretch worker in the browser: the show process's (night/stretch-worker.ts) on a Web Worker. Its first message is the
// compiled Rubber Band module, the rest the pool's jobs.
import createRubberBand from '@echogarden/rubberband-wasm';
import { loadRubberBand } from '../audio/stretch/rbcore.ts';
import { serveStretchJobs } from '../audio/stretch/worker.ts';
import type { StretchRequest } from '../audio/stretch/pool.ts';

/** The worker's own scope: the pages' tsconfig types `self` as a window. */
const scope = self as unknown as { onmessage: ((event: MessageEvent) => void) | null; postMessage(message: unknown, transfer: Transferable[]): void };

scope.onmessage = (first: MessageEvent<WebAssembly.Module>) => {
  serveStretchJobs({
    onRequest: (listener) => (scope.onmessage = (event: MessageEvent<StretchRequest>) => listener(event.data)),
    reply: (reply, transfer) => scope.postMessage(reply, transfer),
  }, loadRubberBand(createRubberBand, first.data));
};
