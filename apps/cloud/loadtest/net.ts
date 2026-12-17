// One simulated phone's HTTP: its own connection, as a phone has (HTTP/2 over TLS to the deployed Worker, HTTP/1.1 to
// `wrangler dev`), so a room of phones is a room of TLS handshakes. And what came back, counted by kind of request.
import http from 'node:http';
import http2 from 'node:http2';
import zlib from 'node:zlib';

/** Where an unwanted answer came from: our Worker, or Cloudflare in front of it (a limit that one machine playing 400
 * phones can trip, and 400 phones on their own networks don't: the run is then inconclusive, not failed). */
export type FailureSource = 'ours' | 'cloudflare' | 'network';

export interface Answer {
  status: number;
  headers: Record<string, string>;
  /** As they came (compressed). */
  bytes: number;
  body: Buffer;
  /** To the first byte of the answer's headers, and to its end. */
  headersMs: number;
  ms: number;
}

/** What a request is, for the counts: its path with numbers and hashes taken out. `worker`: it runs the Worker (billed). */
export function kindOf(path: string): { kind: string; worker: boolean } {
  const p = path.split('?')[0] as string;
  if (p.startsWith('/media/')) return { kind: 'logo /media/*', worker: true };
  if (p === '/ordering.json' || p === '/card-prices.json' || p.startsWith('/api/')) return { kind: p, worker: true };
  if (/^\/\d{2}(\/|$)/.test(p)) return { kind: 'page /26/<card>', worker: true };
  if (p.startsWith('/assets/covers/')) return { kind: 'cover (static)', worker: false };
  if (p.startsWith('/assets/')) return { kind: 'build file (static)', worker: false };
  if (p.startsWith('/icons/') || p === '/player.webmanifest') return { kind: 'icon (static)', worker: false };
  return { kind: `${p} (static)`, worker: false };
}

/** Who refused: Cloudflare's own pages carry `cf-mitigated` (a challenge, a block) or one of its 1xxx error codes. */
export function failureSource(status: number, headers: Record<string, string | undefined>, body: string): FailureSource {
  if (status === 0) return 'network';
  if (headers['cf-mitigated'] !== undefined) return 'cloudflare';
  if (/error code: 10(15|20|10)\b/i.test(body) || (status === 429 && !/massa|too many/i.test(body))) return 'cloudflare';
  return 'ours';
}

/** The request met a kept connection that was already going away. */
class StaleConnection extends Error {}

const UA = 'Mozilla/5.0 (quina-loadtest)';

export class PhoneHttp {
  private readonly origin: string;
  private readonly agent: http.Agent | null;
  private session: http2.ClientHttp2Session | null = null;
  /** Requests this connection answered: a failure on one that did is a kept connection going away. */
  private answered = 0;

  constructor(origin: string) {
    this.origin = origin;
    // A browser opens at most six HTTP/1.1 connections to a host.
    this.agent = origin.startsWith('https:') ? null : new http.Agent({ keepAlive: true, maxSockets: 6 });
  }

  /** GET `path`; a network failure is status 0. `keep`: the body is kept (decoded), else only counted. */
  async get(path: string, { keep = false, headers = {}, timeoutMs = 30_000 }: { keep?: boolean; headers?: Record<string, string>; timeoutMs?: number } = {}): Promise<Answer> {
    const startedAt = performance.now();
    const all = { 'user-agent': UA, 'accept-encoding': 'gzip, br', ...headers };
    const ask = () => (this.agent === null ? this.viaH2(path, all, keep, timeoutMs, startedAt) : this.viaH1(path, all, keep, timeoutMs, startedAt));
    try {
      // A kept connection the server closed under the request: a browser asks again on a new one, and so does this.
      return await ask().catch((error: unknown) => (error instanceof StaleConnection ? ask() : Promise.reject(error as Error)));
    } catch (error) {
      const ms = performance.now() - startedAt;
      return { status: 0, headers: { error: error instanceof Error ? error.message : String(error) }, bytes: 0, body: Buffer.alloc(0), headersMs: ms, ms };
    }
  }

  close(): void {
    this.agent?.destroy();
    this.session?.destroy();
    this.session = null;
  }

