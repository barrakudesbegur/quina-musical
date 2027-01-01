// The Wii Remote in the console: finds or asks for the remote (WebHID, driver.ts) and hands its reports to the remote's
// session (session.ts: the mapping, the default action, the lock, the drops, the battery and the rumbles, shared with
// the Mac app's supervisor). The remote pairs with the laptop, so this runs where the console is open on the laptop.
// The console that hosts the remote publishes its status (remote.status) through the relay; every console, the tablet
// included, shows the badges and the chip when any console (or the Mac app) has a remote connected.
// The shake gesture's switch (D148) is the Game's setting (`game.remoteShake`): every console shows and changes the same one.
// Development only: `?wii=demo` fakes a connected remote, so the badges and the dialog can be reviewed.
import { readRemoteStatus, remoteStatusMessage, RemoteHosts, type RemoteSummary } from '../../../packages/ui/client/remote-status.ts';
import { WII } from '../config.ts';
import type { ConsoleModel } from '../model.svelte.ts';
import { knownWiiRemote, onWiiConnection, requestWiiRemote, wiiSupported, type WiiRemote } from './driver.ts';
import { WiiSession, type OwnDrops, type WiiHost, type WiiStatus } from './session.ts';

/** `?wii=demo`, in development builds only (Vite drops the check from production builds). */
function demoRemote(): boolean {
  return import.meta.env.DEV && typeof location !== 'undefined' && new URLSearchParams(location.search).get('wii') === 'demo';
}

/** The console's model as the remote's session needs it. */
function consoleHost(model: ConsoleModel, shake: () => boolean): WiiHost {
  return {
    now: () => model.show.client.now(),
    state: () => model.show.state,
    defaultAction: () => model.defaultAction,
    defaultSettled: () => model.defaultSettled(),
    shake,
    act: model.act,
    twoLevelPress: (button, source) => model.twoLevelPress(button, source),
    twoLevelRelease: (button, source) => model.twoLevelRelease(button, source),
    twoLevelReleaseAll: (source) => model.twoLevelReleaseAll(source),
    heldElsewhereNow: (button) => model.heldElsewhereNow(button),
    publish: (status) => model.show.client.bus.sendRemote(remoteStatusMessage(status)),
    withVia: (via, fn) => model.show.client.withVia(via, fn),
  };
}

export class WiiController {
  /** A fake remote (`?wii=demo`, development only): shows as connected, sends nothing. */
  readonly demo = demoRemote();
  status = $state<WiiStatus>(this.demo ? 'connected' : wiiSupported() ? 'disconnected' : 'unsupported');
  /** Set when a remote connects: the Comandament dialog opens by itself (and clears it). */
  justConnected = $state(false);
  /** The remote's battery (0..1) on this console, when it hosts the remote and the remote has said. */
  battery = $state<number | null>(null);
  /** What the other consoles' remotes report (through the relay). */
  hosts = $state.raw<RemoteSummary>({ connected: false, lost: false, battery: null, drops: 0, inApp: false });
  /** A remote is connected on this console or on another one. */
  readonly anyConnected = $derived(this.status === 'connected' || this.hosts.connected);
  /** While this console has lost its relay, another host's last report is a hint, never a live status. */
  get remoteUnconfirmed(): boolean {
    return this.model.stale && !this.model.showAbsent && this.hosts.connected && this.status !== 'connected';
  }
  /** The console shows each control's Wii button while a remote is connected anywhere. */
  readonly badges = $derived(this.anyConnected);
  /** For the chip and the links list: this console's remote, else another console's. */
  readonly linkStatus = $derived<WiiStatus>(
    this.status === 'connected' || this.hosts.connected ? 'connected' : this.status === 'lost' || this.hosts.lost ? 'lost' : this.status,
  );
  /** What this console last published about its own remote's drops (when it hosts the remote). */
  private ownDrops = $state.raw<OwnDrops>({ drops: 0, lastDropMs: null });
  /** The drops in the last WII.dropWindowMs: this console's own (when it hosts the remote) and the other hosts' reports. */
  readonly drops = $derived(this.ownDrops.drops + this.hosts.drops);
  /** The battery of whichever remote is connected. */
  readonly batteryLevel = $derived(this.status === 'connected' ? this.battery : this.hosts.battery);
  private remoteHosts = new RemoteHosts();
  private readonly model: ConsoleModel;
  private readonly session: WiiSession;
  private remote: WiiRemote | null = null;

