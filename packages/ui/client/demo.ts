// The demo transport: any page with `?demo=<fixture>` runs on a fixture instead of the relay, so every scene
// can be reviewed and developed without the show page or audio. It answers `getState` with the fixture's
// snapshot and `getUpcoming` with a made-up order (the fixtures have no Queue: the fixture songs not landed yet, by
// id), replays the fixture's later events, reports the show as connected, and logs every other command it receives
// (console and `window.__quinaDemoLog`) without acting on it. It plays the cloud for the phones' «Avís» (protocol
// notice.ts): none at first, and a console's `notice.set` comes back as `notice.now` a moment later.
// `?demo=list` logs the fixture names.
import { PROTOCOL_VERSION, SUPERVISOR_CLIENT_ID, noticeNowMessage, readNoticeSet, remoteStatusMessage, type IncomingEvent, type ShowState } from '@quina/protocol';
import type { Transport, TransportHandlers } from '../../../apps/show/engine/src/net/bus.ts';
import { FIXTURES, FIXTURE_NAMES, FIXTURE_SONGS } from '../fixtures/states.ts';

declare global {
  interface Window {
    __quinaDemoLog?: unknown[];
  }
}

/** The fixture named by `?demo=`, or null. */
export function demoNameFromLocation(): string | null {
  if (typeof location === 'undefined') return null;
  const name = new URLSearchParams(location.search).get('demo');
  return name && name.length > 0 ? name : null;
}

export class DemoTransport implements Transport {
  readonly name: string;
  private handlers: TransportHandlers | null = null;
  private open = false;
  private readonly startedAt = Date.now();
  /** The last snapshot delivered (a fixture's later events move the round on): `getUpcoming` answers for it. */
  private latest: Pick<ShowState, 'round' | 'queue' | 'landings'> | null = null;
  /** How long the demo's cloud takes to answer an «Avís» (long enough to see «S'està publicant…»). */
  private static readonly noticeAnswerMs = 600;

  constructor(name: string) {
    this.name = name;
  }

  get connected(): boolean {
    return this.open;
  }

  connect(handlers: TransportHandlers): void {
    this.handlers = handlers;
    if (!FIXTURES[this.name]) console.warn(`[demo] no fixture "${this.name}"; try one of: ${FIXTURE_NAMES.join(', ')}`);
    setTimeout(() => {
      this.open = true;
      handlers.open();
      this.deliver({ v: PROTOCOL_VERSION, type: 'relay.clients', clients: [{ role: 'show', clientId: 'demo-show' }] });
      handlers.message(JSON.stringify(noticeNowMessage(null)));
      const { events, disconnect } = this.script();
      for (const { afterMs, event } of events ?? []) setTimeout(() => this.deliver(event), afterMs);
      if (disconnect) {
        if (disconnect === 'wii') handlers.message(JSON.stringify({
          ...remoteStatusMessage({ connected: true, battery: null, sinceMs: this.startedAt }), clientId: SUPERVISOR_CLIENT_ID,
        }));
        setTimeout(() => {
          this.open = false;
          handlers.close();
        }, 1200);
      }
    }, 50);
  }

  send(text: string): boolean {
    if (!this.open) return false;
    let command: { cmd?: unknown; reqId?: unknown } | null = null;
    try {
      command = JSON.parse(text) as { cmd?: unknown; reqId?: unknown };
    } catch {
      return true;
    }
    const notice = readNoticeSet(command);
    if (notice) {
      setTimeout(() => this.handlers?.message(JSON.stringify(noticeNowMessage(notice.text))), DemoTransport.noticeAnswerMs);
      return true;
    }
    if (command?.cmd === 'getState') {
      this.deliver({ ...this.script().state, atMs: Date.now() });
    } else if (command?.cmd === 'getUpcoming') {
      const { round, queue, landings } = this.latest ?? this.script().state;
      const landed = new Set(landings.map((l) => l.songId));
      const songs = Object.entries(FIXTURE_SONGS)
        .filter(([id]) => !landed.has(Number(id)))
        .map(([id, [title, artist]]) => ({ songId: Number(id), title, artist }));
      this.deliver({ v: PROTOCOL_VERSION, type: 'upcoming', reqId: typeof command.reqId === 'string' ? command.reqId : null, round: round.number, position: queue.position, songs });
    } else if (command && 'cmd' in command) {
      console.info('[demo] command', command);
      if (typeof window !== 'undefined') (window.__quinaDemoLog ??= []).push(command);
    }
    return true;
  }

  private script() {
    const make = FIXTURES[this.name] ?? FIXTURES.play;
    return make(this.startedAt);
  }

  private deliver(event: IncomingEvent): void {
    if (event.type === 'state') this.latest = event;
    this.handlers?.message(JSON.stringify(event));
  }
}
