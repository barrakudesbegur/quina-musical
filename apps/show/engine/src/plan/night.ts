// The night aimed at one end (the user, 18 Dec 2026, Q1 (a), Q2 (a)). Pure functions, tested in Node.
//
// - NightLearner: what tonight really takes, from the journal's facts and times only (a resumed show replays its journal,
//   so it learns the same): the landing gaps against the slots the engine aimed at (a Pace by hand, early taps, Holds),
//   a Line's stop, the Check, the Celebration, each round's intro, how the Breaks run against their countdowns, and the
//   long stops (Aguanta, Parlem or Pausa: a Pausa is not journaled, so it counts in the gap or Break it fell in). Each one
//   starts at the config's allowance and moves towards tonight's values, the latest weighing most (the 2025 backtest's
//   forecaster D: temp/schedule-forecast-2026-12-18/backtest.md).
// - nightWalk: the rest of the night from now, round by round, with those values and a steer `u`.
// - steerFor: the steer that brings the night's end to the target, as one fraction of each lever's room: the normal
//   rounds' early and mid songs (the Pace's factor, PACE.nudgeLimits) and the normal Breaks to come (their countdowns,
//   NIGHT.breakLimitsSec). Only when those are at their fastest and it still isn't enough, a second gear: the normal rounds'
//   last songs without their extra length, and a Throw's Break. Never the Desgraciat or the Especial (never `steerable`).
import { firstPlaySec, type JournalEntry, type NightLearned, type PlayedRound, type RoundKind } from '@quina/protocol';
import { NIGHT, PACE, SCHEDULE } from '../config.ts';
import { slotsSec, type Gaps, type ScheduleConfig } from './pace.ts';

export type NightConfig = typeof NIGHT;
const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));

/** The allowances the forecast starts from (config.ts SCHEDULE): what it learns moves away from them. */
export function priorLearned(cfg: ScheduleConfig = SCHEDULE): NightLearned {
  return {
    slotFactor: 1,
    lineStopSec: cfg.lineCheckSec,
    checkSec: Math.max(0, cfg.bingoCheckSec - cfg.celebrationSec),
    celebrationSec: cfg.celebrationSec,
    introSec: cfg.introSec,
    breakOverSec: 0,
    stopsSec: 0,
    songs: 0,
    rounds: 0,
  };
}

interface LandingFact {
  atMs: number;
  position: number;
  songId: number;
  /** The slot the engine aimed it at (the entry's `slotSec`); null for a round's first landing or an older journal. */
  slotSec: number | null;
  /** The Pace then, and whether it was the song's first play in the Game: an older journal's aimed slot. */
  pace: number;
  firstPlay: boolean;
  /** A Back came between it and the landing before. */
  afterUndo: boolean;
}

interface RoundFacts {
  number: number;
  kind: RoundKind;
  /** Its intro's start (the last `scene.changed` to `roundStart` for it before its Shuffle); null if none was seen. */
  introStartMs: number | null;
  /** Its Shuffle; null when resumed by hand. */
  shuffledMs: number | null;
  /** Resumed by hand (`round.resumed`): its songs before it have no times. */
  resumed: boolean;
  /** The landings that count, in order. */
  landings: LandingFact[];
  undoPending: boolean;
  claimKinds: Map<string, string>;
  claimOpenedMs: number[];
  lineConfirmedMs: number | null;
  winMs: number | null;
  /** The first scene after its win (its Break, the next intro, the end). */
  afterWinMs: number | null;
  /** The Break after it: when it started, the countdown's end the presenters or Auto set, when the next intro started. */
  breakStartMs: number | null;
  breakGuideEndMs: number | null;
  breakEndMs: number | null;
}

/** What the learner needs of the plan: each Break's planned length (s) and whether a Throw sets it. */
export interface BreakPlan {
  plannedSec(afterRound: number): number;
  isThrow(afterRound: number): boolean;
}

/**
 * Tonight's times, from the journal's entries (`observe` each, live or replayed: the same entries give the same values).
 * `learned` works them out on demand, cached until the next entry.
 */
export class NightLearner {
  private readonly rounds = new Map<number, RoundFacts>();
  /** Round numbers in the order they started. */
  private readonly order: number[] = [];
  private pendingIntro: { round: number; atMs: number } | null = null;
  private pace: number = PACE.defaultSec;
  /** Songs counted in the rounds before the one in play (first plays, D174). */
  private readonly played = new Set<number>();
  private version = 0;
  private cache: { version: number; key: string; value: NightLearned } | null = null;

