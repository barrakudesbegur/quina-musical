import type { SpotifyRouteStatus, SpotifySetup, SpotifySetupMessage } from '@quina/protocol';
import { ConnectRoute } from '../../show/night/spotify/connect.ts';
import { SpotifyApi } from '../../show/night/spotify/api.ts';
import type { ShowProcess } from './children/show.ts';
import type { AppClient } from './server.ts';

const clientID = '66982a6a2a234e0a9a7070f9803d9e97';

// Only the native app requests setup. The console never receives a credential or
// a device list. The session can outlive a Game, but the sound route cannot.
export class SpotifyHost {
  private api: SpotifyApi;
  private owner?: AppClient;
  private show?: Pick<ShowProcess, 'send'>;
  private openUrl: (url: string) => void;
  private renewTimer?: NodeJS.Timeout;
  private generation = 0;
  private waiting = false;
  private automatic = false;
  private check?: AbortController;
  private checkReceiver: typeof ConnectRoute.check;
  private setup: SpotifySetup = { connected: false, busy: false, devices: [], selected: '', problem: '', route: null };

  constructor(openUrl: (url: string) => void, api = new SpotifyApi(), checkReceiver = ConnectRoute.check) {
    this.checkReceiver = checkReceiver;
    this.openUrl = openUrl;
    this.api = api;
    api.onChange = refresh => {
      this.waiting = false;
      if (!api.connected) clearTimeout(this.renewTimer);
      this.setup.devices = api.connected ? [{ id: 'connect', name: 'Quina Musical' }] : [];
      this.setup.problem = api.problem;
      this.setup.busy = !!this.check;
      this.publish(refresh);
      if (api.connected) {
        this.schedule(api.renewIn);
        this.forward();
      }
    };
  }
  private publish(secret?: string) {
    this.setup.connected = this.api.connected;
    this.owner?.send({ type: 'spotify', setup: this.setup, ...(secret !== undefined ? { secret } : {}) });
  }
  private schedule(ms: number) {
    clearTimeout(this.renewTimer);
    const generation = this.generation;
    this.renewTimer = setTimeout(() => {
      void this.api.renew().catch(() => {
        if (generation !== this.generation) return;
        this.setup.problem = 'No es pot renovar la connexió. Comprova la xarxa o torna a connectar Spotify.';
        this.publish();
        this.schedule(30000);
      });
    }, ms).unref();
  }
  private forward() {
    if (this.api.connected) void this.show?.send({ type: 'spotify', command: { action: 'session', secret: this.api.session, automatic: this.automatic } });
  }
  attach(show?: Pick<ShowProcess, 'send'>) {
    if (show) {
      this.check?.abort();
      this.check = undefined;
      if (this.setup.receiverChecked !== undefined) {
        this.setup.busy = false;
        this.setup.problem = '';
        delete this.setup.receiverChecked;
      }
    }
    this.show = show;
    if (!show) this.setup.route = null;
    this.forward();
    this.publish();
  }
  status(route: SpotifyRouteStatus) {
    if (route.device) this.setup.selected = route.device;
    this.setup.route = route;
    this.publish();
  }
  async handle(client: AppClient, msg: SpotifySetupMessage) {
    const { action, device, revision } = msg;
    if (action === 'restore') {
      this.owner = client;
      if (!msg.secret || this.api.connected || this.setup.busy) return this.publish();
    } else if (this.owner !== client) return;
    if (action === 'automatic') {
      this.automatic = msg.automatic === true;
      return this.forward();
    }
    if (this.setup.busy && action !== 'cancel') return;
    const generation = this.generation;
    this.setup.problem = '';
    try {
      if (action === 'restore' || action === 'login') {
        if (this.api.connected) return;
        this.setup.busy = true;
        this.publish();
        if (action === 'restore') {
          await this.api.restore(clientID, msg.secret!);
        } else {
          this.waiting = true;
          const url = await this.api.authorize(clientID);
          if (this.waiting && this.generation === generation) this.openUrl(url);
        }
        return;
      }
      if (action === 'checkReceiver') {
        if (!this.api.connected || this.show || this.setup.route) return;
        const check = this.check = new AbortController();
        this.setup.busy = true;
        this.setup.receiverChecked = false;
        this.publish();
        try {
          await this.checkReceiver(() => this.api.session, async id => {
            const data = await this.api.request('/devices', check.signal);
            return data?.devices?.some((d: { id: string; name: string; is_restricted: boolean }) =>
              d.id === id && d.name === 'Quina Musical' && !d.is_restricted) === true;
          }, check.signal);
          if (!check.signal.aborted) this.setup.receiverChecked = true;
        } catch (e) {
          if (!check.signal.aborted) this.setup.problem = e instanceof Error ? e.message : 'Revisa Spotify al Mac.';
        } finally {
          if (this.check === check) {
            this.check = undefined;
            this.setup.busy = false;
            this.publish();
          }
        }
        return;
      }
      if (action === 'cancel') {
        if (this.api.connected) return;
        this.waiting = false;
        this.api.disconnect();
        this.generation++;
        this.setup.busy = false;
        return this.publish();
      }
      if (action === 'prepare' && !this.setup.devices.some(d => d.id === device)) return;
      const show = this.show;
      if (show) {
        if (!revision || this.setup.route?.revision !== revision) throw Error('Ha canviat el show. Torna-ho a provar.');
        const result = await show.send({ type: 'spotify', command: { action, device, revision, invitation: msg.invitation } });
        if (this.show !== show || generation !== this.generation) return;
        if (!result.ok) throw Error(result.message || 'El show no respon.');
      } else if (action !== 'disconnect') throw Error('Engega el show per preparar el so.');
      if (action === 'disconnect') {
        this.generation++;
        clearTimeout(this.renewTimer);
        this.api.disconnect();
        this.setup.devices = [];
        this.setup.selected = '';
        delete this.setup.receiverChecked;
        this.publish('');
      } else this.publish();
    } catch (e) {
      if (generation !== this.generation) return;
      this.setup.busy = false;
      this.waiting = false;
      this.setup.problem = action === 'restore' ? 'No s’ha pogut recuperar la sessió. Torna a connectar Spotify.'
        : e instanceof Error ? e.message : 'Comprova la connexió a Spotify.';
      this.publish();
    }
  }
}
