// A remote's view of the show: connects a Bus (the relay's WebSocket, the demo transport, later a cloud
// socket) and keeps the latest `state`, the show flow, who is connected and the clock offset. It holds no
// game logic: everything comes from the engine's snapshots and events. Framework-free, so the projector
// stage (plain TS) and the Svelte apps (through show.svelte.ts) share it.
import { Bus, type Transport, type TransportHandlers } from '../../../apps/show/engine/src/net/bus.ts';
import { WebSocketTransport } from '../../../apps/show/engine/src/net/websocket.ts';
import {
  PROTOCOL_VERSION,
  tabletClientId,
  isEvent,
  newReqId,
  readLinkCloud,
  readNoticeNow,
  type CommandRejected,
  type CommandVia,
  type IncomingEvent,
  type LinkCloud,
  type PhonesNotice,
  type RelayClients,
  type Role,
  type ShowState,
} from '@quina/protocol';
import { flowOf, type AnyCommandArgs, type AnyCommandName, type FlowFields } from '../flow.ts';
import { TabletSync, timedPress } from './tablet-sync.ts';
import { ClockOffset } from '../../rules/time.ts';
import { controlSocketLine, controlSocketReconnect, controlSocketUrl, labelForId } from './endpoints.ts';

export type ClientListener = (event: IncomingEvent) => void;

export interface ShowClientOptions {
  role: Role;
  /** Defaults to the page origin's control socket: the relay on the LAN, the cloud's console socket otherwise. */
  transport?: Transport;
  clientId?: string;
  /** The device label ("Tauleta", "Mòbil admin"). It starts the clientId and every reqId, so screens can say who did what. */
  label?: string;
  /** The relay token for a device on the hotspot's LAN (ui/client/pairing.ts); pages on the laptop need none. */
  token?: string | null;
}

const randomSuffix = () => Math.random().toString(36).slice(2, 6);

// A reload gets a new page ID but keeps its tab. A new tab, even a duplicate
// with a copy of sessionStorage, starts fresh. Private browsing may refuse storage.
function tabletPage(label: string): string {
  const page = randomSuffix();
  const key = 'quina.console.tab';
  try {
    const navigation = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
    const saved = navigation?.type === 'reload' ? sessionStorage.getItem(key) : null;
    const tab = saved && /^[a-z0-9]{8}$/.test(saved) ? saved : randomSuffix() + randomSuffix();
    sessionStorage.setItem(key, tab);
    return tabletClientId(label, tab, page);
  } catch {
    return `${label}-${page}`;
  }
}

/** Wraps a transport to report connection changes (the Bus itself does not). */
class ObservedTransport implements Transport {
  private readonly inner: Transport;
  private readonly onChange: () => void;

  constructor(inner: Transport, onChange: () => void) {
    this.inner = inner;
    this.onChange = onChange;
  }

  get connected(): boolean {
    return this.inner.connected;
  }

  connect(handlers: TransportHandlers): void {
    this.inner.connect({
      open: () => {
        handlers.open();
        this.onChange();
      },
      message: (text) => handlers.message(text),
      close: () => {
        handlers.close();
        this.onChange();
      },
    });
  }

  send(text: string): boolean {
    return this.inner.send(text);
  }
}

export class ShowClient {
  readonly bus: Bus<unknown>;
  readonly clock = new ClockOffset();
  state: ShowState | null = null;
  flow: FlowFields = flowOf(null);
  clients: RelayClients['clients'] = [];
  /** The laptop's cloud link as the relay last told (`link.cloud`: online, the phones on the feed), null until it does
   * (a page through the cloud never hears it). */
  linkCloud: LinkCloud | null = null;
  /** The phones' «Avís» (protocol notice.ts) as this page last heard it: the cloud's `notice.now` through the cloud, the
   *  link's `link.cloud` on the relay; null while not known (the link offline, nothing heard yet). */
  notice: PhonesNotice | null = null;
  lastRejection: CommandRejected | null = null;
  private readonly transport: Transport;
  private readonly tabletSync: TabletSync | null;
  private readonly listeners = new Set<ClientListener>();
  private readonly changeListeners = new Set<() => void>();
  private started = false;

  /** Starts every reqId this client sends (the device label, or 'r'). */
  reqPrefix: string;

  /**
   * How the page's input being handled now was given (the activity log's via, ridden in the reqId: newReqId), when the
   * page tells: its taps and keys (the console's input-via.ts). A remote's press says so itself (withVia).
   */
  inputVia: (() => CommandVia | null) | null = null;
  private via: CommandVia | null = null;

  /** The relay token this client pairs with, or null. */
  readonly token: string | null;