  constructor(model: ConsoleModel) {
    this.model = model;
    this.session = new WiiSession(consoleHost(model, () => this.shake), () => this.sync(), this.status);
  }

  /** The session's status, battery and drops, for the badges, the chip and the dialog. */
  private sync(): void {
    this.status = this.session.status;
    this.battery = this.session.battery;
    this.ownDrops = this.session.drops;
  }

  /** Reconnect a remote this browser already knows, and follow connects and disconnects. */
  start(): () => void {
    const stopListening = this.listen();
    if (this.status === 'unsupported' || this.demo) return stopListening;
    void knownWiiRemote().then((remote) => remote && this.attach(remote));
    onWiiConnection((connected) => {
      if (connected && !this.remote) void knownWiiRemote().then((remote) => remote && this.attach(remote));
      if (!connected) this.detach();
    });
    return () => {
      stopListening();
      void this.disconnect();
    };
  }

  /** Every console: other consoles' remote reports; the host also republishes whenever it (re)connects. */
  private listen(): () => void {
    const client = this.model.show.client;
    const offRefusals = this.model.onLockRefusal((reqId) => this.session.lockRefused(reqId));
    const offMessages = client.bus.on((message, { local }) => {
      if (local) return;
      const report = readRemoteStatus(message);
      if (report && this.remoteHosts.apply(report.clientId, report)) this.hosts = this.remoteHosts.summary();
    });
    let online = client.connected;
    let awaitingHosts = false;
    const offChange = client.onChange(() => {
      if (client.connected && !online) {
        // The relay replays each host on hello. A restarted relay may have no report at all.
        this.remoteHosts = new RemoteHosts();
        awaitingHosts = true;
        this.session.publish();
      }
      // The relay sends the host reports *before* the first client list. Keep the last known
      // fallback during unanswered socket retries, then discard any host that never returned.
      if (awaitingHosts && client.clients.length) {
        this.hosts = this.remoteHosts.summary();
        awaitingHosts = false;
      }
      online = client.connected;
    });
    return () => {
      offMessages();
      offChange();
      offRefusals();
    };
  }

  /** The shake gesture (B + 3 shakes = Suspens) is on (D148): the Game's setting, the same on every console; on until
   * someone turns it off (an older journal lacks it). */
  get shake(): boolean {
    return this.model.show.state?.game.remoteShake ?? WII.shakeOn;
  }

  /** The switch can change it now (the engine takes `setGame`). */
  get canSetShake(): boolean {
    return this.model.can('setGame');
  }

  /** The menu's and the Comandament dialog's switch: asks the engine, and shows what the state then says. */
  setShake(on: boolean): void {
    this.model.act('setGame', { remoteShake: on });
  }

  /** The presenter's click: ask Chrome for the remote. */
  async connect(): Promise<void> {
    const remote = await requestWiiRemote();
    if (remote) await this.attach(remote);
  }

  /** Only the remote hosted in this browser belongs to this console's guide. */
  setPrizeLookup(open: boolean): void {
    this.session.setPrizeLookup(open);
  }

  async disconnect(): Promise<void> {
    const remote = this.remote;
    this.detach(true);
    await remote?.stop();
  }

  private async attach(remote: WiiRemote): Promise<void> {
    if (this.remote) return;
    this.session.connecting();
    try {
      await remote.start(
        (report) => this.session.input(report),
        (level) => this.session.batteryLevel(level),
      );
    } catch {
      this.session.connectFailed();
      return;
    }
    this.remote = remote;
    this.justConnected = true;
    this.session.attached(remote);
  }

  /** The remote went away; `leaving`: the presenter pressed «Desconnectar», so it isn't a drop. */
  private detach(leaving = false): void {
    this.remote = null;
    this.session.detached(leaving);
  }
}
