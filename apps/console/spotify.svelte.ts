import { queueRows } from './logic/spotify-queue.ts';
import { LatestEvery } from './logic/volumes.ts';
import type { SpotifyView } from '../show/night/spotify/types.ts';

// Both placements share a drag. The two levels have independent write queues.
class VolumeControl {
  draft = $state<number | null>(null);
  private write: (value: number) => Promise<unknown>;
  constructor(write: (value: number) => Promise<unknown>) { this.write = write; }
  private queued: number | null = null;
  private sending = false;
  private sender = new LatestEvery<number>(value => {
    this.queued = value;
    void this.sendVolume();
  });

  set(value: number) {
    this.draft = value;
    this.sender.push(value);
  }
  flush() { this.sender.flush(); }
  private async sendVolume() {
    if (this.sending) return;
    this.sending = true;
    try {
      while (this.queued !== null) {
        const value = this.queued;
        this.queued = null;
        await this.write(value);
        if (this.draft === value && this.queued === null) this.draft = null;
      }
    } finally { this.sending = false; }
  }
}

// Only the local Mac relay implements this private endpoint. It never goes
// through the public show state, the journal, or the cloud console.
export class SpotifyConsole {
  private canReachShow: () => boolean;
  private responding = $state(false);
  constructor(canReachShow: () => boolean) {
    this.canReachShow = canReachShow;
  }

  get controllable() {
    return this.responding && this.canReachShow() && !!this.view?.connected && !this.view.testing;
  }
  view = $state.raw<SpotifyView | null>(null);
  rows = $state.raw(queueRows([]));
  queueOpen = $state(false);
  pending = $state(false);
  private starting = $state(0);
  readonly switching = $derived(!!this.starting || this.view?.phase === 'starting');
  error = $state('');
  private token: string | null = null;
  private sequence = 0;
  private shown = 0;
  readonly volume = new VolumeControl(value => this.request('volume', value));
  readonly backgroundVolume = new VolumeControl(value => this.request('backgroundVolume', value));

  async request(cmd: string, value?: unknown) {
    if (cmd !== 'state' && cmd !== 'queue' && !this.controllable) return;
    const level = cmd === 'volume' || cmd === 'backgroundVolume';
    const read = cmd === 'state' || cmd === 'queue' || level;
    if (cmd === 'play' && this.switching) return;
    const seq = ++this.sequence;
    if (cmd === 'play') this.starting = seq;
    if (cmd === 'local') this.starting = 0;
    if (!read) { this.pending = true; this.error = ''; }
    try {
      const response = await fetch('/api/spotify', {
        method: 'POST', cache: 'no-store', signal: AbortSignal.timeout(read ? 3500 : 24000),
        headers: { 'Content-Type': 'application/json', ...(this.token ? { Authorization: 'Bearer ' + this.token } : {}) },
        body: JSON.stringify({ cmd, value, revision: this.view?.revision }),
      });
      if (cmd === 'state') this.responding = response.ok;
      if (!response.ok) {
        if (!read) this.error = 'No es pot contactar amb la consola del Mac.';
        return response.status;
      }
      const data: SpotifyView = await response.json();
      if (cmd === 'play' && seq !== this.starting) return;
      if (level && this.view?.revision === data.revision) {
        // Ignore any poll sent while this write was on its way to the Mac.
        this.shown = Math.max(this.sequence, this.shown);
        this.view = { ...this.view, [cmd]: data[cmd] };
        return;
      }
      if (seq > this.shown ||
          (cmd === 'play' && this.view?.phase === 'starting')) {
        this.shown = Math.max(seq, this.shown);
        if (this.view?.revision !== data.revision) this.error = '';
        this.rows = queueRows(data.queue, data.track, this.rows);
        this.view = data;
      }
    } catch {
      if (cmd === 'state') this.responding = false;
      if (!read || this.view) this.error = 'No es pot contactar amb el Mac.';
    }
    finally {
      if (this.starting === seq) this.starting = 0;
      if (!read) this.pending = false;
    }
  }

  start(token: string | null) {
    if (location.protocol !== 'http:') return;
    this.token = token;
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      const status = await this.request('state');
      if (active && status !== 404 && status !== 403) timer = setTimeout(poll, this.view?.changing ? 180 : this.view?.phase === 'live' ? 480 : this.view?.connected ? 900 : 2500);
    };
    void poll();
    return () => { active = false; clearTimeout(timer); };
  }
}
