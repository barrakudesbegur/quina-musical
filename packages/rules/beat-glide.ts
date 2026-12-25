// The beat's pulse through a change of song (the user, 4 Dec 2026: "the beat animations (all in general) suddenly stop
// when a song is transitioning. please keep them moving and smothly adjust the speed and timing when a change happens"):
// every beat-driven animation (the phones' `mark-bob`, the garland's `bulb-beat` on the projector and the phones) runs as
// a CSS loop whose period and phase come from here. On a steady grid it is the grid's own loop; when the grid changes
// (the engine sends the incoming song's, anchored on the landing, as the outgoing song's exit starts; a Repeat's seam; a
// Pausa resume; no song any more) the pulse glides from where it is, at its speed then, to the new grid over the change's
// time, phase-locked: it reaches the new grid's cycles exactly as they come (the landing's downbeat on a cycle's start),
// never stops and never jumps. With no beat at all (silence, a voice only, scene music) it eases to a slow idle pulse.
// The glide is only for a change the screen sees happen: on a page's load, or after a link lost, the beat heard isn't
// known, and the first one heard is taken at once, on its grid (a page opened mid-song pulsed at the idle pulse and took
// seconds to reach the song's tempo, 4 Dec).
//
// Times are on one timeline (the caller's: the document timeline in ms, `performance.now()`), phases in the consumer's
// cycles (a bob's left-right swing, a bulb's pulse), so a grid is a cycle's length and one cycle start. The glide is a
// cubic Hermite curve in phase: it starts at the current phase and speed and ends on the new grid's phase (plus whole
// cycles, as many as keep the speed between the two) and speed, so both the position and the speed are continuous.
// Pure: tests/ui/beat-glide.test.ts.

/** A steady pulse: one cycle every `periodMs`, one starting at `anchorMs` (and every period from it, both ways). */
export interface PulseGrid {
  periodMs: number;
  anchorMs: number;
}

/** Where a pulse is at a moment: its phase (in cycles, unbounded: the fraction is the place in the cycle) and its speed
 * (cycles per ms). */
export interface PulseState {
  phase: number;
  rate: number;
}

/** The glide from a state at `t0` to `target`'s cycles at `t1`, `cycles` whole cycles added to the target's own phase. */
export interface Glide {
  t0: number;
  t1: number;
  from: PulseState;
  target: PulseGrid;
  cycles: number;
}

export const BEAT_PULSE = Object.freeze({
  /** No beat (silence, a voice, scene music, a Check): a slow idle pulse, one cycle this long (a beat at 50 a minute). */
  idleBeatMs: 1200,
  /** A new grid with no landing ahead (a Repeat's seam, a Pausa resume, a drift corrected) glides over this long. */
  regridMs: 1600,
  /** To the idle pulse, and from it to a song heard with no landing ahead, over this long. */
  idleGlideMs: 2500,
  /** A landing nearer than this still takes this long (the glide never snaps), and one further glides over at most `maxGlideMs`. */
  minGlideMs: 400,
  maxGlideMs: 20_000,
  /** The same grid again (the engine re-sends a later downbeat): a cycle start within this many ms, a period within this share. */
  toleranceMs: 4,
  periodShare: 0.002,
  /** A side of a swing (a bob's side, a bulb's pulse) never comes faster than this a minute: above it a side takes two
   * beats (or a bar in 3/4; `beatsPerSide`). Keep 158–171 bpm dance tracks on every beat while
   * staying below three pulses per second. */
  maxSidesPerMinute: 178,
});

const mod = (a: number, n: number) => ((a % n) + n) % n;

/** A grid's phase at `t`. */
export const gridPhase = (grid: PulseGrid, t: number): number => (t - grid.anchorMs) / grid.periodMs;

/** Whether two grids pulse alike: periods within `periodShare`, cycle starts within `toleranceMs`. */
export function sameGrid(a: PulseGrid, b: PulseGrid): boolean {
  if (Math.abs(a.periodMs - b.periodMs) > a.periodMs * BEAT_PULSE.periodShare) return false;
  const d = mod(b.anchorMs - a.anchorMs, a.periodMs);
  return Math.min(d, a.periodMs - d) <= BEAT_PULSE.toleranceMs;
}

