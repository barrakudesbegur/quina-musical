// The remote's rumble: patterns of on/off durations played on its motor, which is only on or off (the rumble bit of
// every output report). Shared by both readers of the remote (driver.ts over WebHID, the Mac app's hid.ts over
// node-hid); each says how it sets the motor.

export class RumblePlayer {
  private readonly setMotor: (on: boolean) => void;
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor(setMotor: (on: boolean) => void) {
    this.setMotor = setMotor;
  }

  /**
   * Play a pattern: on/off durations in ms, starting with on; then `loop`, over and over, when there is one (a gentle
   * vibration that lasts). A new pattern cuts the previous one, its loop included; an empty one stops the motor.
   */
  play(pattern: readonly number[], loop: readonly number[] = []): void {
    this.cancel();
    const repeat = loop.reduce((sum, ms) => sum + ms, 0) > 0;
    const step = (steps: readonly number[], i: number): void => {
      if (i >= steps.length) {
        if (repeat) return step(loop, 0);
        return this.setMotor(false);
      }
      this.setMotor(i % 2 === 0);
      this.timer = setTimeout(() => step(steps, i + 1), steps[i]);
    };
    step(pattern, 0);
  }

  /** Stop where it is (the remote goes away): the motor is left as the caller leaves it. */
  cancel(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }
}
