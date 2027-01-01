// The Wii Remote's session: one remote, from its attach to its drop, whoever reads its HID (D325, D361). It turns the
// remote's reports into the user's mapping (mapping.ts) and sends the commands exactly as the console's own buttons do,
// with a rumble for each. A is resolved at the moment of the press to the console's default action
// (logic/default-action.ts), the same one the console draws as primary; when there is none, or it's disabled, or it has
// just changed to another step (one press is one step), A sends nothing and doesn't rumble. It keeps D234's lock (the mirror's presses, the gate's refusals, the remote's «no»),
// counts the drops (drops.ts), asks for the battery, and publishes `remote.status` through its host.
// Free of Svelte and the DOM, so the remote behaves the same whichever reads it: the console over WebHID
// (controller.svelte.ts, driver.ts) and the Mac app's supervisor over node-hid (apps/mac/supervisor/wii/). The Mac's
// media keys go through the same resolver (D356): ⏭ is A's default action, ⏯ a tap of − (Parlem, or out of Pausa).
import type { CommandVia, RemoteStatus, ShowState, TwoLevelButton } from '@quina/protocol';
import { flowOf } from '../../../packages/ui/flow.ts';
import { dpadSounds } from './dpad.ts';
import { WII } from '../config.ts';
import { canToggleAuto, checkBackCommand, talkMode } from '../logic/check.ts';
import { sendDefault, type Act, type DefaultAction } from '../logic/default-action.ts';
import { canSend, controlsModel } from '../logic/scene.ts';
import { WiiLockGate, wiiLockButton, type LockSource } from '../logic/two-level-lock.ts';
import { dropReport, recentDrops } from './drops.ts';
import { WiiMapper, talkTap, type WiiCommand, type WiiContext, type WiiOutput } from './mapping.ts';
import { buttonChanges, type WiiButton, type WiiReport } from './report.ts';

/** `lost`: a remote that was connected went away (worth a red chip); `disconnected`: none yet (optional, grey). */
export type WiiStatus = 'unsupported' | 'disconnected' | 'connecting' | 'connected' | 'lost';

/** The Mac's media keys (D356): ⏭ and ⏯. */
export type MediaKey = 'next' | 'playPause';

/** What the mapping needs from a snapshot and the console's settings. Pure. */
export function wiiContext(state: ShowState | null, settings: { shake: boolean; nextIsDefault: boolean }): WiiContext {
  const paused = Boolean(state?.pause);
  const flow = flowOf(state);
  // During Pausa a Check's commands wait (the engine refuses them): − and + leave Pausa, as anywhere.
  const check = !paused && flow.scene === 'check' ? flow.check : null;
  // The remote sends only while the console is online (as its buttons do), so ask the rules as if it were.
  const input = { state, flow, online: true };
  const suspense = controlsModel(input).suspense;
  return {
    holdMode: talkMode(state),
    dpad: dpadSounds(state?.game),
    autoAdvance: state?.game.autoAdvance ?? true,
    canToggleClaimPad: canSend('toggleClaimPad', input) && state?.round.kind !== 'desgraciat' && state?.padOpen?.pad !== 'finale' && !state?.suspense,
    paused,
    check: check ? { back: checkBackCommand(check), auto: canToggleAuto(check) } : null,
    canSuspense: suspense.enabled && !suspense.open,
    canSuspenseInSpin: canSend('suspense', input) && !suspense.open && state?.padOpen == null,
    nextIsDefault: settings.nextIsDefault,
    suspenseOpen: suspense.open,
    shake: settings.shake,
  };
}

/** The remote, as the session drives it: whatever reads its HID (WebHID's driver.ts, node-hid's hid.ts). */
export interface WiiDevice {
  /** Play a pattern (on/off ms, starting with on), then `loop` over and over; an empty pattern stops the motor. */
  rumble(pattern: readonly number[], loop?: readonly number[]): void;
  /** Ask for a status report (its battery comes back through `WiiSession.batteryLevel`). */
  requestStatus(): void;
}

