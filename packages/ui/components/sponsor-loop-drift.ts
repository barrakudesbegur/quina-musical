// G4 · the endless sponsor list's own slow motion (SponsorLoop; ANIMATIONS.md › logo-drift): one element's transform,
// added to the browser's scrolling and never written as scrollTop (iOS rounds that to whole pixels, so a slow drift
// would stutter, and writing it kills a fling's momentum). At its steady speed it is one Web Animation on the
// compositor, with no script running; while it speeds up or slows down the animation is paused and its time is set
// once a frame, which every engine draws the same (a changing playbackRate restarts Safari's and Chrome's compositor
// animations each time). The ramps are sponsor-loop.ts driftSpeed.
import { driftSpeed } from './sponsor-loop.ts';

export class LoopDriftMotion {
  readonly #track: HTMLElement;
  readonly #pxPerSec: number;
  readonly #spanPx: number;
  /** Called after each step of a ramp (the list moved: its copies may need to). */
  readonly #onstep: () => void;
  #animation: Animation;
  /** Which way the animation runs: 1 moves the list up the screen. */
  #way: 1 | -1 = 1;
  /** px/s now (signed as `offset`), and what it's changing to. */
  #speed = 0;
  #target = 0;
  #frame = 0;

  constructor(track: HTMLElement, options: { pxPerSec: number; spanPx: number; onstep: () => void }) {
    this.#track = track;
    this.#pxPerSec = options.pxPerSec;
    this.#spanPx = options.spanPx;
    this.#onstep = options.onstep;
    this.#animation = this.#build(0);
  }

  /** How far the drift has taken the list up the screen, px. */
  get offset(): number {
    const ms = Number(this.#animation.currentTime ?? 0);
    return this.#way * ((ms / 1000) * this.#pxPerSec - this.#spanPx);
  }

  /** Changes the speed to the drift's own, up (1) or down (−1) the screen, or to a stop (0), over `overMs`. */
  drive(way: 1 | 0 | -1, overMs: number): void {
    const target = way * this.#pxPerSec;
    if (target === this.#target) return;
    const offset = this.#halt();
    const from = this.#speed;
    this.#target = target;
    if (way !== 0 && way !== this.#way) {
      this.#way = way;
      this.#rebuild(offset);
    }
    const start = performance.now();
    let at = start;
    let place = offset;
    const step = (now: number) => {
      const speed = driftSpeed(from, target, now - start, overMs);
      place += (((this.#speed + speed) / 2) * Math.max(0, now - at)) / 1000;
      at = Math.max(at, now);
      this.#speed = speed;
      this.#place(place);
      if (now - start < overMs) this.#frame = requestAnimationFrame(step);
      else if (target !== 0) this.#run(now);
      this.#onstep();
    };
    this.#frame = requestAnimationFrame(step);
  }

  /** Stops at once, where it is. */
  hold(): void {
    this.#halt();
    this.#speed = 0;
    this.#target = 0;
  }

  /** Moves the list up by `px` (whole laps: nothing changes on screen) without changing its speed. */
  shift(px: number): void {
    if (px === 0) return;
    const running = this.#animation.playState === 'running';
    this.#place(this.offset + px);
    if (running) this.#run(Number(document.timeline.currentTime));
  }

  destroy(): void {
    cancelAnimationFrame(this.#frame);
    this.#animation.cancel();
  }

  /** Stops the motion (a ramp or the steady run) and says where the list is. */
  #halt(): number {
    cancelAnimationFrame(this.#frame);
    const offset = this.offset;
    if (this.#animation.playState === 'running') {
      this.#animation.pause();
      this.#place(offset);
    }
    return offset;
  }

  /** The steady run, from where it is: the start time is set outright, so it never waits a frame to begin. */
  #run(nowMs: number): void {
    this.#animation.startTime = nowMs - Number(this.#animation.currentTime ?? 0);
  }

  #place(offset: number): void {
    this.#animation.currentTime = ((this.#way * offset + this.#spanPx) / this.#pxPerSec) * 1000;
  }

  #rebuild(offset: number): void {
    const before = this.#animation;
    this.#animation = this.#build(offset);
    before.cancel();
  }

  #build(offset: number): Animation {
    const span = this.#way * this.#spanPx;
    const animation = this.#track.animate([{ transform: `translateY(${span}px)` }, { transform: `translateY(${-span}px)` }], {
      duration: ((2 * this.#spanPx) / this.#pxPerSec) * 1000,
      easing: 'linear',
      fill: 'both',
    });
    animation.pause();
    animation.currentTime = ((this.#way * offset + this.#spanPx) / this.#pxPerSec) * 1000;
    return animation;
  }
}
