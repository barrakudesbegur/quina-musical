import { readSpotifyControl, readSpotifyView, type SpotifyControl, type SpotifyView } from '@quina/protocol';

// Read the local show once for all connected tablets. Only changes and action
// results cross the staff socket. No Cloudflare headers, cookies or redirects.
export class SpotifyLink {
  private endpoint: URL | null;
  private active = false;
  private epoch = 0;
  private polling = false;
  private last = '';
  private sentAt = 0;
  private generation = 0;
  private mostRecent = 0;
  private current: SpotifyView | null = null;
  private readonly send: (view: SpotifyView | null, ack?: string) => void;

  constructor(relay: string, send: (view: SpotifyView | null, ack?: string) => void) {
    this.send = send;
    const url = relay ? new URL(relay) : null;
    this.endpoint = url && url.protocol === 'ws:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
      ? new URL('http://' + url.host + '/api/spotify') : null;
  }

  listen(on: boolean) {
    this.active = on && !!this.endpoint;
    this.last = '';
    if (!this.active) {
      this.epoch++;
      this.current = null;
      this.polling = false;
    } else this.poll();
  }

  poll() {
    if (!this.active || this.polling) return;
    this.polling = true;
    const epoch = this.epoch, generation = this.generation;
    void this.read().then(view => {
      if (epoch !== this.epoch || generation !== this.generation) return;
      this.publish(view);
    }).finally(() => { if (epoch === this.epoch) this.polling = false; });
  }

  async control(raw: unknown) {
    const control = readSpotifyControl(raw);
    if (!control) return;
    if (!this.active) { this.send(null, control.id); return; }
    const epoch = this.epoch;
    const order = ++this.generation;
    const view = await this.read(control);
    if (epoch !== this.epoch) return;
    // Invalidate any poll overtaken by this action. The Mac reads its actual
    // state after each command, including a cancelled source switch.
    this.generation++;
    if (order < this.mostRecent) this.publish(this.current, control.id);
    else {
      this.mostRecent = order;
      this.publish(view, control.id);
    }
  }

  private publish(view: SpotifyView | null, ack?: string) {
    const key = JSON.stringify(view);
    if (!ack && key === this.last && Date.now() - this.sentAt < 12_000) return;
    this.current = view;
    this.last = key;
    this.sentAt = Date.now();
    this.send(view, ack);
  }

  private async read(control?: SpotifyControl): Promise<SpotifyView | null> {
    if (!this.endpoint) return null;
    try {
      const response = await fetch(this.endpoint, {
        method: 'POST', redirect: 'error', signal: AbortSignal.timeout(control ? 22_000 : 3000),
        headers: { 'Content-Type': 'application/json', Origin: this.endpoint.origin },
        body: JSON.stringify(control ?? { cmd: 'state' }),
      });
      return response.ok ? readSpotifyView(await response.json()) : null;
    } catch { return null; }
  }
}