/** The console the remote drives: the console's model in the browser, the supervisor's relay socket in the Mac app. */
export interface WiiHost {
  /** The show's clock (ms). */
  now(): number;
  /** The show's state now. */
  state(): ShowState | null;
  /** The console's default action now, as it draws it (logic/default-action.ts): with a pad open on another console,
   *  that pad's big button, pressed there (Q34). */
  defaultAction(): DefaultAction | null;
  /** Whether a press of the default action goes through now: not just after it changed to another step (one press is one
   *  step, logic/default-action.ts DefaultSettle; the host notes each change as it reaches it). */
  defaultSettled(): boolean;
  /** The shake gesture is on (D148: the Game's `remoteShake`). */
  shake(): boolean;
  /** Send a command as the console's own buttons do; its reqId, or null when it can't leave. */
  act: Act;
  /** D234's mirror: a two-level button pressed or let go here, by `source`. */
  twoLevelPress(button: TwoLevelButton, source: LockSource): void;
  twoLevelRelease(button: TwoLevelButton, source: LockSource): void;
  twoLevelReleaseAll(source: LockSource): void;
  /** Whether another console holds `button` right now. */
  heldElsewhereNow(button: TwoLevelButton): boolean;
  /** Tell every console how the remote is (`remote.status`, through the relay). */
  publish(status: RemoteStatus): void;
  /** Run `fn` with the commands it sends marked as given by `via` (the activity log's via, in their reqIds: the remote's
   *  'wii', a media key's 'mediaKey'); a host without it sends them unmarked. */
  withVia?<T>(via: CommandVia, fn: () => T): T;
}

/** The drops this host counted: in the last WII.dropWindowMs, and the latest. */
export interface OwnDrops {
  drops: number;
  lastDropMs: number | null;
}

export class WiiSession {
  private readonly host: WiiHost;
  private readonly onChange: () => void;
  private _status: WiiStatus;
  private _battery: number | null = null;
  private _drops: OwnDrops = { drops: 0, lastDropMs: null };
  /** A remote has been attached here once: from then on this host publishes `remote.status`. */
  private hosting = false;
  private sinceMs = 0;
  /** When the remote dropped without anyone asking (the show's clock). */
  private dropTimes: number[] = [];
  private device: WiiDevice | null = null;
  private pressed: ReadonlySet<WiiButton> = new Set();
  private browsingPrizes = false;
  private waitForRelease = false;
  private readonly mapper = new WiiMapper(WII);
  /** The lock on the remote (D234): keys refused because another console holds their two-level button. */
  private readonly gate = new WiiLockGate();
  /** What the remote sent lately (reqId → the command and the key that sent it), so a refusal the lock explains (the
   * engine's, in a race) rumbles «no» and drops the rest of that press. */
  private readonly sentBy = new Map<string, { command: WiiCommand; key: WiiButton }>();
  /** The key whose press or release is being applied, else null (then the command says which: WiiMapper.tickKey). */
  private applying: WiiButton | null = null;
  private ticker: ReturnType<typeof setInterval> | null = null;
  private batteryTimer: ReturnType<typeof setInterval> | null = null;

  /** `onChange`: the status, the battery or the drops changed. `status`: where it starts (`unsupported` stays). */
  constructor(host: WiiHost, onChange: () => void = () => {}, status: WiiStatus = 'disconnected') {
    this.host = host;
    this.onChange = onChange;
    this._status = status;
  }

  get status(): WiiStatus {
    return this._status;
  }

  /** The remote's battery (0..1) while it's connected and has said. */
  get battery(): number | null {
    return this._battery;
  }

  /** What this host last published about its remote's drops. */
  get drops(): OwnDrops {
    return this._drops;
  }

  /** What this host publishes (`remote.status`), or null before it ever had a remote. */
  get report(): RemoteStatus | null {
    if (!this.hosting) return null;
    const connected = this._status === 'connected';
    return { connected, battery: connected ? this._battery : null, sinceMs: this.sinceMs, ...this._drops };
  }

  /** A remote is being opened. */
  connecting(): void {
    this._status = 'connecting';
    this.onChange();
  }

  /** It couldn't be opened. */
  connectFailed(): void {
    this._status = 'disconnected';
    this.onChange();
  }

