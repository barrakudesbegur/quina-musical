// What the show's https address needs (D684, relay/secure.ts), kept in <home>/lan-https/ by the supervisor:
// - names.json: the DNS name of each address this laptop has had, made by the cloud (/api/lan-dns) the first time.
// - tls.pem: this laptop's own certificate, asked of Let's Encrypt here and renewed here, so its private key never leaves
//   this Mac. The cloud only sets the DNS record that proves the names are ours. The first is asked for as
//   soon as the cloud can help, renewals only while no show runs.
// Everything waits on the cloud's own word that it is set up; until then, and whenever anything here fails, the show has
// only its http address, as before.
import { X509Certificate } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { LAN_DOMAIN, lanName } from '@quina/protocol';
import { namesFile, readNames, readTls, secureDir, tlsFile } from '../../show/relay/secure.ts';
import { LETS_ENCRYPT, orderCertificate } from './acme.ts';
import { accessHeaders, type Credentials } from './cloud-key.ts';

const LAN_DNS = '/api/lan-dns';
/** The cloud didn't answer: soon again. It said no, or isn't set up: later. */
const NO_ANSWER_MS = 60_000;
const REFUSED_MS = 10 * 60_000;
/** Let's Encrypt gives five certificates a week for the same names, and both laptops ask for the same ones. */
const ORDER_AGAIN_MS = 6 * 3600_000;
/** An order that failed before any was given: soon again, then twice as long each time, up to that. */
const FAILED_MS = 10 * 60_000;
const waitAfter = (failed: number): number => (failed ? Math.min(ORDER_AGAIN_MS, FAILED_MS * 2 ** (failed - 1)) : ORDER_AGAIN_MS);
/** Cloudflare answers with a new record within seconds; Let's Encrypt asks from several places. */
const DNS_SETTLES_MS = 20_000;
const NAME_SETTLES_MS = 30_000;

export interface LanHttpsNow {
  creds: Credentials;
  address: string | null;
  /** No show runs or starts. */
  stopped: boolean;
}

export interface LanHttpsOptions {
  home: string;
  log: (line: string) => void;
  /** Another authority (Let's Encrypt's staging, or Pebble): QUINA_ACME. */
  directory?: string;
  fetcher?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
}

function write(file: string, text: string): void {
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  const temp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(temp, text, { mode: 0o600 });
  fs.renameSync(temp, file);
}

/** Whether the laptop should ask for a certificate: none that works, or its last third (Let's Encrypt's own advice). */
export function certificateDue(file: string, nowMs: number): boolean {
  if (!readTls(file, nowMs).ok) return true;
  const leaf = new X509Certificate(fs.readFileSync(file, 'utf8'));
  const [from, to] = [Date.parse(leaf.validFrom), Date.parse(leaf.validTo)];
  return !leaf.checkHost(lanName('10.0.0.1')) || to - nowMs < (to - from) / 3;
}

export class LanHttps {
  private readonly o: LanHttpsOptions;
  private readonly dir: string;
  private readonly sleep: (ms: number) => Promise<void>;
  private readonly now: () => number;
  private busy = false;
  private nameAgainMs = 0;
  private orderAgainMs = 0;
  private said = '';

  constructor(o: LanHttpsOptions) {
    this.o = o;
    this.dir = secureDir(o.home);
    this.sleep = o.sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
    this.now = o.now ?? Date.now;
  }

  /** One look, as often as the caller likes. Never throws. */
  async look({ creds, address, stopped }: LanHttpsNow): Promise<void> {
    if (this.busy || !creds.source) return;
    this.busy = true;
    try {
      if (address && this.now() >= this.nameAgainMs && !readNames(namesFile(this.dir)).includes(address)) await this.name(creds, address);
      const file = tlsFile(this.dir);
      // The first one at any time: people open the app and start the show at once. The show takes it up while it plays.
      if ((stopped || !readTls(file, this.now()).ok) && this.now() >= this.orderAgainMs && certificateDue(file, this.now())) await this.certificate(creds);
    } catch (error) {
      this.say(`https: ${error instanceof Error ? error.message : String(error)}`);
    } finally {
      this.busy = false;
    }
  }

