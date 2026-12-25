// A phone's own network connections: a small fetch over node:http and node:https (HTTP/1.1), with sockets nobody else
// uses. Node's own fetch would put a hundred phones on one HTTP/2 connection to Cloudflare, and keep using it when it dies
// without a word (the Wi-Fi changed): every call then times out for minutes. Here a call that times out takes its socket
// with it and the next one opens another, and a phone that loses its connection really closes its own.
import http from 'node:http';
import https from 'node:https';
import { Readable } from 'node:stream';
import type { ReadableStream } from 'node:stream/web';

/** Statuses whose answer has no body. */
const EMPTY: ReadonlySet<number> = new Set([204, 205, 304]);
/** Idle sockets go before a server closes them under a new request. */
const AGENT = { keepAlive: true, timeout: 4000 } as const;

export class Line {
  readonly #http = new http.Agent(AGENT);
  readonly #https = new https.Agent(AGENT);

  /** Closes every socket, at once. The next request opens a new one. */
  drop(): void {
    this.#http.destroy();
    this.#https.destroy();
  }

  /** fetch, as far as the client needs it: text bodies, a signal, a streamed answer. Redirects come back as they are. */
  fetch(url: URL, init: RequestInit): Promise<Response> {
    const secure = url.protocol === 'https:';
    const { body, signal } = init;
    if (body !== undefined && body !== null && typeof body !== 'string') return Promise.reject(new TypeError('Only text bodies'));
    return new Promise((resolve, reject) => {
      const request = (secure ? https : http).request(url, {
        method: init.method ?? 'GET',
        headers: Object.fromEntries(new Headers(init.headers)),
        agent: secure ? this.#https : this.#http,
        ...(signal === undefined || signal === null ? {} : { signal }),
      });
      // It stays for the errors after the answer began, which the body's reader hears about too.
      request.on('error', reject);
      request.once('response', (answer) => {
        const status = answer.statusCode ?? 0;
        const headers = new Headers();
        for (const [name, value] of Object.entries(answer.headers)) if (value !== undefined) headers.set(name, Array.isArray(value) ? value.join(', ') : value);
        if (EMPTY.has(status)) answer.resume();
        // node:stream/web's stream is the global one; only their type declarations differ.
        const stream = EMPTY.has(status) ? null : (Readable.toWeb(answer) as ReadableStream<Uint8Array>);
        resolve(new Response(stream, { status, headers }));
      });
      request.end(body ?? undefined);
    });
  }
}