  /** It's open: LED and report mode set by its reader. Rumbles once, asks for the battery, and starts the clock. */
  attached(device: WiiDevice): void {
    this.device = device;
    this._status = 'connected';
    this.hosting = true;
    this.sinceMs = this.host.now();
    this.publish();
    device.rumble(WII.rumble.tap);
    device.requestStatus();
    this.ticker = setInterval(() => {
      if (this.browsingPrizes || this.waitForRelease) return;
      this.by('wii', () => this.apply(this.mapper.tick(Date.now(), this.context())));
    }, WII.tickMs);
    // Once a minute: the battery, and the drops count republished as old drops leave the window.
    this.batteryTimer = setInterval(() => {
      device.requestStatus();
      this.publish();
    }, WII.batteryEveryMs);
  }

  /** The remote went away; `leaving`: someone asked (the console's «Desconnectar»), so it isn't a drop. */
  detached(leaving = false): void {
    this.stopClock();
    this._battery = null;
    this.device = null;
    // Held keys let go with the remote (the lock mirror, D234), as the mapper forgets them.
    this.by('wii', () => {
      for (const b of this.pressed) if (wiiLockButton(b)) this.host.twoLevelReleaseAll(`wii-${b}`);
    });
    this.pressed = new Set();
    this.waitForRelease = false;
    this.mapper.reset();
    this.gate.reset();
    const now = this.host.now();
    // A connected remote that goes away without anyone asking dropped: out of range, or out of battery.
    if (this._status === 'connected' && !leaving) this.dropTimes = [...recentDrops(this.dropTimes, now, WII.dropWindowMs), now];
    if (this._status !== 'unsupported') this._status = this._status === 'connected' ? 'lost' : 'disconnected';
    this.sinceMs = now;
    this.publish();
    this.onChange();
  }

  /** The battery the remote said (0..1). */
  batteryLevel(level: number): void {
    if (level === this._battery) return;
    this._battery = level;
    this.publish();
  }

  /** A lookup can open between reports, while the mapper still has a long press armed. */
  setPrizeLookup(open: boolean): void {
    this.browsingPrizes = open;
    if (open) {
      this.mapper.cancelPending();
      if (this.pressed.size) this.waitForRelease = true;
    }
  }

  /** One input report: the buttons' edges, then the accelerometer. */
  input(report: WiiReport): void {
    // Drop new gestures until the remote is at rest, including keys held across dismissal.
    // Always deliver releases for holds that this console already owns.
    if (this.browsingPrizes || this.waitForRelease) {
      this.waitForRelease = report.pressed.size > 0;
      if (!this.pressed.size) return;
      report = { pressed: new Set([...this.pressed].filter(key => report.pressed.has(key))), accel: null };
    }
    this.by('wii', () => this.read(report));
  }

  private read(report: WiiReport): void {
    const now = Date.now();
    const ctx = this.context();
    const { down, up } = buttonChanges(this.pressed, report.pressed);
    this.pressed = report.pressed;
    // The lock mirror (D234): B is Aguanta's two-level button, − and + Parlem's. The engine hears the press before what
    // it does, and the let-go after. A key whose button another console holds is refused whole, with the remote's «no»
    // (and A while such a B is down: B + A is Suspens).
    for (const b of down) {
      if (this.gate.press(b, (button) => this.host.heldElsewhereNow(button))) {
        this.device?.rumble(WII.rumble.refused);
        continue;
      }
      const lock = wiiLockButton(b);
      if (lock) this.host.twoLevelPress(lock, `wii-${b}`);
      this.applyFor(b, this.mapper.press(b, now, ctx));
    }
    for (const b of up) {
      if (!this.gate.release(b)) this.applyFor(b, this.mapper.release(b, ctx));
      // A press refused late (the engine's refusal) did tell the mirror: let it go.
      const lock = wiiLockButton(b);
      if (lock) this.host.twoLevelRelease(lock, `wii-${b}`);
    }
    if (report.accel) this.apply(this.mapper.motion(now, report.accel, ctx));
  }

  /**
   * The engine refused a command the remote sent, as the lock explains (another console held the button first, D234):
   * the remote's «no», and the rest of that press is dropped (its let-go sends nothing; A while that B is down is
   * refused, as at the press).
   */
  lockRefused(reqId: string): void {
    const sent = this.sentBy.get(reqId);
    if (!sent) return;
    this.sentBy.delete(reqId);
    this.device?.rumble(WII.rumble.refused);
    const key = WiiMapper.ownerOf(sent.command, sent.key);
    this.mapper.forget(key);
    const keys: readonly WiiButton[] = key === 'minus' || key === 'plus' ? ['minus', 'plus'] : [key];
    for (const k of keys) if (this.pressed.has(k)) this.gate.refuse(k);
  }