  /** The round's intro start, as the journal has it; null when none was seen. */
  introStartMs(round: number): number | null {
    if (this.pendingIntro?.round === round) return this.pendingIntro.atMs;
    return this.rounds.get(round)?.introStartMs ?? null;
  }

  /** When the round's Line was confirmed, or null. */
  lineConfirmedMs(round: number): number | null {
    return this.rounds.get(round)?.lineConfirmedMs ?? null;
  }

  /** When the night's first round's intro started (the welcome), or null. */
  firstIntroMs(): number | null {
    const first = this.order[0];
    return first != null ? this.rounds.get(first)?.introStartMs ?? null : this.pendingIntro?.atMs ?? null;
  }

  /** Tonight's rounds as they went, in order, the one introduced or in play last (the state's `schedule.played`). */
  playedRounds(): PlayedRound[] {
    const intro = this.pendingIntro;
    const begun = this.order.filter((n) => n !== intro?.round).map((n): PlayedRound => {
      const r = this.rounds.get(n)!;
      return { number: n, startMs: r.introStartMs ?? r.shuffledMs, endMs: r.afterWinMs ?? r.breakStartMs };
    });
    return intro ? [...begun, { number: intro.round, startMs: intro.atMs, endMs: null }] : begun;
  }

  /** Count actual landings, including repeats across rounds, excluding undos. */
  playCounts(): Map<number, number> {
    const counts = new Map<number, number>();
    for (const round of this.rounds.values()) {
      for (const { songId } of round.landings) counts.set(songId, (counts.get(songId) ?? 0) + 1);
    }
    return counts;
  }

  observe(entry: JournalEntry): void {
    this.version++;
    switch (entry.kind) {
      case 'round.started':
      case 'round.resumed': {
        const last = this.order.at(-1);
        const prev = last != null ? this.rounds.get(last) : null;
        if (prev) for (const l of prev.landings) this.played.add(l.songId);
        if (entry.kind === 'round.resumed') for (const id of entry.queue.slice(0, entry.position + 1)) this.played.add(id);
        this.pace = entry.settings.pace;
        const introStartMs = this.pendingIntro?.round === entry.round ? this.pendingIntro.atMs : null;
        this.pendingIntro = null;
        this.rounds.set(entry.round, {
          number: entry.round, kind: entry.roundKind, introStartMs, shuffledMs: entry.kind === 'round.started' ? entry.atMs : null, resumed: entry.kind === 'round.resumed', landings: [], undoPending: false,
          claimKinds: new Map(), claimOpenedMs: [], lineConfirmedMs: null, winMs: null, afterWinMs: null, breakStartMs: null, breakGuideEndMs: null, breakEndMs: null,
        });
        const i = this.order.indexOf(entry.round);
        if (i >= 0) this.order.splice(i, 1);
        this.order.push(entry.round);
        return;
      }
      case 'settings.changed':
        this.pace = entry.settings.pace;
        return;
      case 'song.landed': {
        const r = this.rounds.get(entry.round);
        if (!r) return;
        r.landings.push({
          atMs: entry.atMs, position: entry.position, songId: entry.songId, slotSec: typeof entry.slotSec === 'number' && entry.slotSec > 0 ? entry.slotSec : null,
          pace: this.pace, firstPlay: !this.played.has(entry.songId), afterUndo: r.undoPending,
        });
        r.undoPending = false;
        return;
      }
      case 'landing.undone': {
        const r = this.rounds.get(entry.round);
        if (!r) return;
        const i = r.landings.findLastIndex((l) => l.position === entry.position);
        if (i >= 0) r.landings.splice(i, 1);
        r.undoPending = true;
        return;
      }
      case 'claim.opened': {
        const r = this.rounds.get(entry.round);
        if (!r) return;
        r.claimKinds.set(entry.claimId, entry.winKind);
        r.claimOpenedMs.push(entry.atMs);
        return;
      }
      case 'claim.decided': {
        const r = this.rounds.get(entry.round);
        const kind = r?.claimKinds.get(entry.claimId);
        if (r && entry.verdict === 'valid' && (kind === 'bingo' || kind === 'standing') && r.winMs == null) r.winMs = entry.atMs;
        return;
      }
      case 'line.confirmed': {
        const r = this.rounds.get(entry.round);
        if (r && r.lineConfirmedMs == null) r.lineConfirmedMs = entry.atMs;
        return;
      }
      case 'scene.changed': {
        const atMs = entry.sinceMs ?? entry.atMs;
        const last = this.order.at(-1);
        const prev = last != null ? this.rounds.get(last) : null;
        if (entry.scene === 'roundStart') {
          // The next round's intro: the Break before it ends here (F56: the latest intro, after a way back to the Break).
          if (prev && entry.round !== prev.number) {
            if (prev.winMs != null && prev.afterWinMs == null) prev.afterWinMs = entry.atMs;
            if (prev.breakStartMs != null) prev.breakEndMs = entry.atMs;
          }
          // The night's first intro counts from its Welcome (the entry of its second step says since when).
          this.pendingIntro = { round: entry.round, atMs };
        } else if (entry.scene === 'before') {
          this.pendingIntro = null;
        } else if (entry.scene === 'interval') {
          const r = this.rounds.get(entry.round);
          if (r) {
            if (r.winMs != null && r.afterWinMs == null) r.afterWinMs = atMs;
            r.breakStartMs ??= atMs;
            r.breakEndMs = null;
          }
          this.pendingIntro = null;
        } else if (entry.scene === 'after') {
          if (prev && prev.winMs != null && prev.afterWinMs == null) prev.afterWinMs = entry.atMs;
        }
        return;
      }
      case 'interval.end': {
        const r = this.rounds.get(entry.round);
        if (r) r.breakGuideEndMs = entry.endMs;
        return;
      }
      default:
        return;
    }
  }

