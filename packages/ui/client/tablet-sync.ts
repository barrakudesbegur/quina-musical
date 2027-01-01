// A hello can replay a cached state. Wait for this socket's own getState reply before letting a tablet
// act. Neither a client list nor the previous socket's answer proves that we are looking at the show now.
import { TABLET_PRESS_MS, type CommandEnvelope, type CommandName, type ShowState } from '@quina/protocol';

/** Winner names and notes persist across changes of song. Lock and pad releases must still clear their owner's hold. */
export function timedPress(cmd: CommandName, fields: Record<string, unknown>): boolean {
  switch (cmd) {
    case 'getState': case 'getUpcoming': case 'getJournal': return false;
    case 'winnerInfo': return fields.delivered !== undefined;
    case 'twoLevelHold': case 'padHold': return fields.on !== false;
    case 'padOpen': return fields.pad !== null;
    default: return true;
  }
}

export class TabletSync {
  private present = false;
  private request: { id: string; sent: number } | null = null;
  private retry: ReturnType<typeof setTimeout> | null = null;
  private clock: { revision: number; offset: number } | null = null;
  private readonly recent: string[] = [];
  ready = false;
  private readonly ask: () => void;

  constructor(ask: () => void) {
    this.ask = ask;
  }

  reset(): void {
    this.ready = false;
    this.present = false;
    this.recent.length = 0;
    this.clock = null;
    this.request = null;
    if (this.retry) clearTimeout(this.retry);
    this.retry = null;
  }

  requested(id: string): void {
    this.request = { id, sent: performance.now() };
  }

  /** The laptop can disappear and come back while the page stays connected to the relay or cloud. */
  presence(online: boolean): void {
    if (!online) return this.reset();
    this.present = true;
    if (this.ready || this.retry) return;
    // The show may first appear after the socket's initial request has already expired.
    if (!this.request || performance.now() - this.request.sent >= TABLET_PRESS_MS) this.ask();
    if (!this.ready) this.retry = setTimeout(() => {
      this.retry = null;
      this.request = null;
      this.presence(true);
    }, TABLET_PRESS_MS - (this.request ? performance.now() - this.request.sent : 0));
  }

  accept(state: ShowState): boolean {
    const now = performance.now();
    if (!this.ready) {
      // Both relays can replay cached state before listing clients. Even a legacy engine's replay
      // must wait for another snapshot. A synchronous demo answers here, so ask again on presence.
      if (!this.present) {
        if (!state.controls || state.controls.replyTo === this.request?.id) this.request = null;
        return false;
      }
      if (!this.request || now - this.request.sent > TABLET_PRESS_MS) return false;
      if (state.controls && state.controls.replyTo !== this.request.id) return false;
    }
    if (this.retry) clearTimeout(this.retry);
    this.retry = null;
    this.request = null;
    this.ready = true;
    // At receipt the show clock is at least atMs. Keep the least delayed estimate on this connection.
    // performance.now never depends on which time the phone thinks it is. Older engines use plain v1.
    this.clock = state.controls
      ? { revision: state.controls.revision, offset: Math.max(this.clock?.offset ?? -Infinity, state.atMs - now) }
      : null;
    return true;
  }

  press(id: string): CommandEnvelope['press'] {
    if (!this.clock) return undefined;
    this.recent.push(id);
    if (this.recent.length > 128) this.recent.shift();
    return { revision: this.clock.revision, atMs: performance.now() + this.clock.offset };
  }

  /** Rejections go to all consoles. Only the sender needs to recheck its clock, e.g. after the Mac's
   * clock stepped back. The fresh request has no action attached. Never retry a press. */
  rejected(id: string | null): void {
    if (id && this.recent.includes(id)) {
      this.reset();
      this.presence(true);
    }
  }
}