/**
 * The glide from `from` at `t0` to `target` at `t1` (`t1` > `t0`): the whole cycles to add are those that keep the mean
 * speed nearest the mean of the two speeds, and more while the curve would go back or overshoot (its speed never below
 * zero: Fritsch–Carlson's bound, both end slopes at most three times the mean).
 */
export function glide(from: PulseState, t0: number, target: PulseGrid, t1: number): Glide {
  const span = Math.max(1, t1 - t0);
  const end = t0 + span;
  const own = gridPhase(target, end);
  const rate1 = 1 / target.periodMs;
  let cycles = Math.round(from.phase + ((from.rate + rate1) / 2) * span - own);
  const delta = () => own + cycles - from.phase;
  for (let i = 0; i < 64 && (delta() <= 0 || from.rate * span > 3 * delta() || rate1 * span > 3 * delta()); i++) cycles++;
  return { t0, t1: end, from, target, cycles };
}

/** Where a glide is at `t`: before `t0` the start's own speed, after `t1` the target grid's. */
export function glideAt(g: Glide, t: number): PulseState {
  if (t >= g.t1) return { phase: gridPhase(g.target, t) + g.cycles, rate: 1 / g.target.periodMs };
  if (t <= g.t0) return { phase: g.from.phase + g.from.rate * (t - g.t0), rate: g.from.rate };
  const T = g.t1 - g.t0;
  const s = (t - g.t0) / T;
  const p0 = g.from.phase;
  const p1 = gridPhase(g.target, g.t1) + g.cycles;
  const m0 = g.from.rate * T;
  const m1 = T / g.target.periodMs;
  const s2 = s * s;
  const s3 = s2 * s;
  const phase = (2 * s3 - 3 * s2 + 1) * p0 + (s3 - 2 * s2 + s) * m0 + (-2 * s3 + 3 * s2) * p1 + (s3 - s2) * m1;
  const slope = (6 * s2 - 6 * s) * p0 + (3 * s2 - 4 * s + 1) * m0 + (-6 * s2 + 6 * s) * p1 + (3 * s2 - 2 * s) * m1;
  return { phase, rate: slope / T };
}

/** A CSS loop at a state: its period (`cycles` cycles at the speed then: a bob's loop is two sides) and its delay, for an
 * animation whose start time is pinned to the timeline's zero (`delay` in (−period, 0]), so it stands at the state's
 * place in its loop at `t`. */
export interface PulseCss {
  periodMs: number;
  delayMs: number;
}

export function pulseCss(state: PulseState, t: number, cycles = 1): PulseCss {
  // The animation starts at document time zero. Reducing the delay with a different period from the one
  // written to CSS multiplies the rounding error by every beat since the tab opened (hours on the projector).
  const periodMs = Math.round((cycles * 1000) / Math.max(state.rate, 1e-9)) / 1000;
  const d = mod(t - mod(state.phase / cycles, 1) * periodMs, periodMs);
  const delayMs = Math.round((d - periodMs) * 1000) / 1000;
  return { periodMs, delayMs: delayMs <= -periodMs || delayMs === 0 ? 0 : delayMs };
}

/** Both garlands reach peak brightness at the 10% keyframe. Put that peak on the beat itself. */
export interface BulbPulseCss extends PulseCss {
  /** A three-group chase advances by one group on every beat. */
  sweep: PulseCss;
}

export function bulbPulseCss(state: PulseState, t: number): BulbPulseCss {
  return { ...pulseCss({ ...state, phase: state.phase + 0.1 }, t), sweep: pulseCss(state, t, 3) };
}

/**
 * Follows the grid heard (`hear`, whenever it may have changed) and says where the pulse is (`at`), gliding at every
 * change. `null` is no beat: the idle pulse. A grid whose cycle starts ahead of now (a Spin's landing) is reached there;
 * any other new grid over `regridMs` (`idleGlideMs` to and from the idle pulse). The same grid again changes nothing.
 * Until the beat heard is known (from its creation, a page's load, and after `forget`) the pulse runs at the idle pulse
 * or its last course, and the first grid heard is taken at once: on its grid, phase-locked, no glide.
 */
export class PulseFollower {
  private current: Glide;
  private goal: PulseGrid | null = null;
  private known = false;
  private readonly idleMs: number;