  constructor({ role, transport, clientId, label, token = null }: ShowClientOptions) {
    const tag = label ? labelForId(label) : null;
    this.reqPrefix = tag ?? 'r';
    this.token = token;
    this.tabletSync = role === 'tablet' ? new TabletSync(() => this.send('getState')) : null;
    const tablet = !clientId && !transport && role === 'tablet' ? tabletPage(tag ?? role) : undefined;
    this.bus = new Bus<unknown>({ role, token, clientId: clientId ?? tablet ?? (tag ? `${tag}-${randomSuffix()}` : undefined) });
    // The relay's socket only when no transport is given (a test's or the demo's never opens one).
    const inner = transport ?? (typeof location === 'undefined' ? new WebSocketTransport() : new WebSocketTransport(controlSocketUrl(location.href, role), controlSocketReconnect(location.href), controlSocketLine(location.href, role)));
    this.transport = new ObservedTransport(inner, () => {
      // The board can stay readable, but a new socket cannot inherit the previous
      // socket’s ability to send to a show or publish to the phones.
      if (!this.connected) {
        this.tabletSync?.reset();
        this.clients = [];
        this.linkCloud = null;
        this.notice = null;
      }
      this.changed();
    });
  }

  /** Connect and ask for a fresh snapshot on every (re)connection. Safe to call twice. */
  start(): this {
    if (this.started) return this;
    this.started = true;
    this.bus.on((message, { local }) => {
      if (local) return;
      const cloud = readLinkCloud(message);
      if (cloud) {
        this.linkCloud = cloud;
        this.notice = cloud.notice ?? null;
        this.changed();
        return;
      }
      const notice = readNoticeNow(message);
      if (notice) {
        this.notice = notice;
        this.changed();
        return;
      }
      if (!isEvent(message)) return;
      this.handle(message);
    });
    this.bus.onOpen = () => void this.send('getState');
    this.bus.connect(this.transport);
    return this;
  }

  setConsoleLabel(label: string | null): void {
    if (this.bus.role !== 'tablet') return;
    const tag = label ? labelForId(label) : null;
    this.reqPrefix = tag ?? 'r';
    const suffix = this.bus.clientId.split('-').at(-1) || randomSuffix();
    this.bus.renameConsole((tag ?? 'tablet') + '-' + suffix);
  }

  /** Connected to the relay (or the demo). */
  get connected(): boolean {
    return this.bus.connected;
  }

  /** The show page (the engine) is connected to the relay. */
  get showOnline(): boolean {
    return this.clients.some((c) => c.role === 'show') && (this.tabletSync?.ready ?? true);
  }

  /** The show laptop's clock now (epoch ms). Use it for every countdown. */
  now(): number {
    return this.clock.now(Date.now());
  }

  /** Every event, after the client has applied it. Returns an unsubscribe function. */
  on(listener: ClientListener): () => void {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  }

  /** Called after anything the client keeps has changed. */
  onChange(listener: () => void): () => void {
    this.changeListeners.add(listener);
    return () => void this.changeListeners.delete(listener);
  }

  /** Run `fn` with every command it sends given by `via` (a Wii remote's press, a key): it rides in their reqIds. */
  withVia<T>(via: CommandVia, fn: () => T): T {
    const outer = this.via;
    this.via = via;
    try {
      return fn();
    } finally {
      this.via = outer;
    }
  }

  /** Send a command (merged or proposed). Returns its reqId, or null when not connected. */
  send<C extends AnyCommandName>(cmd: C, ...args: AnyCommandArgs<C>): string | null {
    const reqId = newReqId(this.reqPrefix, this.via ?? this.inputVia?.() ?? undefined);
    const fields = (args[0] ?? {}) as Record<string, unknown>;
    const sync = this.tabletSync;
    if (sync && cmd === 'getState' && !sync.ready) sync.requested(reqId);
    if (sync && cmd !== 'getState' && !this.showOnline) return null;
    const press = sync && timedPress(cmd, fields) ? sync.press(reqId) : undefined;
    const message = { ...fields, v: PROTOCOL_VERSION, type: 'cmd', cmd, reqId, ...(press && { press }) };
    return this.bus.sendRemote(message) ? reqId : null;
  }

  private handle(event: IncomingEvent): void {
    switch (event.type) {
      case 'state':
        if (this.tabletSync) {
          const fresh = !this.tabletSync.ready;
          if (!this.tabletSync.accept(event)) return;
          if (fresh) this.clock.reset();
        }
        this.state = event;
        this.flow = flowOf(event);
        this.clock.add(event.atMs, Date.now());
        break;
      case 'relay.clients':
        this.clients = event.clients;
        this.tabletSync?.presence(this.clients.some(c => c.role === 'show'));
        break;
      case 'command.rejected':
        if (event.reason === 'stalePress') this.tabletSync?.rejected(event.reqId);
        this.lastRejection = event;
        break;
      default:
        break;
    }
    for (const listener of this.listeners) listener(event);
    this.changed();
  }

  private changed(): void {
    for (const listener of this.changeListeners) listener();
  }
}