  /** What tonight has taught so far (the allowances moved towards it), for the forecast. Cached until the next entry. */
  learned(plan: BreakPlan, cfg: ScheduleConfig = SCHEDULE, night: NightConfig = NIGHT, planKey = ''): NightLearned {
    if (this.cache && this.cache.version === this.version && this.cache.key === planKey) return this.cache.value;
    const value = this.compute(plan, cfg, night);
    this.cache = { version: this.version, key: planKey, value };
    return value;
  }

  private compute(plan: BreakPlan, cfg: ScheduleConfig, night: NightConfig): NightLearned {
    const prior = priorLearned(cfg);
    const decay = 0.5 ** (1 / night.halfLifeSongs);
    let sumW = 0;
    let sumWR = 0;
    let songs = 0;
    const lines: number[] = [];
    const checks: number[] = [];
    const celebrations: number[] = [];
    const intros: number[] = [];
    const breaks: number[] = [];
    const stops: number[] = [];
    const [lo, hi] = night.ratioLimits;
    for (const [k, number] of this.order.entries()) {
      const r = this.rounds.get(number)!;
      let roundStops = 0;
      for (let i = 1; i < r.landings.length; i++) {
        const prev = r.landings[i - 1]!;
        const l = r.landings[i]!;
        const gap = (l.atMs - prev.atMs) / 1000;
        if (!(gap > 0)) continue;
        const aimed = l.slotSec ?? (l.firstPlay ? firstPlaySec(l.pace) : l.pace);
        const expected = aimed * night.alignRatio;
        const inGap = (t: number | null) => t != null && t > prev.atMs && t <= l.atMs;
        if (inGap(r.lineConfirmedMs)) {
          lines.push(Math.max(0, gap - expected));
          continue;
        }
        if (r.claimOpenedMs.some(inGap) || l.afterUndo) {
          roundStops += Math.max(0, gap - expected);
          continue;
        }
        let ratio = gap / aimed;
        if (ratio > hi) {
          roundStops += (ratio - hi) * aimed;
          ratio = hi;
        }
        sumW = sumW * decay + 1;
        sumWR = sumWR * decay + Math.max(lo, ratio);
        songs++;
      }
      const first = r.landings[0];
      const last = r.landings.at(-1);
      // The night's first intro is the welcome: its round starts at the plan's start, and no later intro is like it.
      if (k > 0 && !r.resumed && first && r.introStartMs != null) intros.push((first.atMs - r.introStartMs) / 1000);
      if (r.winMs != null && last) checks.push((r.winMs - last.atMs) / 1000);
      if (r.winMs != null && r.afterWinMs != null) celebrations.push((r.afterWinMs - r.winMs) / 1000);
      if (r.winMs != null) stops.push(Math.min(night.stopsMaxSec, roundStops));
      if (r.breakStartMs != null && r.breakEndMs != null && !plan.isThrow(r.number)) {
        const countdown = (r.breakGuideEndMs ?? r.breakStartMs + 1000 * plan.plannedSec(r.number)) - r.breakStartMs;
        breaks.push(clamp((r.breakEndMs - r.breakStartMs - countdown) / 1000, Math.max(-countdown / 1000, -night.breakOverMaxSec), night.breakOverMaxSec));
      }
    }
    const m = (sumWR + night.priorSongs * night.alignRatio) / (sumW + night.priorSongs);
    const perRound = (xs: number[], p: number, lo: number, hi: number) => {
      let w = 0;
      let wx = 0;
      for (const x of xs) {
        const d = 0.5 ** (1 / night.halfLifeRounds);
        w = w * d + 1;
        wx = wx * d + clamp(x, lo, hi);
      }
      return (night.priorRounds * p + wx) / (night.priorRounds + w);
    };
    const top = night.roundTimeMaxFactor;
    return {
      slotFactor: m / night.alignRatio,
      lineStopSec: perRound(lines, prior.lineStopSec, 0, top * prior.lineStopSec),
      checkSec: perRound(checks, prior.checkSec, 0, top * prior.checkSec),
      celebrationSec: perRound(celebrations, prior.celebrationSec, 0, top * prior.celebrationSec),
      introSec: perRound(intros, prior.introSec, prior.introSec / 4, top * prior.introSec),
      breakOverSec: perRound(breaks, 0, -Infinity, Infinity),
      stopsSec: perRound(stops, 0, 0, night.stopsMaxSec),
      songs,
      rounds: checks.length,
    };
  }
}

