// The laptop's https address (D684, @quina/protocol lan-address.ts): a second listener, one port above the relay's, that
// hands every request and upgrade to the relay's own handlers. The http one is never touched: nothing here can stop it
// or slow it, and with no certificate in <home>/lan-https/ none of this runs.
//   tls.pem      the private key and the certificate's chain (0600), written by the supervisor (apps/mac/supervisor/
//                lan-https.ts) or by hand. Never logged, never served.
//   names.json   the addresses whose DNS name exists. One that isn't there is never looked up: the hotspot would keep the
//                "no such name" for half an hour.
// The address is offered to the consoles (`relay.secure`) only while this laptop has just proved it: its name says its
// address now, asked through the hotspot's own DNS, and the listener answers there with a certificate good for that name.
import { X509Certificate, createPrivateKey } from 'node:crypto';
import dns from 'node:dns';
import fs from 'node:fs';
import type http from 'node:http';
import https from 'node:https';
import path from 'node:path';
import type { Duplex } from 'node:stream';
import { SECURE_CHECK_PATH, lanName, secureOrigin, securePort } from '@quina/protocol';

export const secureDir = (home: string): string => path.join(home, 'lan-https');
export const tlsFile = (dir: string): string => path.join(dir, 'tls.pem');
export const namesFile = (dir: string): string => path.join(dir, 'names.json');

/** A certificate about to run out isn't offered: a tablet that starts with it must reach the end of the night. */
const MIN_LEFT_MS = 24 * 3600_000;
const LOOK_EVERY_MS = 10_000;
/** The whole proof is repeated this often. */
const CHECK_EVERY_MS = 30_000;
/** One lost answer on a busy hotspot takes nothing away: the offer goes after this many failures in a row. */
const FAILURES = 2;
const ANSWER_MS = 4000;

export interface SecureOptions {
  dir: string;
  host: string;
  /** The relay's http port. */
  port: number;
  request: http.RequestListener;
  upgrade: (req: http.IncomingMessage, socket: Duplex, head: Buffer) => void;
  /** The address the consoles reach the laptop on now, or null. */
  address: () => Promise<string | null>;
  /** The offer changed. */
  offer: (url: string | null) => void;
  log: (line: string) => void;
  /** Tests: another resolver, a throwaway CA. */
  resolve?: (name: string) => Promise<string[]>;
  ca?: string;
  now?: () => number;
}

/** What tls.pem holds, or why it can't be used. */
export function readTls(file: string, nowMs: number): { ok: true; pem: string; untilMs: number } | { ok: false; missing: boolean; why: string } {
  let pem: string;
  try {
    pem = fs.readFileSync(file, 'utf8');
  } catch (error) {
    const missing = (error as NodeJS.ErrnoException).code === 'ENOENT';
    return { ok: false, missing, why: missing ? 'no certificate' : 'the certificate file can\'t be read' };
  }
  try {
    const leaf = new X509Certificate(pem);
    if (!leaf.checkPrivateKey(createPrivateKey(pem))) return { ok: false, missing: false, why: 'the key is another certificate\'s' };
    const untilMs = Date.parse(leaf.validTo);
    if (Date.parse(leaf.validFrom) > nowMs || untilMs - MIN_LEFT_MS < nowMs) return { ok: false, missing: false, why: `the certificate is good from ${leaf.validFrom} to ${leaf.validTo}` };
    return { ok: true, pem, untilMs };
  } catch {
    // Never the parser's words: they may quote the file.
    return { ok: false, missing: false, why: 'the certificate file is malformed' };
  }
}

/** The addresses in names.json. */
export function readNames(file: string): string[] {
  try {
    const { addresses } = JSON.parse(fs.readFileSync(file, 'utf8')) as { addresses?: unknown };
    return Array.isArray(addresses) ? addresses.filter((a): a is string => typeof a === 'string') : [];
  } catch {
    return [];
  }
}

/** Asked straight of the network's DNS servers, past macOS's own cache, and never on the thread pool the songs load on.
 * (QUINA_LAN_DNS: a test's own server.) */
export function networkResolver(servers = process.env.QUINA_LAN_DNS): (name: string) => Promise<string[]> {
  return (name) => {
    const resolver = new dns.promises.Resolver({ timeout: 2000, tries: 2 });
    if (servers) resolver.setServers(servers.split(','));
    return resolver.resolve4(name);
  };
}

/** A real request to the laptop's own https address, its certificate checked as a browser would. Rejects with why not. */
function ask(address: string, name: string, port: number, ca?: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const req = https.get({ host: address, port, servername: name, path: SECURE_CHECK_PATH, headers: { host: `${name}:${port}` }, agent: false, ca, timeout: ANSWER_MS }, (res) => {
      res.resume();
      if (res.statusCode === 204) resolve();
      else reject(new Error(`it answered ${res.statusCode}`));
    });
    req.on('timeout', () => req.destroy(new Error('it didn\'t answer')));
    req.on('error', reject);
  });
}