  private viaH1(path: string, headers: Record<string, string>, keep: boolean, timeoutMs: number, startedAt: number): Promise<Answer> {
    return new Promise((resolve, reject) => {
      const request = http.get(`${this.origin}${path}`, { agent: this.agent ?? undefined, headers, timeout: timeoutMs }, (response) => {
        const headersMs = performance.now() - startedAt;
        const flat = Object.fromEntries(Object.entries(response.headers).map(([k, v]) => [k, String(v)]));
        collect(response, keep || (response.statusCode ?? 0) >= 400, flat).then(({ bytes, body }) => resolve({ status: response.statusCode ?? 0, headers: flat, bytes, body, headersMs, ms: performance.now() - startedAt }), reject);
      });
      let timedOut = false;
      request.on('timeout', () => {
        timedOut = true;
        request.destroy(new Error(`no answer in ${String(timeoutMs)} ms`));
      });
      request.on('error', (error) => reject(request.reusedSocket && !timedOut ? new StaleConnection(error.message) : error));
    });
  }

  private viaH2(path: string, headers: Record<string, string>, keep: boolean, timeoutMs: number, startedAt: number): Promise<Answer> {
    if (this.session === null || this.session.closed || this.session.destroyed) {
      const session = http2.connect(this.origin);
      session.on('error', () => {}); // each request on it fails by itself
      session.on('close', () => {
        if (this.session === session) this.session = null;
      });
      this.session = session;
      this.answered = 0;
    }
    const session = this.session;
    return new Promise((resolve, reject) => {
      const stream = session.request({ ':path': path, ...headers });
      let timedOut = false;
      stream.setTimeout(timeoutMs, () => {
        timedOut = true;
        stream.destroy(new Error(`no answer in ${String(timeoutMs)} ms`));
      });
      stream.on('error', (error) => {
        const stale = this.answered > 0 && !timedOut;
        if (stale && this.session === session) this.session = null; // the next request opens its own
        reject(stale ? new StaleConnection(error.message) : error);
      });
      stream.on('response', (got) => {
        const headersMs = performance.now() - startedAt;
        const flat = Object.fromEntries(Object.entries(got).map(([k, v]) => [k, String(v)]));
        const status = Number(got[':status'] ?? 0);
        this.answered += 1;
        collect(stream, keep || status >= 400, flat).then(({ bytes, body }) => resolve({ status, headers: flat, bytes, body, headersMs, ms: performance.now() - startedAt }), reject);
      });
    });
  }
}

async function collect(stream: NodeJS.ReadableStream, keep: boolean, headers: Record<string, string>): Promise<{ bytes: number; body: Buffer }> {
  let bytes = 0;
  const chunks: Buffer[] = [];
  for await (const chunk of stream) {
    const buffer = chunk as Buffer;
    bytes += buffer.length;
    if (keep) chunks.push(buffer);
  }
  let body = Buffer.concat(chunks);
  if (keep && body.length > 0) {
    if (headers['content-encoding'] === 'gzip') body = zlib.gunzipSync(body);
    else if (headers['content-encoding'] === 'br') body = zlib.brotliDecompressSync(body);
  }
  return { bytes, body };
}

/** Every answer of the run, by kind. */
export class HttpLog {
  readonly kinds = new Map<string, { worker: boolean; count: number; bytes: number; ms: number[]; edgeHits: number; missedAtMs: number[]; readAtMs: number[]; askedAtMs: number[] }>();
  readonly failures: { path: string; status: number; source: FailureSource; detail: string }[] = [];

  add(path: string, answer: Answer): void {
    const { kind, worker } = kindOf(path);
    const entry = this.kinds.get(kind) ?? { worker, count: 0, bytes: 0, ms: [], edgeHits: 0, missedAtMs: [], readAtMs: [], askedAtMs: [] };
    this.kinds.set(kind, entry);
    entry.count += 1;
    entry.bytes += answer.bytes;
    entry.ms.push(answer.ms);
    if (worker) entry.askedAtMs.push(performance.now() - answer.ms);
    if (answer.headers['cf-cache-status'] === 'HIT') entry.edgeHits += 1;
    else if (worker && answer.status !== 0) entry.missedAtMs.push(performance.now() - answer.ms);
    if (answer.headers['x-loadtest-read'] === '1') entry.readAtMs.push(performance.now() - answer.ms);
    if (answer.status === 200 || answer.status === 304) return;
    const body = answer.status === 0 ? (answer.headers.error ?? '') : answer.body.toString('utf8');
    this.failures.push({ path, status: answer.status, source: failureSource(answer.status, answer.headers, body), detail: body.replace(/\s+/g, ' ').slice(0, 120) });
  }

  get workerRequests(): number {
    return [...this.kinds.values()].reduce((sum, k) => sum + (k.worker ? k.count : 0), 0);
  }

  get bytes(): number {
    return [...this.kinds.values()].reduce((sum, k) => sum + k.bytes, 0);
  }
}