  private async cloud(creds: Credentials, method: string, body?: object): Promise<{ status: number; body: Record<string, unknown> | null }> {
    if (!creds.source) return { status: 0, body: null };
    try {
      const res = await (this.o.fetcher ?? fetch)(creds.origin + LAN_DNS, { method, headers: { ...accessHeaders(creds), 'content-type': 'application/json' }, redirect: 'manual', signal: AbortSignal.timeout(15_000), ...(body ? { body: JSON.stringify(body) } : {}) });
      return { status: res.status, body: (await res.json().catch(() => null)) as Record<string, unknown> | null };
    } catch {
      return { status: 0, body: null };
    }
  }

  private async name(creds: Credentials, address: string): Promise<void> {
    const { status } = await this.cloud(creds, 'PUT', { address });
    if (status === 200 || status === 201) {
      // Just made: whoever asked for it before every one of Cloudflare's servers had it would be told it doesn't exist, and a
      // home router keeps that answer for half an hour. The show asks only for the names in the file.
      if (status === 201) await this.sleep(NAME_SETTLES_MS);
      write(namesFile(this.dir), JSON.stringify({ addresses: [...new Set([...readNames(namesFile(this.dir)), address])] }));
      this.say(`https: ${lanName(address)} exists`);
    } else this.nameAgainMs = this.now() + (status === 0 ? NO_ANSWER_MS : REFUSED_MS);
  }

  private async certificate(creds: Credentials): Promise<void> {
    const { status, body } = await this.cloud(creds, 'GET');
    if (body?.ready !== true) {
      this.orderAgainMs = this.now() + (status === 0 ? NO_ANSWER_MS : REFUSED_MS);
      return;
    }
    // Kept on disk: opening the app again and again must not use up the week's certificates.
    const asked = path.join(this.dir, 'asked.json');
    const last = (() => {
      try {
        const { atMs, failed } = JSON.parse(fs.readFileSync(asked, 'utf8')) as { atMs?: unknown; failed?: unknown };
        return { atMs: Number(atMs) || 0, failed: Number(failed) || 0 };
      } catch {
        return { atMs: 0, failed: 0 };
      }
    })();
    this.orderAgainMs = last.atMs ? last.atMs + waitAfter(last.failed) : 0;
    if (this.now() < this.orderAgainMs) return;
    // Written as failed before it is asked for, and put right at the end: a crash in the middle counts as one.
    const failed = last.failed + 1;
    write(asked, JSON.stringify({ atMs: this.now(), failed }));
    this.orderAgainMs = this.now() + waitAfter(failed);
    this.say('https: asking Let\'s Encrypt for this laptop\'s certificate');
    let proof: string | null = null;
    try {
      const pem = await orderCertificate({
        directory: this.o.directory ?? LETS_ENCRYPT, names: [`*.${LAN_DOMAIN}`], fetcher: this.o.fetcher, sleep: this.sleep,
        // One of the week's from here, even if it's lost on its way or the disk is full.
        issuing: () => {
          write(asked, JSON.stringify({ atMs: this.now(), failed: 0 }));
          this.orderAgainMs = this.now() + ORDER_AGAIN_MS;
        },
        prove: async (challenge) => {
          proof = challenge;
          const set = await this.cloud(creds, 'PUT', { challenge });
          if (set.status !== 200) throw new Error(`the cloud didn't set the DNS record (${set.status})`);
          await this.sleep(DNS_SETTLES_MS);
        },
      });
      write(tlsFile(this.dir), pem);
      this.say(`https: this laptop's certificate is good until ${new X509Certificate(pem).validTo}`);
    } finally {
      if (proof) await this.cloud(creds, 'DELETE', { challenge: proof });
    }
  }

  private say(line: string): void {
    if (line !== this.said) this.o.log(line);
    this.said = line;
  }
}