export class SecureAddress {
  private readonly o: SecureOptions;
  private readonly resolve: (name: string) => Promise<string[]>;
  private server: https.Server | null = null;
  private timer: NodeJS.Timeout | null = null;
  private looking = false;
  private stopped = false;
  private pem = '';
  /** What the last whole check was about (address, certificate), and when. */
  private checked = { key: '', atMs: Number.NEGATIVE_INFINITY };
  private failures = 0;
  private said = '';
  /** What the consoles are offered now. */
  url: string | null = null;

  constructor(o: SecureOptions) {
    this.o = o;
    this.resolve = o.resolve ?? networkResolver();
  }

  start(): void {
    void this.look();
    this.timer = setInterval(() => void this.look(), LOOK_EVERY_MS);
    this.timer.unref();
  }

  async stop(): Promise<void> {
    this.stopped = true;
    if (this.timer) clearInterval(this.timer);
    this.server?.closeAllConnections();
    await new Promise<void>((resolve) => (this.server ? this.server.close(() => resolve()) : resolve()));
  }

  /** One look: cheap while nothing changed since the last whole check. Never throws. */
  async look(): Promise<void> {
    if (this.looking || this.stopped) return;
    this.looking = true;
    try {
      const now = (this.o.now ?? Date.now)();
      const tls = readTls(tlsFile(this.o.dir), now);
      if (!tls.ok) return this.withdraw(tls.why, tls.missing);
      const address = await this.o.address();
      if (!address) return this.withdraw('no network');
      if (!readNames(namesFile(this.o.dir)).includes(address)) return this.withdraw(`no name for ${address} yet`);
      const key = `${address} ${tls.untilMs} ${tls.pem === this.pem}`;
      if (key === this.checked.key && now - this.checked.atMs < CHECK_EVERY_MS) return;
      const problem = await this.prove(address, tls.pem);
      this.checked = { key: `${address} ${tls.untilMs} true`, atMs: now };
      if (this.stopped) return;
      const url = secureOrigin(address, this.o.port);
      if (!problem) {
        this.failures = 0;
        this.set(url, `offered at ${url}`);
      } else {
        this.failures += 1;
        // Another address's offer is wrong at once.
        if (this.url !== url || this.failures >= FAILURES) this.set(null, `not offered: ${problem}`);
      }
    } catch (error) {
      this.set(null, `not offered: ${error instanceof Error ? error.message : String(error)}`);
    } finally {
      this.looking = false;
    }
  }

  /** Why the address doesn't work from here, or null. */
  private async prove(address: string, pem: string): Promise<string | null> {
    const name = lanName(address);
    const port = securePort(this.o.port);
    try {
      await this.listen(port, pem);
    } catch (error) {
      return `port ${port}: ${(error as NodeJS.ErrnoException).code ?? 'it can\'t listen'}`;
    }
    try {
      const found = await this.resolve(name);
      if (!found.includes(address)) return `${name} says ${found.join(', ')}`;
    } catch (error) {
      return `${name} doesn't resolve on this network (${(error as NodeJS.ErrnoException).code ?? 'no answer'})`;
    }
    try {
      await ask(address, name, port, this.o.ca);
    } catch (error) {
      return `https doesn't answer (${(error as NodeJS.ErrnoException).code ?? (error as Error).message})`;
    }
    return null;
  }

  private async listen(port: number, pem: string): Promise<void> {
    if (this.server) {
      // A renewed certificate: for the connections to come; the open ones go on.
      if (pem !== this.pem) this.server.setSecureContext({ key: pem, cert: pem });
      this.pem = pem;
      return;
    }
    const server = https.createServer({ key: pem, cert: pem, handshakeTimeout: 10_000 }, this.o.request);
    server.on('upgrade', this.o.upgrade);
    await new Promise<void>((resolve, reject) => {
      server.once('error', reject);
      server.listen(port, this.o.host, () => {
        server.off('error', reject);
        server.on('error', (error) => this.o.log(`https: ${error.message}`));
        resolve();
      });
    });
    this.server = server;
    this.pem = pem;
  }

  private withdraw(why: string, quiet = false): void {
    this.failures = 0;
    this.checked = { key: '', atMs: Number.NEGATIVE_INFINITY };
    this.set(null, quiet ? '' : `not offered: ${why}`);
  }

  private set(url: string | null, line: string): void {
    if (line && line !== this.said) this.o.log(`https: ${line}`);
    this.said = line;
    if (url === this.url) return;
    this.url = url;
    this.o.offer(url);
  }
}
