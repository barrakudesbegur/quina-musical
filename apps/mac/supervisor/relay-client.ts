// The supervisor on the relay: an admin socket from this laptop (no token needed) that is not a console, so it hears
// the show's private state, who is connected (the relay's own list, and the online projector screens the cloud link
// reports in its `link.cloud`) and the Wii remote's status. Reconnects while wanted.
import WebSocket from 'ws';
import { PROTOCOL_VERSION, SUPERVISOR_CLIENT_ID, readLinkCloud, readRelaySecure, readRemoteStatus, type RelayScreens, type RemoteStatus, type ShowState } from '@quina/protocol';
import type { ShowGame } from './world.ts';

export interface RelayFacts {
  clients: { role: string; clientId: string }[] | null;
  /** The projector screens on the cloud's /ws/projector (D300), by number, as the link last said; none while it's offline. */
  onlineScreens: number[];
  onlineConsoles?: number;
  /** The laptop's https origin, while it works (`relay.secure`, D684). */
  secure?: string | null;
  game: ShowGame | null;
  remote: RemoteStatus | null;
}

const NO_FACTS: RelayFacts = { clients: null, onlineScreens: [], game: null, remote: null };

/** The show's `state` as far as the app reads it. */
export function showGame(state: Partial<ShowState>): ShowGame | null {
  if (!state.scene || !state.status || !state.round) return null;
  const play = state.scene === 'play';
  return {
    scene: state.scene,
    status: state.status,
    round: { number: state.round.number, kind: state.round.kind },
    intro: state.scene === 'roundStart' && state.intro ? { number: state.intro.round, kind: state.intro.kind } : null,
    songsCounted: state.scene === 'before' ? 0 : Math.max(0, (state.queue?.position ?? -1) + 1),
    paused: Boolean(state.pause),
    // Parlem or Aguanta while the round plays, as CK:548 reads it (the intro's own Parlem, a Check's or a Celebration's
    // Hold are part of the round: S6).
    held: play && Boolean(state.hold) && state.hold?.reason !== 'claim' && state.hold?.reason !== 'checkFailed',
    audioStalled: Boolean(state.audioStalled),
  };
}

/** Several remote hosts: a connected remote first, else the latest change (as the preflight's relayView). */
export function pickRemote(remotes: Iterable<RemoteStatus>): RemoteStatus | null {
  return [...remotes].sort((a, b) => Number(b.connected) - Number(a.connected) || b.sinceMs - a.sinceMs)[0] ?? null;
}

/** Who else reads the supervisor's socket (the Wii remote's console, wii/relay-console.ts): every message as it
 * comes, the socket's hello done, and its close. */
export interface RelayListener {
  open(): void;
  message(m: Record<string, unknown>): void;
  closed(): void;
}

export class RelayClient {
  private socket: WebSocket | null = null;
  private readonly listeners = new Set<RelayListener>();
  private wanted = false;
  private retry: NodeJS.Timeout | null = null;
  private remotes = new Map<string, RemoteStatus>();
  /** The screens' names and delays the projector pages should have: sent on every (re)connection and every change. */
  private screens: string | null = null;
  facts: RelayFacts = NO_FACTS;

  private readonly url: string;
  private readonly onChange: () => void;
  private readonly log: (line: string) => void;

  constructor(url: string, onChange: () => void, log: (line: string) => void) {
    this.url = url;
    this.onChange = onChange;
    this.log = log;
  }

  start(): void {
    this.wanted = true;
    this.connect();
  }

  /** The projector screens' names and delays (D349): the relay keeps them for the projector pages. */
  setScreens(message: RelayScreens): void {
    const text = JSON.stringify(message);
    if (text === this.screens) return;
    this.screens = text;
    if (this.socket?.readyState === WebSocket.OPEN) this.socket.send(text);
  }

  /** «Identifica» (D349, D355): that projector screen shows its name until `untilMs`. */
  identify(screenId: string, untilMs: number): void {
    if (this.socket?.readyState === WebSocket.OPEN) this.socket.send(JSON.stringify({ v: PROTOCOL_VERSION, type: 'relay.identify', screenId, untilMs }));
  }

  /** Hear the socket too; returns a function that stops. */
  listen(listener: RelayListener): () => void {
    this.listeners.add(listener);
    if (this.socket?.readyState === WebSocket.OPEN) listener.open();
    return () => void this.listeners.delete(listener);
  }

  /** Send a message on the socket (a command, the remote's status); false when it isn't open. */
  send(message: object): boolean {
    if (this.socket?.readyState !== WebSocket.OPEN) return false;
    this.socket.send(JSON.stringify(message));
    return true;
  }

  stop(): void {
    for (const l of this.listeners) l.closed();
    this.wanted = false;
    if (this.retry) clearTimeout(this.retry);
    this.socket?.terminate();
    this.socket = null;
    this.facts = NO_FACTS;
    this.remotes.clear();
  }

  private connect(): void {
    const ws = new WebSocket(this.url);
    this.socket = ws;
    ws.on('open', () => {
      ws.send(JSON.stringify({ v: PROTOCOL_VERSION, type: 'hello', role: 'admin', clientId: SUPERVISOR_CLIENT_ID }));
      if (this.screens) ws.send(this.screens);
      for (const l of this.listeners) l.open();
    });
    ws.on('message', (data) => {
      let m: { type?: string; clients?: { role: string; clientId: string }[]; clientId?: string };
      try {
        m = JSON.parse(String(data));
      } catch {
        return;
      }
      if (m && typeof m === 'object') for (const l of this.listeners) l.message(m as Record<string, unknown>);
      if (m.type === 'state') this.facts = { ...this.facts, game: showGame(m as Partial<ShowState>) };
      else if (m.type === 'relay.clients' && Array.isArray(m.clients)) this.facts = { ...this.facts, clients: m.clients.filter((c) => c.clientId !== SUPERVISOR_CLIENT_ID) };
      else if (m.type === 'link.cloud') {
        const cloud = readLinkCloud(m);
        if (!cloud) return;
        this.facts = { ...this.facts, onlineScreens: cloud.screens.map((s) => s.screen), onlineConsoles: cloud.tablets };
      } else if (m.type === 'relay.secure') {
        this.facts = { ...this.facts, secure: readRelaySecure(m) ?? null };
      } else {
        const remote = readRemoteStatus(m);
        if (!remote) return;
        this.remotes.set(m.clientId ?? '', remote);
        this.facts = { ...this.facts, remote: pickRemote(this.remotes.values()) };
      }
      this.onChange();
    });
    ws.on('close', () => {
      if (this.socket !== ws) return;
      this.socket = null;
      for (const l of this.listeners) l.closed();
      this.facts = { ...NO_FACTS, game: this.facts.game, remote: this.facts.remote };
      this.onChange();
      if (this.wanted) this.retry = setTimeout(() => this.connect(), 1000);
    });
    ws.on('error', (error) => this.log(`relay socket: ${error.message}`));
  }
}
