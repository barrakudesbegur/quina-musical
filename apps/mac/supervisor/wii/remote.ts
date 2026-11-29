// The Wii remote and the media keys in the Mac app's supervisor (D325, D356, D361; plan §1.4): the remote read through
// node-hid (hid.ts), run by the console's own session (apps/console/wii/session.ts) on the supervisor's relay socket
// (relay-console.ts), so it sends what the console sends and publishes `remote.status` for the consoles' chip and
// the app's Comandament. The reader runs for the supervisor's whole life, so the pane shows the remote (and «Fes-lo
// vibrar» finds it) before the show starts too; commands only go while the show runs. The media keys go through the
// same resolver: ⏭ the default action, ⏯ Parlem / out of Pausa.
import type { RemoteStatus } from '@quina/protocol';
import { WiiSession, type MediaKey } from '../../../console/wii/session.ts';
import { pickRemote, type RelayClient } from '../relay-client.ts';
import { WiiHid, type HidBackend } from './hid.ts';
import { RelayConsole } from './relay-console.ts';

/** «Fes-lo vibrar»: three long buzzes, unlike any of the mapping's, so the tech can tell which remote is this laptop's. */
export const IDENTIFY_RUMBLE: readonly number[] = [300, 150, 300, 150, 300];

export interface SupervisorRemoteOptions {
  /** The HID backend: node-hid on the Mac (hid.ts nodeHid), a fake remote in tests (fake-hid.ts). */
  backend: () => Promise<HidBackend>;
  log: (line: string) => void;
  /** The remote's status, battery, drops or permission changed. */
  onChange: () => void;
  /** How often the reader looks for the remote (tests make it short). */
  findEveryMs?: number;
}

export class SupervisorRemote {
  readonly console: RelayConsole;
  readonly session: WiiSession;
  private readonly hid: WiiHid;
  private readonly onChange: () => void;
  private noPermission = false;

  constructor(o: SupervisorRemoteOptions) {
    this.onChange = o.onChange;
    this.console = new RelayConsole(o.log);
    this.session = new WiiSession(this.console, o.onChange);
    // The other consoles hear the remote again on every (re)connection, and a refusal the lock explains rumbles «no».
    this.console.onOpen = () => this.session.publish();
    this.console.onLockRefusal = (reqId) => this.session.lockRefused(reqId);
    this.hid = new WiiHid(
      o.backend,
      {
        attached: (device) => {
          this.permission(false);
          this.session.attached(device);
        },
        input: (report) => this.session.input(report),
        battery: (level) => this.session.batteryLevel(level),
        detached: () => this.session.detached(),
        refused: (permission) => this.permission(permission),
      },
      o.log,
      o.findEveryMs,
    );
  }

  /** Start looking for the remote. */
  start(): void {
    this.hid.start();
  }

  async stop(): Promise<void> {
    this.session.stop();
    await this.hid.stop();
  }

  /** The supervisor's relay socket while the show runs, else null. */
  use(relay: RelayClient | null): void {
    this.console.use(relay);
  }

  /** A media key from the app (D356). Whether something was sent. */
  mediaKey(key: MediaKey): boolean {
    return this.session.mediaKey(key);
  }

  /** «Fes-lo vibrar». False when no remote is connected. */
  rumble(): boolean {
    if (this.session.status !== 'connected') return false;
    this.hid.rumble(IDENTIFY_RUMBLE);
    return true;
  }

  /** The remote the app shows: this laptop's own once it has had one (connected first), else another host's. */
  status(others: RemoteStatus | null): RemoteStatus | null {
    const own = this.session.report;
    return pickRemote([own, others].filter((r): r is RemoteStatus => r !== null));
  }

  /** macOS refused to open the remote for lack of Input Monitoring (cleared once it opens). */
  get permissionRefused(): boolean {
    return this.noPermission;
  }

  private permission(refused: boolean): void {
    if (refused === this.noPermission) return;
    this.noPermission = refused;
    this.onChange();
  }
}