  constructor(idleMs: number = BEAT_PULSE.idleBeatMs, nowMs = 0) {
    this.idleMs = idleMs;
    const idle = { periodMs: idleMs, anchorMs: nowMs };
    this.current = { t0: nowMs, t1: nowMs, from: { phase: 0, rate: 1 / idleMs }, target: idle, cycles: 0 };
  }

  /** The grid heard now (or null), at `nowMs`. @returns whether the pulse changed course. */
  hear(grid: PulseGrid | null, nowMs: number, idleAnchorMs?: number): boolean {
    const target = grid ?? { periodMs: this.idleMs, anchorMs: idleAnchorMs ?? nowMs };
    if (!this.known) {
      this.known = true;
      if (grid !== null && (this.goal === null || !sameGrid(this.goal, grid))) {
        this.current = { t0: nowMs, t1: nowMs, from: { phase: gridPhase(grid, nowMs), rate: 1 / grid.periodMs }, target: grid, cycles: 0 };
        this.goal = grid;
        return true;
      }
    }
    if (grid === null && this.goal === null && (idleAnchorMs === undefined || sameGrid(this.current.target, target))) return false;
    if (grid !== null && this.goal !== null && sameGrid(this.goal, grid)) return false;
    const from = this.at(nowMs);
    const ahead = grid !== null && grid.anchorMs > nowMs;
    const span = ahead ? grid.anchorMs - nowMs : grid !== null && this.goal !== null ? BEAT_PULSE.regridMs : BEAT_PULSE.idleGlideMs;
    const t1 = nowMs + Math.min(BEAT_PULSE.maxGlideMs, Math.max(BEAT_PULSE.minGlideMs, span));
    this.current = glide(from, nowMs, target, t1);
    this.goal = grid;
    return true;
  }

  /** The beat heard is no longer known (a link lost, the screen's data stale): the pulse keeps its course, and the next
   * grid heard is taken at once, as on a page's load, unless it is the one it already follows. */
  forget(): void {
    this.known = false;
  }

  at(t: number): PulseState {
    return glideAt(this.current, t);
  }

  /** The CSS loop at `t` (pulseCss). */
  css(t: number): PulseCss {
    return pulseCss(this.at(t), t);
  }

  /** When the running glide ends: from then on the CSS loop of the grid holds by itself. */
  get settlesAt(): number {
    return this.current.t1;
  }

  /** How long the running glide takes, from its start. */
  get glideMs(): number {
    return this.current.t1 - this.current.t0;
  }

  /** The beat heard (null: the idle pulse). */
  get heard(): PulseGrid | null {
    return this.goal;
  }
}

/** How many beats one side of a swing (a bob's side, a bulb's pulse) takes: one, or for a fast pulse the fewest that
 * divide the bar (2, or a bar of 3) and bring it under `maxPerMinute`, so it always starts on a beat and on the bar's
 * downbeat. */
export function beatsPerSide(bpm: number, beatsPerBar: number, maxPerMinute: number): number {
  const options = [1, ...[2, 3, 4, 6, 8].filter((n) => n <= beatsPerBar && beatsPerBar % n === 0)];
  if (!options.includes(beatsPerBar)) options.push(beatsPerBar);
  return options.find((n) => bpm / n <= maxPerMinute) ?? options.at(-1) ?? 1;
}

/** A song's beat (bpm, metre, a downbeat on the timeline) as a pulse of `beatsPerCycle(bpm, beatsPerBar)` beats a cycle,
 * a cycle starting on that downbeat. */
export function beatGrid(beat: { bpm: number; beatsPerBar: number; downbeatMs: number }, beatsPerCycle: (bpm: number, beatsPerBar: number) => number): PulseGrid {
  return { periodMs: (beatsPerCycle(beat.bpm, beat.beatsPerBar) * 60_000) / beat.bpm, anchorMs: beat.downbeatMs };
}

/** A song's beat as the screens' pulse: one cycle a side (`beatsPerSide` under `maxSidesPerMinute`), from its downbeat. */
export function sidePulseGrid(beat: { bpm: number; beatsPerBar: number; downbeatMs: number }): PulseGrid {
  return beatGrid(beat, (bpm, bar) => beatsPerSide(bpm, bar, BEAT_PULSE.maxSidesPerMinute));
}
