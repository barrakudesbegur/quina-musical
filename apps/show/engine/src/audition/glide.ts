// The quick review's pictures move instead of jumping (the user, 18 Dec: "now they instantly change and it disorients
// me a lot"): a value the canvases draw glides to its new target over a short time, from wherever it is, so a key held
// down or a second press mid-way carries on smoothly. Times are performance.now() milliseconds; the README's
// "Animations" table lists each glide.

/** Fast at first, settling at the end (a cubic ease-out). */
export const easeOut = (t: number): number => 1 - (1 - t) ** 3;

export class Glide {
  private from = 0;
  private to = 0;
  private start = 0;
  private duration = 0;
  private placed = false;

  /** Where it is drawn at `now`. */
  value(now: number): number {
    if (this.duration <= 0) return this.to;
    const t = Math.min(1, Math.max(0, (now - this.start) / this.duration));
    return this.from + (this.to - this.from) * easeOut(t);
  }

  get target(): number {
    return this.to;
  }

  /** Whether it has a value yet (the first one is placed, never glided to). */
  get ready(): boolean {
    return this.placed;
  }

  /** Glide from where it is now to `to`. */
  go(to: number, now: number, durationMs: number): void {
    if (!this.placed) return this.jump(to);
    this.from = this.value(now);
    this.to = to;
    this.start = now;
    this.duration = durationMs;
  }

  /** Be at `to` at once. */
  jump(to: number): void {
    this.from = this.to = to;
    this.duration = 0;
    this.placed = true;
  }
}

/** Whether the system asks for less motion: the glides then jump, and the pictures only fade. */
export const reducedMotion = (): boolean => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
