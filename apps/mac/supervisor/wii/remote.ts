// The Wii remote and the media keys in the Mac app's supervisor (D325, D356, D361; plan §1.4): the remote read through
// node-hid (hid.ts), run by the console's own session (apps/console/wii/session.ts) on the supervisor's relay socket
// (relay-console.ts), so it sends what the console sends and publishes `remote.status` for the consoles' chip and
// the app's Comandament. The reader runs for the supervisor's whole life, so the pane shows the remote (and «Fes-lo
// vibrar» finds it) before the show starts too; commands only go while the show runs. The media keys go through the
// same resolver: ⏭ the default action, ⏯ Parlem / out of Pausa.
//
// The activity log (tools/activity/README.md, `src: 'mac'`): each button's press and let-go with what it sent
// (`remote.button`), each media key (`mediaKey.pressed`), the remote's connection, battery and Input Monitoring as they
// change. Never a row per HID report: the remote sends them continuously. The commands' reqIds end with how they were
// given (`-wii`, `-mediaKey`), which the engine's rows read back.
import { performance } from 'node:perf_hooks';
import { activityCommandFields, type RemoteStatus } from '@quina/protocol';
import type { ActivityFields } from '../../../show/night/activity-log.ts';
import { WiiMapper, type WiiCommand } from '../../../console/wii/mapping.ts';
import { buttonChanges, type WiiButton } from '../../../console/wii/report.ts';
import { WiiSession, type MediaKey } from '../../../console/wii/session.ts';
import { pickRemote, type RelayClient } from '../relay-client.ts';
import { WiiHid, type HidBackend } from './hid.ts';
import { RelayConsole, type SentCommand } from './relay-console.ts';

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
  /** Writes an activity row (the supervisor's ActivityLog); never throws, never waits. */
  activity?: (row: ActivityFields) => void;
}

/** A command as an activity row lists it: its name, reqId and own fields. */
interface SentRow {
  cmd: string;
  reqId: string;
  fields?: Record<string, unknown>;
}

const sentRow = (s: SentCommand): SentRow => {
  const fields = activityCommandFields(s.fields);
  return { cmd: s.cmd, reqId: s.reqId, ...(Object.keys(fields).length ? { fields } : {}) };
};

/** What a press resolved to: its first command that isn't the lock's mirror (`twoLevelHold`), and that one's reqId. */
const resolved = (sent: readonly SentRow[]): { action: string | null; reqId: string | null } => {
  const main = sent.find((s) => s.cmd !== 'twoLevelHold') ?? null;
  return { action: main?.cmd ?? null, reqId: main?.reqId ?? null };
};

export class SupervisorRemote {
  readonly console: RelayConsole;
  readonly session: WiiSession;
  private readonly hid: WiiHid;
  private readonly onChange: () => void;
  private readonly activity: (row: ActivityFields) => void;
  private noPermission = false;
  /** The commands sent while a report, a drop or a media key is applied (the activity log), else null. */
  private capture: SentRow[] | null = null;
  /** The buttons down as of the last report, and when each went down (performance.now()). */
  private pressed: ReadonlySet<WiiButton> = new Set();
  private readonly pressedAt = new Map<WiiButton, number>();
  /** The battery last written (whole percent), and when the remote was attached. */
  private batteryPct: number | null = null;
  private attachedAt: number | null = null;