// ---------------------------------------------------------------------------------------------- the forecast
/** A round in the night's forecast: the round in play (or whose intro is on), then each round to come. */
export interface NightRound {
  number: number;
  kind: RoundKind;
  /** Its expected songs, all of them (at least two more than landed for the round in play). */
  songs: number;
  /** Its songs landed so far (0 for a round to come). */
  landed: number;
  /** First plays among its landing gaps still to come. */
  firstPlays: number;
  pace: number;
  gaps: Gaps;
  /** Auto may steer its early and mid songs: a normal round, in Auto. */
  steerable: boolean;
  /** Its Line is behind it (confirmed, or a Desgraciat round, which has none). */
  lineDone: boolean;
}

/** The Break after a round: its planned length, and whether a Throw sets it (never steered). */
export interface NightBreak {
  plannedSec: number;
  throw: boolean;
}

/** Where the night is now, for the walk. */
export type NightNow =
  | { at: 'before'; startMs: number }
  | { at: 'intro'; introStartMs: number }
  | { at: 'play'; lastLandingMs: number; lineInGap: boolean }
  | { at: 'won'; winMs: number }
  | { at: 'break'; guideEndMs: number; throw: boolean }
  | { at: 'after'; endMs: number };

export interface NightArgs {
  nowMs: number;
  now: NightNow;
  /** rounds[0]: the round in play, won, or introduced; or the next one at the doors and in a Break. Then the rounds to come. */
  rounds: readonly NightRound[];
  /** breaks[i]: the Break after rounds[i] (none after the last). In a Break, the current one is `now`'s, not here. */
  breaks: readonly (NightBreak | null)[];
  learned: NightLearned;
  /** The night's first intro, the welcome (its own allowance, never learned): SCHEDULE.welcomeSec. */
  welcomeSec?: number;
  /** The steer: 0 none, up to 1 as fast as the levers go, down to −1 as slow; from 1 to 2, the second gear too. */
  steer?: number;
  night?: NightConfig;
}

export interface NightWalk {
  /** When the night ends: the last round's Celebration over. */
  endMs: number;
  /** When rounds[0] is won (its last landing's Check over). */
  roundEndMs: number;
  /** Each round not started yet: when its intro should start. */
  starts: { number: number; startMs: number }[];
  /** The steerable songs' seconds (unsteered) and the normal Breaks' room, down to the shortest and up to the longest. */
  steerSongSec: number;
  breakDownSec: number;
  breakUpSec: number;
  /** What the second gear can win: the steerable rounds' last songs, and the Throws' Breaks down to their shortest. */
  gearSec: number;
  /** The countdown the next normal Break to come gets with this steer (null: none left). */
  nextBreakSec: number | null;
}

