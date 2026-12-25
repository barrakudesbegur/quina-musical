import { queueRows } from './logic/spotify-queue.ts';
import { LatestEvery } from './logic/volumes.ts';
import { PROTOCOL_VERSION, newReqId, readSpotifyView, type SpotifyAction, type SpotifyView, plainOrigin } from '@quina/protocol';
import type { ShowClient } from '../../packages/ui/client/show-client.ts';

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

// The local console reads the Mac directly. Online consoles receive private
// updates over their existing staff socket. The Mac owns playback in both cases.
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
  sourceUnknown = $state(false);
  private requestedStep = $state<'previous' | 'next' | null>(null);
  readonly stepping = $derived(this.requestedStep ?? (this.view?.changing ? this.view.direction : null));
  private starting = $state(0);
  readonly switching = $derived(!!this.starting || this.view?.phase === 'starting');
  error = $state('');
  private token: string | null = null;
  private cloud: ShowClient | null = null;
  private replies = new Map<string, () => void>();
  private latestAction = 0;
  waitingForMac = $state(false);

  private display(data: SpotifyView | null) {
    if (data) this.sourceUnknown = false;
    else if (this.view && this.view.phase !== 'local') this.sourceUnknown = true;
    this.responding = !!data;
    this.error = '';
    this.rows = queueRows(data?.queue ?? [], data?.track ?? null, this.rows);
    this.view = data;
    if (!data?.connected || data.phase === 'local' || data.testing) this.queueOpen = false;
  }

  private onlineAction(client: ShowClient, cmd: SpotifyAction, value?: unknown) {
    const id = newReqId(client.bus.clientId);
    return new Promise<void>((resolve, reject) => {
      const complete = () => { clearTimeout(timer); this.replies.delete(id); resolve(); };
      const timer = setTimeout(() => { this.replies.delete(id); reject(Error('Spotify no respon.')); }, 24_000);
      this.replies.set(id, complete);
      if (!client.bus.sendRemote({ v: PROTOCOL_VERSION, type: 'spotify.control', control: { id, cmd, value, revision: this.view?.revision } })) {
        clearTimeout(timer);
        this.replies.delete(id);
        reject(Error('Sense connexió amb el Mac.'));
      }
    });
  }

  private watch(client: ShowClient) {
    this.cloud = client;
    let timer: ReturnType<typeof setTimeout>;
    let online = false;
    const reset = () => {
      clearTimeout(timer);
      for (const complete of this.replies.values()) complete();
      this.starting = 0;
      this.pending = false;
      this.requestedStep = null;
      this.display(null);
    };
    const connected = () => {
      const up = client.connected && client.showOnline;
      if (online === up) return;
      online = up;
      reset();
      this.waitingForMac = up;
      if (up) timer = setTimeout(() => this.waitingForMac = false, 4500);
    };
    const off = client.bus.on((raw, { local }) => {
      if (local || !client.connected || !raw || typeof raw !== 'object') return;
      const msg = raw as Record<string, unknown>;
      if (msg.v !== PROTOCOL_VERSION || msg.type !== 'spotify.view') return;
      const data = readSpotifyView(msg.view);
      if (msg.view !== null && !data) return;
      clearTimeout(timer);
      this.waitingForMac = false;
      this.display(data);
      if (typeof msg.ack === 'string') this.replies.get(msg.ack)?.();
      timer = setTimeout(reset, 30_000);
    });
    const unsubscribe = client.onChange(connected);
    connected();
    return () => { off(); unsubscribe(); reset(); this.cloud = null; };
  }
  private sequence = 0;
  private shown = 0;
  readonly volume = new VolumeControl(value => this.request('volume', value));
  readonly backgroundVolume = new VolumeControl(value => this.request('backgroundVolume', value));

  async request(cmd: SpotifyAction | 'state', value?: unknown) {
    if (cmd !== 'state' && !this.controllable) return;
    const level = cmd === 'volume' || cmd === 'backgroundVolume';
    const read = cmd === 'state' || cmd === 'queue' || level;
    if (cmd === 'play' && this.switching) return;
    const seq = ++this.sequence;
    if (cmd === 'play') this.starting = seq;
    if (cmd === 'local') this.starting = 0;
    if (!read) {
      this.latestAction = seq;
      this.requestedStep = cmd === 'next' || cmd === 'previous' ? cmd : null;
      this.pending = true;
      this.error = '';
    }
    try {
      if (this.cloud) {
        if (cmd !== 'state') await this.onlineAction(this.cloud, cmd, value);
        return;
      }
      const response = await fetch('/api/spotify', {
        method: 'POST', cache: 'no-store', signal: AbortSignal.timeout(read ? 3500 : 24000),
        headers: { 'Content-Type': 'application/json', ...(this.token ? { Authorization: 'Bearer ' + this.token } : {}) },
        body: JSON.stringify({ cmd, value, revision: this.view?.revision }),
      });
      if (cmd === 'state' && !response.ok && seq > this.shown) this.display(null);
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
        this.display(data);
      }
    } catch {
      if (cmd === 'state' && seq > this.shown) this.display(null);
      if (!read || this.view) this.error = 'No es pot contactar amb el Mac.';
    }
    finally {
      if (this.starting === seq) this.starting = 0;
      if (this.latestAction === seq) {
        this.requestedStep = null;
        this.pending = false;
      }
    }
  }

  start(client: ShowClient, viaCloud: boolean) {
    if (viaCloud) return this.watch(client);
    // The laptop's own page, at either of its addresses (D684).
    if (location.protocol !== 'http:' && !plainOrigin(location.href)) return;
    this.token = client.token;
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      const status = await this.request('state');
      if (active) timer = setTimeout(poll, status === 404 || status === 403 ? 8000 : this.view?.changing ? 180 : this.view?.phase === 'live' ? 480 : this.view?.connected ? 900 : 2500);
    };
    void poll();
    return () => { active = false; clearTimeout(timer); };
  }
}
