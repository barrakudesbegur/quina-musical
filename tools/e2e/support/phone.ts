// A phone on the cloud's public feed, as the e2e follows it: every raw message, the view it builds, and what broke its
// following. A real phone (apps/player/feed/cloud-feed.ts) reconnects for a fresh snapshot after a seq gap or a close;
// this one never does, so the specs see the cloud's feed as it was sent. A gap or a close then leaves its view behind
// for the rest of the show, and `breaks` says which and when, so a check that times out on a stale view has its cause
// in the report (4 Dec 2026: «phone (feed) in interval» received "play" after round 1's Bingo, with nothing to say why).
import WebSocket from 'ws';
import { followFeed, type PublicView } from '@quina/protocol';

export class Phone {
  readonly raw: string[] = [];
  view: PublicView | null = null;
  /** Each gap and the socket's end, unless the spec closed it, with when it happened (ISO time) and the view's seq. */
  readonly breaks: string[] = [];
  private readonly ws: WebSocket;
  private closing = false;

  constructor(feedUrl: string) {
    this.ws = new WebSocket(feedUrl);
    this.ws.on('message', (data) => {
      const text = String(data);
      this.raw.push(text);
      const message: unknown = JSON.parse(text);
      const result = followFeed(this.view, message);
      if (result.kind === 'ok') this.view = result.view;
      else if (result.kind === 'resync') this.note(`a gap: seq ${seqOf(message)} after ${this.seen()}`);
    });
    this.ws.on('error', (error) => this.note(`the socket failed: ${error.message}`));
    this.ws.on('close', (code, reason) => {
      if (!this.closing) this.note(`the cloud closed the feed: ${String(code)}${reason.length ? ` ${String(reason)}` : ''}, at ${this.seen()}`);
    });
  }

  /** Everything the phone has received so far, as one string (for "never contains" checks). */
  everything(): string {
    return this.raw.join('\n');
  }

  /** The breaks and the last `count` messages (each cut to 400 characters): what a failed spec attaches. */
  report(count = 40): string {
    const tail = this.raw.slice(-count).map((text) => text.slice(0, 400));
    return [`breaks: ${this.breaks.length ? '' : 'none'}`, ...this.breaks, `the last ${String(tail.length)} of ${String(this.raw.length)} messages:`, ...tail].join('\n');
  }

  close(): void {
    this.closing = true;
    this.ws.close();
  }

  private seen(): string {
    return this.view ? `seq ${String(this.view.seq)}` : 'no snapshot';
  }

  private note(what: string): void {
    this.breaks.push(`${new Date().toISOString()} ${what}`);
  }
}

function seqOf(message: unknown): string {
  return message !== null && typeof message === 'object' && 'seq' in message ? String(message.seq) : '(none)';
}
