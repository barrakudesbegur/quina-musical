// The Blend's stretch pool in Node (D348): Rubber Band's WebAssembly compiled once here, one worker_threads worker per
// thread, each instantiating it (no shared memory, so no cross-origin isolation or SharedArrayBuffer).
import { readFile } from 'node:fs/promises';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { Worker } from 'node:worker_threads';
import { StretchPool, type StretchReply, type StretchWorker } from '../engine/src/audio/stretch/pool.ts';

const WORKER = new URL('./stretch-worker.ts', import.meta.url);

/** As tools/prep/steps/rubberband.py's _workers(): the performance cores, at most 8. */
export function defaultStretchThreads(): number {
  return Math.max(1, Math.min(8, os.availableParallelism() - 2));
}

/** The package's .wasm, compiled. */
export async function compileRubberBand(): Promise<WebAssembly.Module> {
  const file = fileURLToPath(import.meta.resolve('@echogarden/rubberband-wasm/rubberband.wasm'));
  return WebAssembly.compile(await readFile(file));
}

function nodeWorker(module: WebAssembly.Module): StretchWorker {
  const worker = new Worker(WORKER, { workerData: { module } });
  return {
    post: (request) => worker.postMessage(request),
    onReply: (listener) => worker.on('message', (reply: StretchReply) => listener(reply)),
    onFailure: (listener) => {
      worker.on('error', listener);
      worker.on('exit', (code) => listener(new Error(`stretch worker exited (${code})`)));
    },
    terminate: () => void worker.terminate(),
  };
}

export async function nodeStretchPool(threads = defaultStretchThreads()): Promise<StretchPool> {
  const module = await compileRubberBand();
  return new StretchPool(() => nodeWorker(module), threads);
}
