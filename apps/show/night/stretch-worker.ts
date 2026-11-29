// A stretch worker in the show process (worker_threads): one Rubber Band instance from the module the pool compiled,
// serving the pool's jobs (engine/src/audio/stretch/worker.ts).
import { parentPort, workerData } from 'node:worker_threads';
import createRubberBand from '@echogarden/rubberband-wasm';
import { loadRubberBand } from '../engine/src/audio/stretch/rbcore.ts';
import { serveStretchJobs } from '../engine/src/audio/stretch/worker.ts';
import type { StretchRequest } from '../engine/src/audio/stretch/pool.ts';

const port = parentPort;
if (!port) throw new Error('stretch-worker.ts runs as a worker thread');
const { module } = workerData as { module: WebAssembly.Module };
serveStretchJobs({
  onRequest: (listener) => port.on('message', (request: StretchRequest) => listener(request)),
  reply: (reply, transfer) => port.postMessage(reply, transfer),
}, loadRubberBand(createRubberBand, module));
