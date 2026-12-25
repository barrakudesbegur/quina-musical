// The engine's `fetch` in the show process (D348). The engine loads everything by the relay's relative URLs (/audio,
// /analysis, /data, /stems, /signatures, /snippets, /fx, /stingers, /holdaudio, /intervalaudio, /voiceaudio, /cards,
// /cloud); here they read the files the relay would serve, through the relay's own route table
// (relay/media-routes.ts), so the engine and the pages never disagree on what a URL is. GET /api/repertoire answers
// as the relay does. Any other URL goes to Node's own fetch.
import fsp from 'node:fs/promises';
import type { MediaRoutes } from '../../../../relay/media-routes.ts';
import { mimeOf } from '../../../../relay/media-routes.ts';

export interface MediaFetchOptions {
  routes: MediaRoutes;
  /** The repertoire's name (GET /api/repertoire). */
  repertoire: string;
  /** Where every other URL goes (Node's own fetch). */
  fallback?: typeof fetch;
}

const urlOf = (input: string | URL | Request): string => (typeof input === 'string' ? input : input instanceof URL ? input.href : input.url);

/** Bytes [from, to] of a file (`to` included, clamped to its end), as the relay answers a Range request. */
async function part(file: string, from: number, to: number): Promise<Response> {
  const handle = await fsp.open(file);
  try {
    const { size } = await handle.stat();
    if (from >= size) return new Response('range not satisfiable', { status: 416, headers: { 'content-range': `bytes */${size}` } });
    const end = Math.min(to, size - 1);
    const bytes = new Uint8Array(end - from + 1);
    await handle.read(bytes, 0, bytes.length, from);
    return new Response(bytes, { status: 206, headers: { 'content-type': mimeOf(file), 'content-length': String(bytes.length), 'content-range': `bytes ${from}-${end}/${size}` } });
  } finally {
    await handle.close();
  }
}

/** A fetch that answers the relay's relative URLs from the files behind them. */
export function mediaFetch({ routes, repertoire, fallback = globalThis.fetch }: MediaFetchOptions): typeof fetch {
  return async (input, init) => {
    const url = urlOf(input);
    if (!url.startsWith('/')) return fallback(input, init);
    const method = (init?.method ?? 'GET').toUpperCase();
    const { pathname } = new URL(url, 'http://show.local');
    if (method !== 'GET' && method !== 'HEAD') return new Response(`${method} ${pathname}: not in the show process`, { status: 405 });
    if (pathname === '/api/repertoire') return Response.json({ name: repertoire });
    const target = routes(pathname);
    if (!target?.file) return new Response('not found', { status: 404 });
    try {
      const range = /^bytes=(\d+)-(\d*)$/.exec(new Headers(init?.headers).get('range') ?? '');
      if (range) return await part(target.file, Number(range[1]), range[2] ? Number(range[2]) : Infinity);
      const bytes = await fsp.readFile(target.file);
      return new Response(method === 'HEAD' ? null : bytes, { headers: { 'content-type': mimeOf(target.file), 'content-length': String(bytes.length) } });
    } catch {
      return new Response('not found', { status: 404 });
    }
  };
}