/** The Pace's factor for a steer (1 − 30% … 1 + 20%: PACE.nudgeLimits). */
export function steerFactor(u: number): number {
  const [lo, hi] = PACE.nudgeLimits;
  return u >= 0 ? 1 - Math.min(1, u) * (1 - lo) : 1 - u * (hi - 1);
}

/** How far into the second gear a steer is, 0..1: only what is beyond the first one's limit. */
const secondGear = (u: number): number => clamp(u - 1, 0, 1);

/** What the second gear leaves of the late and final Phases' stretch (pace.ts slotSec), down to PACE.lateGear. */
export function lateFactor(u: number): number {
  return 1 - secondGear(u) * (1 - PACE.lateGear);
}

/** A Throw's Break for a steer: its planned minutes, shorter only in the second gear, down to NIGHT.throwMinSec. */
export function steerThrowSec(u: number, plannedSec: number, night: NightConfig = NIGHT): number {
  return plannedSec - secondGear(u) * Math.max(0, plannedSec - night.throwMinSec);
}

/** A normal Break's countdown for a steer, between NIGHT.breakLimitsSec (widened to hold its planned length). */
export function steerBreakSec(u: number, plannedSec: number, night: NightConfig = NIGHT): number {
  const lo = Math.min(night.breakLimitsSec[0], plannedSec);
  const hi = Math.max(night.breakLimitsSec[1], plannedSec);
  return u >= 0 ? plannedSec - Math.min(1, u) * (plannedSec - lo) : plannedSec - u * (hi - plannedSec);
}

/** The night from now, round by round, with the learned times and the steer `u`. */
export function nightWalk({ nowMs, now, rounds, breaks, learned: L, welcomeSec = SCHEDULE.welcomeSec, steer: u = 0, night = NIGHT }: NightArgs): NightWalk {
  /** A round's intro: the welcome for the night's first (round 1), else the learned one. */
  const introOf = (r: NightRound) => (r.number === 1 ? welcomeSec : L.introSec);
  const f = steerFactor(u);
  let steerSongSec = 0;
  let breakDownSec = 0;
  let breakUpSec = 0;
  let gearSec = 0;
  let nextBreakSec: number | null = null;
  const starts: { number: number; startMs: number }[] = [];
  if (now.at === 'after' || !rounds.length) {
    const endMs = now.at === 'after' ? now.endMs : nowMs;
    return { endMs, roundEndMs: endMs, starts, steerSongSec, breakDownSec, breakUpSec, gearSec, nextBreakSec };
  }
  /** A round's rest from its last landing (or its first, for a round to come): its gaps, Line, Check and stops. */
  const rest = (r: NightRound, { lineInGap = false } = {}) => {
    const gapsLeft = Math.max(0, r.songs - Math.max(1, r.landed));
    const allGaps = Math.max(1, r.songs - 1);
    const songSec = slotsSec({ pace: r.pace, songs: gapsLeft, firstPlays: r.firstPlays, gaps: r.gaps }) * L.slotFactor;
    const steerGaps = r.steerable ? clamp(Math.round(night.steerableShare * r.songs) - Math.max(0, r.landed - 1), 0, gapsLeft) : 0;
    const steerSec = gapsLeft > 0 ? (songSec * steerGaps) / gapsLeft : 0;
    steerSongSec += steerSec;
    const lateSec = r.steerable ? (songSec - steerSec) * night.lateGearWins : 0;
    gearSec += lateSec;
    const firstGap = gapsLeft > 0 ? songSec / gapsLeft : 0;
    const line = r.lineDone && !lineInGap ? 0 : L.lineStopSec;
    const total = songSec - steerSec * (1 - f) - lateSec * secondGear(u) + line + L.checkSec + (L.stopsSec * gapsLeft) / allGaps;
    // What comes first: the next landing (with the Line's stop if it is in this gap), else the Check.
    const first = gapsLeft > 0 ? firstGap + (lineInGap ? L.lineStopSec : 0) : L.checkSec;
    return { total, first, firstGap };
  };
  const breakSec = (b: NightBreak) => {
    if (b.throw) {
      gearSec += Math.max(0, b.plannedSec - night.throwMinSec);
      return steerThrowSec(u, b.plannedSec, night);
    }
    const lo = Math.min(night.breakLimitsSec[0], b.plannedSec);
    const hi = Math.max(night.breakLimitsSec[1], b.plannedSec);
    breakDownSec += b.plannedSec - lo;
    breakUpSec += hi - b.plannedSec;
    const sec = steerBreakSec(u, b.plannedSec, night);
    nextBreakSec ??= sec;
    return Math.max(0, sec + L.breakOverSec);
  };
  const r0 = rounds[0]!;
  let t: number;
  let roundEndMs: number;
  switch (now.at) {
    case 'won':
      roundEndMs = now.winMs;
      t = Math.max(nowMs, now.winMs + 1000 * L.celebrationSec);
      break;
    case 'play': {
      const { total, first } = rest(r0, { lineInGap: now.lineInGap });
      roundEndMs = now.lastLandingMs + 1000 * total + Math.max(0, nowMs - (now.lastLandingMs + 1000 * first));
      t = roundEndMs + 1000 * L.celebrationSec;
      break;
    }
    default: {
      // The round's intro: at the doors from the plan's start (or now), in a Break from its end (or now), or on already.
      let introMs: number;
      if (now.at === 'before') introMs = Math.max(nowMs, now.startMs);
      else if (now.at === 'break') introMs = Math.max(nowMs, now.guideEndMs + (now.throw ? 0 : 1000 * L.breakOverSec));
      else introMs = now.introStartMs;
      if (now.at !== 'intro') starts.push({ number: r0.number, startMs: introMs });
      const { total, firstGap } = rest(r0);
      // Its first landing: an intro's length after its start, and never sooner than a Spin from now.
      const firstMs = Math.max(introMs + 1000 * introOf(r0), nowMs + 1000 * firstGap);
      roundEndMs = firstMs + 1000 * total;
      t = roundEndMs + 1000 * L.celebrationSec;
    }
  }
  for (let i = 1; i < rounds.length; i++) {
    const b = breaks[i - 1];
    if (b) t += 1000 * breakSec(b);
    const r = rounds[i]!;
    starts.push({ number: r.number, startMs: t });
    t += 1000 * (introOf(r) + rest(r).total + L.celebrationSec);
  }
  return { endMs: t, roundEndMs, starts, steerSongSec, breakDownSec, breakUpSec, gearSec, nextBreakSec };
}

