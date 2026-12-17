// The Blend's stretch pool in the browser: the show process's renderer (night/stretch-pool.ts: Rubber Band in WebAssembly,
// one instance per worker) on Web Workers, so the playground stretches B as the night does and needs no Python.
import wasmUrl from '@echogarden/rubberband-wasm/rubberband.wasm?url';
import { StretchPool, type StretchReply, type StretchWorker } from '../audio/stretch/pool.ts';

function webWorker(module: WebAssembly.Module): StretchWorker {
  const worker = new Worker(new URL('./stretch-worker.ts', import.meta.url), { type: 'module' });
  worker.postMessage(module);
  return {
    post: (request) => worker.postMessage(request),
    onReply: (listener) => worker.addEventListener('message', (event: MessageEvent<StretchReply>) => listener(event.data)),
    onFailure: (listener) => worker.addEventListener('error', (event) => listener(new Error(event.message || 'the stretch worker failed'))),
    terminate: () => worker.terminate(),
  };
}

export async function webStretchPool(): Promise<StretchPool> {
  const response = await fetch(wasmUrl);
  if (!response.ok) throw new Error(`${wasmUrl}: HTTP ${response.status}`);
  const module = await WebAssembly.compile(await response.arrayBuffer());
  return new StretchPool(() => webWorker(module), Math.max(1, Math.min(4, navigator.hardwareConcurrency - 2)));
}
