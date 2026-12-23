// How the incoming song B comes in before its hook: the lead-in (Hook.leadInSec), which says how early a transition may
// start bringing it in. Until 2026-12-23 B opened in 4 ms on its hook in nine transitions of ten, whatever the song: it
// arrived out of nowhere, often after a hole (the user: "it feels like it is always the same and doesnt sound good in all
// songs"). Last year every hook had its own fade.
//
// B rises over its lead-in with its drums and bass held back, so what's heard first is its voice and its tune, there's no
// second kit against A's, and the hook lands with the whole band. What A does meanwhile depends on the two tempos:
//  - `over`: B rises over A's last bars, A's beat carrying it (tempos close, or a lead-in too short for them to drift);
//  - `handoff`: A is gone after a beat of overlap, and B's lead-in plays on its own grid.
import { ENTRANCE } from '../config.ts';
import type { LaneWindow, StemBars } from './moves.ts';
import { SILENT, ramp, set, synth } from './events.ts';
import type { PlanEvent, Slice, SlicesEvent, StemName } from './events.ts';
import type { HookGrid } from './timeline.ts';

export interface Entrance {
  kind: 'over' | 'handoff';
  /** B is heard from here. */
  from: number;
  /** A must be out by here (T for `over`, less its gap). */
  aOutBy: number;
  /** B's parts held back until the hook, where its stems are decoded: its bass always, its drums while another kit plays. */
  hold: readonly StemName[];
}

export interface EntranceArgs {
  leadInSec: number;
  T: number;
  /** B can't be heard before this (the Spin's start, a bridge's start). */
  floor: number;
  /** A's tempo over B's; null when A is gone by then (a bridge, an opener). */
  tempoRatio: number | null;
  beatA: number;
  beatB: number;
  /** B's stems decoded round the hook. */
  parts: readonly StemName[] | null;
  /** Its own drums already play under the build (a stem Tease): the lead-in leaves them to it. */
  ownDrumsPlay: boolean;
}

/** How far the two beats drift apart over `sec`, in seconds. */
const drift = (sec: number, ratio: number): number => Math.abs(1 - ratio) * sec;

/** @returns null when there is no lead-in to play, or no room for one */
export function planEntrance({ leadInSec, T, floor, tempoRatio, beatA, beatB, parts, ownDrumsPlay }: EntranceArgs): Entrance | null {
  const lead = Math.min(leadInSec, T - floor);
  if (lead < ENTRANCE.minSec) return null;
  const without = (...held: StemName[]) => held.filter((p) => parts?.includes(p));
  const hold = without('drums', 'bass');
  const from = T - lead;
  if (tempoRatio == null) return { kind: 'over', from, aOutBy: T, hold: ownDrumsPlay ? hold : without('bass') };
  const together = drift(lead, tempoRatio) <= ENTRANCE.maxDriftBeats * beatB;
  if (together || lead <= ENTRANCE.shortBeats * beatA) return { kind: 'over', from, aOutBy: T, hold };
  // Alone, B keeps its beat: a voice over nothing sounds like the music stopped.
  return { kind: 'handoff', from, aOutBy: from + ENTRANCE.overlapBeats * beatA, hold: without('bass') };
}

/** B's rise from the lead-in's start to the hook, where everything held back comes in at once. */
export function enterB({ from, hold, kind }: Entrance, T: number): PlanEvent[] {
  const cfg = ENTRANCE;
  const lead = T - from;
  const held = kind === 'handoff' ? cfg.handoffLevel : cfg.overLevel;
  const settle = from + Math.min(lead * cfg.riseShare, cfg.riseMaxSec);
  const events: PlanEvent[] = [
    ramp('B.gain', from, settle, SILENT, held, 'lin'),
    ramp('B.gain', settle, T - 0.004, held, cfg.topLevel, 'lin'),
    ramp('B.gain', T - 0.004, T, cfg.topLevel, 1, 'lin'),
  ];
  // Its low end waits for the hook: held back part by part where they are separated, else with a high-pass.
  for (const part of hold) {
    events.push({ kind: 'stemLane', deck: 'B', part, at: from, until: T, direct: [[from, -1], [T, -1]] });
  }
  const hpf = hold.includes('bass') ? cfg.hpfHz : cfg.hpfNoStemsHz;
  events.push(set('B.hpf', from - 0.002, hpf), ramp('B.hpf', T - 0.006, T, hpf, 20, 'exp'));
  return events;
}

/** A plain kick and clap on B's grid, for a build whose song has no drums anywhere near its hook. */
export function plainBeat({ from, T, gB }: { from: number; T: number; gB: HookGrid }): PlanEvent[] {
  const cfg = ENTRANCE.plain;
  const beats = Array.from({ length: Math.floor((T - from) / gB.beat + 1e-6) }, (_, k) => k + 1);
  const at = (k: number) => T - k * gB.beat;
  const events: PlanEvent[] = [];
  const kicks = beats.map(at).reverse();
  const claps = beats.filter((k) => k % 2 === 1).map(at).reverse();
  if (kicks.length) events.push(synth('kicks', { times: kicks, level: cfg.kick }));
  if (claps.length) events.push(synth('claps', { times: claps, level: cfg.clap }));
  return events;
}

/**
 * The hook's own groove looping under a build on B's grid, when B's bars before the hook have no drums to play: one bar of
 * its drums from just after the hook, whole bars back from the landing. With it the build has a beat to dance to.
 */
export function grooveBed({ from, T, hookSec, gB }: { from: number; T: number; hookSec: number; gB: HookGrid }): SlicesEvent | null {
  const cfg = ENTRANCE.groove;
  const bars = Math.ceil((T - from) / gB.bar - 1e-6);
  const slices: Slice[] = [];
  for (let k = bars; k >= 1; k--) {
    const at = T - k * gB.bar;
    const cut = Math.max(0, from - at);
    const level = cfg.from + (cfg.to - cfg.from) * (1 - (k - 1) / Math.max(1, bars));
    if (gB.bar - cut > 0.05) slices.push({ at: at + cut, offset: hookSec + gB.bar + cut, dur: gB.bar - cut, gain: level });
  }
  return slices.length ? { kind: 'slices', deck: 'B', slices, source: { from: 'stem', part: 'drums' }, direct: true, fadeMs: cfg.fadeMs, hpfHz: cfg.hpfHz } : null;
}

/**
 * A's drums alone from where A leaves to the landing: the room keeps its beat through the gap (S1 recipes, whose landing is
 * one of A's own downbeats). Nothing when they aren't separated there, or there is no gap to carry.
 */
export function carryBeat({ from, T, level, lanes, bars, index }: { from: number; T: number; level: number; lanes: LaneWindow | null; bars: StemBars | null | undefined; index: number }): PlanEvent[] {
  const cfg = ENTRANCE.carry;
  if (T - from < cfg.minSec || !lanes?.parts.includes('drums') || lanes.from > from - 0.05 || lanes.to < T) return [];
  if ((bars?.drums?.[index - 1] ?? 0) < cfg.minDrumsDb) return [];
  const at = from - 0.03;
  return [{
    kind: 'stemLane', deck: 'A', part: 'drums', at, until: T, direct: [[at, 0]],
    solo: [[at, 0], [from, level * cfg.level], [T - 0.012, level * cfg.level], [T, 0]],
  }];
}
