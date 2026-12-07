// The relay's rows of the activity log (tools/activity/README.md, src 'relay'): who connected to the hub and for how
// long. A socket's hello is `client.connected` (its label, the part of its clientId before the first dash, its role, and
// where it is: this laptop, the hotspot's LAN, or a console through the cloud, which the link reports in
// `cloud.consoles`); its close, or the link's list without it, is `client.left` with how long it stayed. No address,
// user agent or anything else of the device. The relay doesn't measure the screens' clocks (they ask it, clock-ping.ts),
// so it writes no `clock.sampled`.
import { performance } from 'node:perf_hooks';
import type { ActivitySink } from '../engine/src/runtime/activity.ts';
import { senderLabel } from '../engine/src/runtime/activity.ts';

export type ClientWhere = 'laptop' | 'lan' | 'cloud';

interface Connected {
  clientId: string;
  role: string;
  where: ClientWhere;
  sinceMono: number;
}

export class RelayActivity {
  private readonly sink: ActivitySink | null;
  private readonly mono: () => number;
  /** By socket; a cloud console by its `cloud:` id. */
  private readonly connected = new Map<unknown, Connected>();
  /** Each link socket's cloud consoles. */
  private readonly cloudConsoles = new Map<unknown, Set<string>>();

  constructor(sink: ActivitySink | null, mono: () => number = () => performance.now()) {
    this.sink = sink;
    this.mono = mono;
  }

  /** A socket's accepted hello (a second hello that names another client is that one leaving and this one coming). */
  hello(peer: unknown, clientId: string, role: string, where: ClientWhere): void {
    const was = this.connected.get(peer);
    if (was && was.clientId === clientId && was.role === role) return;
    if (was) this.leave(peer);
    this.connect(peer, { clientId, role, where, sinceMono: this.mono() });
  }

  /** A socket closed: it left, and so did the cloud consoles its link reported. */
  closed(peer: unknown): void {
    this.leave(peer);
    this.consoles(peer, []);
  }

  /** The link's `cloud.consoles` (the ids it reports, `cloud:<clientId>`): the new ones connected, the missing ones left. */
  consoles(link: unknown, ids: readonly string[]): void {
    const was = this.cloudConsoles.get(link) ?? new Set<string>();
    const now = new Set(ids);
    for (const id of was) if (!now.has(id)) this.leave(id);
    for (const id of now) if (!was.has(id)) this.connect(id, { clientId: id, role: 'console', where: 'cloud', sinceMono: this.mono() });
    if (now.size) this.cloudConsoles.set(link, now);
    else this.cloudConsoles.delete(link);
  }

  private connect(key: unknown, client: Connected): void {
    this.connected.set(key, client);
    this.write({ kind: 'client.connected', label: senderLabel(client.clientId), clientId: client.clientId || null, role: client.role, where: client.where });
  }

  private leave(key: unknown): void {
    const client = this.connected.get(key);
    if (!client) return;
    this.connected.delete(key);
    this.write({
      kind: 'client.left', label: senderLabel(client.clientId), clientId: client.clientId || null, role: client.role, where: client.where,
      msConnected: Math.round(this.mono() - client.sinceMono),
    });
  }

  private write(fields: { kind: string } & Record<string, unknown>): void {
    try {
      this.sink?.write(fields);
    } catch {
      // the night never stops for its own log
    }
  }
}