/**
 * The steer that ends the night at the target (positive: late, so faster songs and shorter Breaks), from the walk with
 * none: the gap over each lever's room in that direction, as one fraction of all of them, within −1…1; what is left of it
 * then goes to the second gear, as a fraction of its own room (1…2).
 */
export function steerToTarget(unsteered: NightWalk, targetEndMs: number): number {
  const gapSec = (unsteered.endMs - targetEndMs) / 1000;
  const [lo, hi] = PACE.nudgeLimits;
  const room = gapSec >= 0 ? (1 - lo) * unsteered.steerSongSec + unsteered.breakDownSec : (hi - 1) * unsteered.steerSongSec + unsteered.breakUpSec;
  if (gapSec <= room) return room > 0 ? clamp(gapSec / room, -1, 1) : 0;
  if (unsteered.gearSec > 0) return 1 + Math.min(1, (gapSec - room) / unsteered.gearSec);
  return room > 0 ? 1 : 0;
}

/**
 * Auto's next steer from where it is (`current`): kept while the night steered as it is ends within the deadband of the
 * target, else moved towards the steer that ends it there, by at most `maxStep` (one landing's worth while a round plays;
 * Infinity out of play, where no song is playing to hear it change).
 */
export function nextSteer({ current, unsteered, steered, targetEndMs, maxStep, night = NIGHT }: { current: number; unsteered: NightWalk; steered: NightWalk; targetEndMs: number; maxStep: number; night?: NightConfig }): number {
  // The second gear isn't kept while the night, steered so, would end early: it is only for one that ends late.
  const spare = current > 1 && steered.endMs < targetEndMs;
  if (!spare && Math.abs(steered.endMs - targetEndMs) <= 1000 * night.deadbandSec) return current;
  const goal = steerToTarget(unsteered, targetEndMs);
  return current + clamp(goal - current, -maxStep, maxStep);
}

/** The steer's step per landing (NIGHT.steerStepPerSong of the Pace's factor, as a share of its room). */
export function steerStepPerSong(night: NightConfig = NIGHT): number {
  const [lo] = PACE.nudgeLimits;
  return night.steerStepPerSong / (1 - lo);
}