  constructor(o: SupervisorRemoteOptions) {
    this.onChange = o.onChange;
    const activity = o.activity ?? (() => {});
    this.activity = (row) => {
      try {
        activity(row);
      } catch {
        // The activity log never stops the remote.
      }
    };
    this.console = new RelayConsole(o.log);
    this.session = new WiiSession(this.console, o.onChange);
    // The other consoles hear the remote again on every (re)connection, and a refusal the lock explains rumbles «no».
    this.console.onOpen = () => this.session.publish();
    this.console.onLockRefusal = (reqId) => this.session.lockRefused(reqId);
    this.console.onSent = (sent) => this.sent(sentRow(sent));
    this.hid = new WiiHid(
      o.backend,
      {
        attached: (device) => {
          this.permission(false);
          this.session.attached(device);
          this.attachedAt = performance.now();
          this.activity({ kind: 'remote.connected', drops: this.session.drops.drops });
        },
        input: (report) => {
          const { down, up } = buttonChanges(this.pressed, report.pressed);
          this.pressed = report.pressed;
          const sent = this.capturing(() => this.session.input(report));
          this.buttons(down, up, sent);
        },
        battery: (level) => {
          this.session.batteryLevel(level);
          const pct = Math.round(level * 100);
          if (pct === this.batteryPct) return;
          this.batteryPct = pct;
          this.activity({ kind: 'remote.battery', battery: pct });
        },
        detached: () => {
          const sent = this.capturing(() => this.session.detached());
          const connectedMs = this.attachedAt === null ? null : Math.round(performance.now() - this.attachedAt);
          this.attachedAt = null;
          this.pressed = new Set();
          this.pressedAt.clear();
          this.batteryPct = null;
          // The held keys' let-go the drop sent (the lock mirror's) are listed on it.
          this.activity({ kind: 'remote.dropped', connectedMs, drops: this.session.drops.drops, ...(sent.length ? { sent } : {}) });
        },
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
    let ok = false;
    this.console.via = 'mediaKey';
    let sent: SentRow[];
    try {
      sent = this.capturing(() => {
        ok = this.session.mediaKey(key);
      });
    } finally {
      this.console.via = 'wii';
    }
    this.activity({ kind: 'mediaKey.pressed', key, ...resolved(sent), sent, remote: this.session.status });
    return ok;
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
    this.activity({ kind: 'remote.permission', refused });
    this.onChange();
  }

  /** Runs `f`, returning the commands it sent. */
  private capturing(f: () => void): SentRow[] {
    const outer = this.capture;
    const sent: SentRow[] = [];
    this.capture = sent;
    try {
      f();
    } finally {
      this.capture = outer;
    }
    return sent;
  }

  /** A command that left: listed on what is being applied, else the mapping's clock sent it (a key held long enough:
   * − is Pausa, 1 is Enrere, A in a Check is its auto, B's Suspens steps). */
  private sent(row: SentRow): void {
    if (this.capture) {
      this.capture.push(row);
      return;
    }
    const button = WiiMapper.tickKey({ cmd: row.cmd, args: row.fields ?? {} } as WiiCommand);
    const at = this.pressedAt.get(button);
    this.activity({
      kind: 'remote.button', button, edge: 'held', heldMs: at === undefined ? null : Math.round(performance.now() - at), ...resolved([row]), sent: [row],
    });
  }

  /**
   * One row per button that went down or up in a report, with what it sent: the session applies a report's edges
   * together, so when several change in one report (rare: two keys within ~10 ms) the commands are listed on the first
   * one's row and each row names the others (`together`). A report with no edge that sent something is the shake.
   */
  private buttons(down: readonly WiiButton[], up: readonly WiiButton[], sent: SentRow[]): void {
    const now = performance.now();
    const edges = [...down.map((button) => ({ button, edge: 'down' as const })), ...up.map((button) => ({ button, edge: 'up' as const }))];
    if (!edges.length) {
      if (sent.length) this.activity({ kind: 'remote.motion', gesture: 'shake', ...resolved(sent), sent });
      return;
    }
    edges.forEach(({ button, edge }, i) => {
      const at = this.pressedAt.get(button);
      if (edge === 'down') this.pressedAt.set(button, now);
      else this.pressedAt.delete(button);
      const mine = i === 0 ? sent : [];
      this.activity({
        kind: 'remote.button', button, edge,
        ...(edge === 'up' ? { heldMs: at === undefined ? null : Math.round(now - at) } : {}),
        ...resolved(mine), sent: mine,
        ...(edges.length > 1 ? { together: edges.filter((e) => e.button !== button).map((e) => e.button) } : {}),
      });
    });
  }
}
