// The room's other listeners: the presenters' consoles through the cloud (they get the show's whole event stream) and an
// online projector page (apps/stage served from the cloud), with its clock pings and its prices.
import WebSocket from 'ws';
import { CARD_PRICES_PATH, makeCommand, PROTOCOL_VERSION } from '@quina/protocol';
import { PhoneHttp, type HttpLog } from './net.ts';

const v = PROTOCOL_VERSION;
/** apps/stage/config.ts PROJECTOR.clock and cardPrices. */
const CLOCK = { burst: 8, burstEveryMs: 120, everyMs: 2_000 };
const PRICES_EVERY_MS = 15_000;

export class Screen {
  readonly kind: 'console' | 'projector';
  readonly clientId: string;
  messages = 0;
  bytes = 0;
  drops = 0;
  ready = false;
  /** Round trips of the projector's clock pings (laptop link's clock through the cloud). */
  readonly pongMs: number[] = [];
  private readonly url: string;
  private readonly headers: Record<string, string>;
  private readonly http: { client: PhoneHttp; log: HttpLog };
  private ws: WebSocket | null = null;
  private running = true;
  private pings = 0;
  private timers: NodeJS.Timeout[] = [];

  constructor(kind: 'console' | 'projector', clientId: string, origin: string, headers: Record<string, string>, log: HttpLog) {
    this.kind = kind;
    this.clientId = clientId;
    this.url = `${origin.replace(/^http/, 'ws')}/ws/${kind}`;
    this.headers = kind === 'console' ? headers : {};
    this.http = { client: new PhoneHttp(origin), log };
  }

  start(): void {
    this.connect();
    if (this.kind === 'projector') {
      for (let i = 0; i < CLOCK.burst; i++) this.timers.push(setTimeout(() => this.ping(), 500 + i * CLOCK.burstEveryMs));
      this.timers.push(setInterval(() => this.ping(), CLOCK.everyMs));
      this.timers.push(setInterval(() => void this.http.client.get(CARD_PRICES_PATH).then((a) => this.http.log.add(CARD_PRICES_PATH, a)), PRICES_EVERY_MS));
    }
  }

  stop(): void {
    this.running = false;
    for (const timer of this.timers) clearInterval(timer);
    this.ws?.close();
    this.http.client.close();
  }

  /** A presenter's press (a harmless one: the show is asked for its state); its request id. */
  press(): string | null {
    if (this.ws?.readyState !== WebSocket.OPEN) return null;
    const command = makeCommand('getState');
    this.ws.send(JSON.stringify(command));
    return command.reqId;
  }

  private ping(): void {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify({ v, type: 'clock.ping', id: ++this.pings, sentMs: Date.now() }));
  }

  private connect(): void {
    const ws = new WebSocket(this.url, { headers: this.headers });
    this.ws = ws;
    ws.on('open', () => ws.send(JSON.stringify({ v, type: 'hello', role: this.kind === 'console' ? 'tablet' : 'drum', clientId: this.clientId })));
    ws.on('message', (data) => {
      const text = String(data);
      this.messages += 1;
      this.bytes += text.length;
      this.ready = true;
      if (!text.includes('"clock.pong"')) return;
      const pong = JSON.parse(text) as { type: string; sentMs: number };
      if (pong.type === 'clock.pong') this.pongMs.push(Date.now() - pong.sentMs);
    });
    ws.on('error', () => {});
    ws.on('close', () => {
      if (!this.running) return;
      this.drops += 1;
      setTimeout(() => this.running && this.connect(), 1_000);
    });
  }
}