  /**
   * A media key (D356), with or without a remote: ⏭ sends the default action, as A's press does; ⏯ is a tap of − (Parlem
   * on or off, or out of Pausa). Nothing rumbles: the remote may be in a presenter's hand. Whether something was sent.
   */
  mediaKey(key: MediaKey): boolean {
    const command: WiiCommand = key === 'next' ? { cmd: 'default' } : talkTap(this.context());
    return this.by('mediaKey', () => this.dispatch(command)) !== null;
  }

  /** Tell the other consoles (through the relay) how this host's remote is. Only a host publishes. */
  publish(): void {
    if (!this.hosting) return;
    this._drops = dropReport(this.dropTimes, this.host.now(), WII.dropWindowMs);
    const report = this.report;
    if (report) this.host.publish(report);
    this.onChange();
  }

  /** The remote is being let go for good (the host closes): its timers stop. */
  stop(): void {
    this.stopClock();
  }

  private stopClock(): void {
    if (this.ticker) clearInterval(this.ticker);
    if (this.batteryTimer) clearInterval(this.batteryTimer);
    this.ticker = null;
    this.batteryTimer = null;
  }

  /** Send what `fn` sends as given by `via` (the host's withVia). */
  private by<T>(via: CommandVia, fn: () => T): T {
    return this.host.withVia ? this.host.withVia(via, fn) : fn();
  }

  /** What the mapping needs now. */
  private context(): WiiContext {
    const next = this.host.defaultAction();
    // A press of A that waits for the default action to settle sends nothing: no Spin for B to turn into a Suspens.
    return wiiContext(this.host.state(), { shake: this.host.shake(), nextIsDefault: next?.control === 'next' && next.enabled && this.host.defaultSettled() });
  }

  private applyFor(key: WiiButton, outputs: readonly WiiOutput[]): void {
    this.applying = key;
    try {
      this.apply(outputs);
    } finally {
      this.applying = null;
    }
  }

  private apply(outputs: readonly WiiOutput[]): void {
    for (const o of outputs) {
      // Only what was sent rumbles: an A with nothing to do stays still, so the presenter feels the difference.
      const sent = o.command ? this.send(o.command) : true;
      if (sent && o.rumble) this.device?.rumble(WII.rumble[o.rumble], o.rumble === 'suspenseOn' ? WII.rumbleLoop.suspenseOn : []);
    }
  }

  /** Whether something was sent. */
  private send(c: WiiCommand): boolean {
    const reqId = this.dispatch(c);
    // A disconnected host did not play the effect. Do not buzz or carry a phantom burst into reconnection.
    if (c.cmd === 'sfx' && !reqId) {
      this.mapper.effects.reset();
      return false;
    }
    if (reqId) {
      this.sentBy.set(reqId, { command: c, key: this.applying ?? WiiMapper.tickKey(c) });
      // Only the latest few can still be answered.
      for (const old of this.sentBy.keys()) {
        if (this.sentBy.size <= 16) break;
        this.sentBy.delete(old);
      }
    }
    return c.cmd === 'default' || c.cmd === 'toggleClaimPad' ? reqId !== null : true;
  }

  /** Send one remote command as the console's own buttons do; its reqId, or null when nothing went. */
  private dispatch(c: WiiCommand): string | null {
    const act = this.host.act;
    switch (c.cmd) {
      case 'default':
        // Resolved now, from the console's current state: exactly what its highlighted control would send; nothing just
        // after it changed to another step (one press is one step: an A meant for the button that was there).
        return this.host.defaultSettled() ? sendDefault(act, this.host.defaultAction()) : null;
      case 'back':
        return act('back');
      case 'checkBack':
        return act('checkBack', c.args);
      case 'checkAuto':
        return act('checkAuto', c.args);
      case 'hold':
        return act('hold', c.args);
      case 'suspense':
        return act('suspense', c.args);
      case 'pause':
        return act('pause', c.args);
      case 'toggleClaimPad':
        return act('toggleClaimPad');
      case 'sfx':
        return act('sfx', c.args);
    }
  }
}
