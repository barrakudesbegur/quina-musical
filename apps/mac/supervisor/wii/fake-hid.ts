// A fake Wii remote for the supervisor's tests and for trying the app without one (the real remote is back on 22 Dec,
// D325): a HidBackend whose one remote can be connected, dropped and refused, and which plays input reports as the
// remote sends them over Bluetooth HID, report id first. The bytes follow WiiBrew's layout (two button bytes, then
// x, y, z of the accelerometer's 8 high bits; at rest about 0x80 0x80 0x9a, 1 g on z); the status report carries the
// battery in its sixth byte (0xc8 is a fresh pair of AAs).
import { EventEmitter } from 'node:events';
import { WII_BUTTONS, type WiiButton } from '../../../console/wii/report.ts';
import type { HidBackend, HidDeviceInfo, HidHandle } from './hid.ts';

/** The button bits of a report's first two bytes (as report.ts reads them). */
const BITS: Record<WiiButton, readonly [number, number]> = {
  left: [0, 0x01], right: [0, 0x02], down: [0, 0x04], up: [0, 0x08], plus: [0, 0x10],
  two: [1, 0x01], one: [1, 0x02], b: [1, 0x04], a: [1, 0x08], minus: [1, 0x10], home: [1, 0x80],
};

/** Recorded reports, as hex: the remote at rest, a few keys held, a status report at 80 % and at 15 %. */
export const RECORDED = {
  rest: '31 00 00 80 80 9a',
  a: '31 00 08 80 80 9a',
  b: '31 00 04 80 80 9a',
  bA: '31 00 0c 80 80 9a',
  minus: '31 00 10 80 80 9a',
  plus: '31 10 00 80 80 9a',
  /** A strong jolt on x (about 3.2 g) while B is held. */
  bJolt: '31 00 04 d3 8a 9a',
  status80: '20 00 00 00 00 00 a0',
  status15: '20 00 00 00 00 00 1e',
} as const;

export const hex = (text: string): Uint8Array => Uint8Array.from(text.trim().split(/\s+/), (b) => parseInt(b, 16));

/** Report 0x31 with these buttons held, at rest (or with `accel`'s raw bytes). */
export function buttonsReport(buttons: readonly WiiButton[], accel: readonly [number, number, number] = [0x80, 0x80, 0x9a]): Uint8Array {
  const b = [0, 0];
  for (const button of buttons) {
    if (!WII_BUTTONS.includes(button)) throw new Error(`no button ${button}`);
    const [i, mask] = BITS[button];
    b[i] = b[i]! | mask;
  }
  return Uint8Array.from([0x31, b[0]!, b[1]!, ...accel]);
}

/** A status report with the battery at `level` (0..1 of 0xc8). */
export const statusReport = (level: number): Uint8Array => Uint8Array.from([0x20, 0, 0, 0, 0, 0, Math.round(level * 0xc8)]);

/** The remote's end of an open device: what the supervisor wrote, and the reports it hears. */
export class FakeHandle extends EventEmitter implements HidHandle {
  readonly writes: number[][] = [];
  closed = false;

  write(bytes: number[]): Promise<number> {
    if (this.closed) return Promise.reject(new Error('device has been closed'));
    this.writes.push(bytes);
    return Promise.resolve(bytes.length);
  }

  close(): Promise<void> {
    this.closed = true;
    return Promise.resolve();
  }

  /** The remote sends one report. */
  send(report: Uint8Array): void {
    if (!this.closed) this.emit('data', report);
  }
}

/** The backend with (at most) one paired remote. */
export class FakeHid implements HidBackend {
  /** The remote is reachable (paired and awake: a button press brings it back). */
  present = false;
  /** Opening fails with this message (e.g. macOS's refusal). */
  openError: string | null = null;
  handle: FakeHandle | null = null;
  /** Every handle opened, in order. */
  readonly opened: FakeHandle[] = [];
  readonly info: HidDeviceInfo = { vendorId: 0x057e, productId: 0x0306, path: 'fake:wii-1', product: 'Nintendo RVL-CNT-01' };

  devices(): Promise<HidDeviceInfo[]> {
    const others: HidDeviceInfo[] = [{ vendorId: 0x05ac, productId: 0x0343, path: 'fake:keyboard', product: 'Apple Internal Keyboard / Trackpad' }];
    return Promise.resolve(this.present ? [...others, this.info] : others);
  }

  open(path: string): Promise<HidHandle> {
    if (this.openError) return Promise.reject(new Error(this.openError));
    if (!this.present || path !== this.info.path) return Promise.reject(new Error(`cannot open device with path ${path}`));
    this.handle = new FakeHandle();
    this.opened.push(this.handle);
    return Promise.resolve(this.handle);
  }

  /** The remote wakes up (a button press after a drop). */
  connect(): void {
    this.present = true;
  }

  /** The remote drops: out of range or out of battery. Its read fails. */
  drop(): void {
    this.present = false;
    const handle = this.handle;
    this.handle = null;
    if (handle && !handle.closed) handle.emit('error', new Error('could not read from HID device'));
  }

  /** The remote sends one report (no-op while none is open). */
  send(report: Uint8Array): void {
    this.handle?.send(report);
  }
}

/** What macOS answers when Input Monitoring isn't granted (hidapi's text around kIOReturnNotPermitted). */
export const NOT_PERMITTED_ERROR = 'cannot open device with path fake:wii-1: hid_open_path: failed to open IOHIDDevice from mach entry: (0xE00002E2) (iokit/common) not permitted';
