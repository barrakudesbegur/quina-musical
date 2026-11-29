// The Wii remote over node-hid (D325, D361): the supervisor reads the remote paired with this Mac (MacWiiPair, SYNC),
// with no Chrome chooser and no «Connectar». It looks for Nintendo's remote (vendor 0x057e) while none is open, opens
// it, lights LED 1 and asks for buttons plus the accelerometer (report 0x31, continuous), reads the status reports
// (the battery) and sets the mode again after each, and drives the rumble through the rumble bit of the LED report.
// When the remote drops (out of range, out of battery) its read fails: it's let go, and found again as soon as a button
// press reconnects it. The parsing and the rumble patterns are the console's (apps/console/wii/report.ts, rumble.ts);
// wii/session.ts does the rest. The backend is node-hid on the Mac; tests and the fake remote give their own
// (wii/fake-hid.ts).
import { WII } from '../../../console/config.ts';
import { CONTINUOUS, OUTPUT, REPORT, STATUS_REPORT, parseReport, parseStatus, type WiiReport } from '../../../console/wii/report.ts';
import { RumblePlayer } from '../../../console/wii/rumble.ts';
import type { WiiDevice } from '../../../console/wii/session.ts';

/** How often it looks for the paired remote while none is open. */
export const FIND_EVERY_MS = 1000;
/** macOS's kIOReturnNotPermitted in hidapi's open error: the open refused for lack of Input Monitoring. */
const NOT_PERMITTED = /0xE00002E2/i;

/** A HID device as the backend lists it. */
export interface HidDeviceInfo {
  vendorId: number;
  productId: number;
  path?: string;
  product?: string;
}

/** An open device: its input reports come as `data` (report id first), a failed read as `error`. */
export interface HidHandle {
  on(event: 'data', listener: (data: Uint8Array) => void): unknown;
  on(event: 'error', listener: (error: Error) => void): unknown;
  /** One output report, its id first. */
  write(bytes: number[]): Promise<unknown>;
  close(): Promise<unknown>;
}

export interface HidBackend {
  devices(): Promise<HidDeviceInfo[]>;
  open(path: string): Promise<HidHandle>;
}

/** node-hid, loaded when the reader starts (it's a native module). */
export async function nodeHid(): Promise<HidBackend> {
  const { default: hid } = await import('node-hid');
  return {
    devices: () => hid.devicesAsync(),
    open: async (path) => {
      const device = await hid.HIDAsync.open(path);
      return {
        on: (event: 'data' | 'error', listener: (value: never) => void) => device.on(event, listener as (...args: unknown[]) => void),
        write: (bytes) => device.write(bytes),
        close: () => device.close(),
      };
    },
  };
}

/** What the reader tells the session. */
export interface WiiHidEvents {
  attached(device: WiiDevice): void;
  input(report: WiiReport): void;
  battery(level: number): void;
  detached(): void;
  /** The remote is there but couldn't be opened; `permission`: macOS refused it for lack of Input Monitoring. */
  refused(permission: boolean): void;
}

export class WiiHid implements WiiDevice {
  private readonly backend: () => Promise<HidBackend>;
  private readonly events: WiiHidEvents;
  private readonly log: (line: string) => void;
  private readonly everyMs: number;
  private loaded: Promise<HidBackend | null> | null = null;
  private handle: HidHandle | null = null;
  private timer: NodeJS.Timeout | null = null;
  private finding = false;
  private running = false;
  /** The last open error logged, so a refusal that repeats every second is logged once. */
  private lastError: string | null = null;
  private readonly rumbler = new RumblePlayer((on) => void this.write(OUTPUT.leds, [WII.leds | (on ? 0x01 : 0x00)]));

  constructor(backend: () => Promise<HidBackend>, events: WiiHidEvents, log: (line: string) => void, everyMs = FIND_EVERY_MS) {
    this.backend = backend;
    this.events = events;
    this.log = log;
    this.everyMs = everyMs;
  }

  /** Look for the remote now and every second while none is open. */
  start(): void {
    if (this.running) return;
    this.running = true;
    void this.find();
    this.timer = setInterval(() => void this.find(), this.everyMs);
  }

  /** Let the remote go (LEDs off) and stop looking. */
  async stop(): Promise<void> {
    this.running = false;
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    this.rumbler.cancel();
    if (!this.handle) return;
    await this.write(OUTPUT.leds, [0]);
    const handle = this.handle;
    this.handle = null;
    await handle.close().catch(() => undefined);
  }

  /** A remote is open. */
  get open(): boolean {
    return this.handle !== null;
  }

  // ---- WiiDevice ------------------------------------------------------------------------------------------------

  rumble(pattern: readonly number[], loop: readonly number[] = []): void {
    this.rumbler.play(pattern, loop);
  }

  requestStatus(): void {
    void this.write(OUTPUT.status, [0x00]);
  }

  // ----

  private find(): Promise<void> {
    if (this.handle || this.finding || !this.running) return Promise.resolve();
    this.finding = true;
    return this.tryOpen().finally(() => {
      this.finding = false;
    });
  }

  private async tryOpen(): Promise<void> {
    this.loaded ??= this.backend().catch((error: unknown) => {
      this.log(`remote: node-hid didn't load, so no Wii remote: ${error instanceof Error ? error.message : String(error)}`);
      return null;
    });
    const backend = await this.loaded;
    if (!backend) return void this.stopLooking();
    const info = (await backend.devices().catch(() => [])).find((d) => d.vendorId === WII.vendorId && d.path);
    if (!info?.path) return;
    let handle: HidHandle;
    try {
      handle = await backend.open(info.path);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (message !== this.lastError) this.log(`remote: can't open it: ${message}`);
      this.lastError = message;
      this.events.refused(NOT_PERMITTED.test(message));
      return;
    }
    this.lastError = null;
    if (!this.running) return void (await handle.close().catch(() => undefined));
    this.handle = handle;
    handle.on('data', (data) => this.data(handle, data));
    handle.on('error', (error) => this.lost(handle, error));
    await this.write(OUTPUT.leds, [WII.leds]);
    await this.write(OUTPUT.reportMode, [CONTINUOUS, REPORT.buttonsAccel]);
    if (this.handle !== handle) return;
    this.log(`remote: connected (${info.product ?? 'Wii remote'}, 057e:${info.productId.toString(16).padStart(4, '0')})`);
    this.events.attached(this);
  }

  private stopLooking(): void {
    this.running = false;
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  private data(handle: HidHandle, data: Uint8Array): void {
    if (handle !== this.handle || data.length < 1) return;
    const id = data[0]!;
    const bytes = data.subarray(1);
    if (id === STATUS_REPORT) {
      const status = parseStatus(bytes);
      if (status) this.events.battery(status.battery);
      // After a status report the remote stops its data reports until the mode is set again.
      void this.write(OUTPUT.reportMode, [CONTINUOUS, REPORT.buttonsAccel]);
      return;
    }
    const report = parseReport(id, bytes, WII.accel);
    if (report) this.events.input(report);
  }

  /** Its read failed: the remote dropped. Found again on its next button press. */
  private lost(handle: HidHandle, error: Error): void {
    if (handle !== this.handle) return;
    this.handle = null;
    this.rumbler.cancel();
    this.log(`remote: disconnected (${error.message})`);
    void handle.close().catch(() => undefined);
    this.events.detached();
  }

  private async write(id: number, bytes: number[]): Promise<void> {
    const handle = this.handle;
    if (!handle) return;
    try {
      await handle.write([id, ...bytes]);
    } catch {
      // A remote that's gone: its read fails too, and that lets it go.
    }
  }
}
