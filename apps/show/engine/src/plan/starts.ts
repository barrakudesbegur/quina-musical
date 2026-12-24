// The quick starts: how a song comes in mid-round when no song is leaving (after a failed Check's fail song, a Line's
// Celebration, Pausa, or nothing at all). Until 24 December 2026 these were a riser and a roll over the whole Spin, 7 to 10
// seconds of them; the user: "the transition doesnt need to be 9s long … and we can make some transitions from silence".
// What was playing leaves at the press with a move of its own (`leave`), something of the song, or of the room, starts at
// once, and the hook lands 3 to 4.5 s after the press whatever the Pace. A round's first song keeps its long build.
//
// Nothing sets the clock here, so the landing goes where the song's own beats want it: whole beats of B back from T to
// where the start is first heard. Each start says what it needs of the song and is never drawn without it. Pure.
import type { PhaseEffects, PhaseName } from '../config.ts';
import type { RecipeFamily, StartId } from '@quina/protocol';
import { OPEN_LPF, SILENT, ramp, set, sfx, synth } from './events.ts';
import type { PlanEvent, StemParts } from './events.ts';
import { grooveBed } from './entrance.ts';
import { impactLayer, swellLayer } from './landing.ts';
import type { Landing } from './landing.ts';
import type { Lines } from './lines.ts';
import type { StemBars } from './moves.ts';
import type { StemName } from './events.ts';
import type { HookGrid } from './timeline.ts';
import { STARTS } from '../config.ts';

/** How the music playing leaves at the press: a tape stop, a rewind, or cut dead by the start's own first hit. The
 * winner's song has a singer: it is stopped, which bends the word it is on, where the others chop it. */
export type LeaveMove = 'stop' | 'rewind' | 'cut';

/** What a song offers to start with, before the hook it lands on. */
export interface StartMaterial {
  /** The start's length: whole beats of the song. */
  spanSec: number;
  /** The song itself sounds for this long right before its hook (bars that are loud enough). */
  runSec: number;
  /** Its drums alone: its own bars before the hook, or the hook's groove looped. */
  drums: 'own' | 'groove' | null;
  /** Its band without the drums and the voice can be heard before the hook, and is separated there. */
  tune: boolean;
  /** Its singing into the hook starts, at a sentence's start, this long before it. */
  voiceSec: number | null;
}

/** The start's length in beats of B: the whole or half bars (whole beats of a waltz) that land nearest the target after `leaveSec`. */
export function startBeats({ beat, bpb }: Pick<HookGrid, 'beat' | 'bpb'>, leaveSec: number): number {
  const step = bpb % 2 === 0 ? bpb / 2 : 1;
  let best = { beats: bpb, cost: Infinity };
  for (let beats = bpb; beats <= Math.max(12, 2 * bpb); beats += step) {
    const D = leaveSec + beats * beat;
    const outside = Math.max(0, STARTS.minSec - D, D - STARTS.maxSec);
    const cost = Math.abs(D - STARTS.targetSec) + (beats % bpb ? STARTS.halfBarCost : 0) + 10 * outside;
    if (cost < best.cost) best = { beats, cost };
  }
  return best.beats;
}

export function startMaterial({ gB, hook, stems, bars, lines, leaveSec }: {
  gB: HookGrid; hook: { downbeatSec: number; downbeatIndex: number }; leaveSec: number;
  stems: { readonly parts: readonly StemName[]; readonly groove?: boolean } | null | undefined; bars: StemBars | null | undefined; lines: Lines | null | undefined;
}): StartMaterial {
  const spanSec = startBeats(gB, leaveSec) * gB.beat;
  // Without its levels a song counts as audible, as its stems do (audio/stems.ts).
  const at = (part: keyof StemBars, k: number) => (bars ? (bars[part]?.[hook.downbeatIndex - k] ?? -120) : 0);
  const before = Math.ceil(spanSec / gB.bar - 1e-6);
  const mean = (part: keyof StemBars) => Array.from({ length: before }, (_, k) => at(part, k + 1)).reduce((a, b) => a + b, 0) / before;
  // Its own drums, unless they are thin there and the hook's groove is at hand to loop.
  const groove = Boolean(stems?.groove);
  const ownDrums = Boolean(stems?.parts.includes('drums')) && Math.min(...Array.from({ length: before }, (_, k) => at('drums', k + 1))) >= (groove ? at('drums', 0) - STARTS.thinDrumsDb : STARTS.drumsDb);
  let run = 0;
  while (run < 8 && Math.max(at('drums', run + 1), at('bass', run + 1), at('vocals', run + 1), at('other', run + 1)) >= STARTS.audibleDb) run++;
  return {
    spanSec,
    runSec: Math.min(hook.downbeatSec, bars ? run * gB.bar : Infinity),
    drums: ownDrums ? 'own' : groove ? 'groove' : null,
    tune: stems != null && hook.downbeatSec >= spanSec + 0.1 && Math.max(mean('other'), mean('bass')) >= STARTS.tuneDb,
    voiceSec: stems?.parts.includes('vocals') ? voiceInto(lines, hook.downbeatSec, leaveSec) : null,
  };
}

/** How long before the hook the singing that runs into it starts, at the start of a sentence; null when none fits. */
function voiceInto(lines: Lines | null | undefined, hookSec: number, leaveSec: number): number | null {
  const [lo, hi] = [STARTS.minSec - leaveSec, STARTS.maxSec - leaveSec];
  let next = hookSec; // where the singing after this sentence starts
  let best: number | null = null;
  const sung = [...(lines ?? [])].filter(([from]) => from < hookSec - 0.4).sort((a, b) => b[0] - a[0]);
  for (const [k, [from, to]] of sung.entries()) {
    if (next - Math.min(to, hookSec) > STARTS.voiceGapSec) break; // a hole before the hook
    next = from;
    // A breath before its first word, never the last word of the sentence before.
    const lead = hookSec - from + Math.min(STARTS.voicePreSec, Math.max(0.02, (from - (sung[k + 1]?.[1] ?? 0)) / 2));
    if (lead > hi) break;
    if (lead >= lo && (best == null || Math.abs(lead + leaveSec - STARTS.targetSec) < Math.abs(best + leaveSec - STARTS.targetSec))) best = lead;
  }
  return best != null && best <= hookSec ? best : null;
}

export interface StartArgs {
  /** The start is first heard here; the hook's downbeat sounds at `T`. */
  from: number;
  T: number;
  pickupAt: number;
  gB: HookGrid;
  hookSec: number;
  phase: PhaseEffects;
  landing: Landing;
  material: StartMaterial;
}

export interface StartSpec {
  name: string;
  feel: string;
  family: RecipeFamily;
  /** How what plays leaves, drawn away from the last starts' moves. */
  leave: readonly LeaveMove[];
  /** B itself (or its own parts) plays from the start's first moment to the hook: no lead-in, no pre-verb before it. */
  runsIn: boolean;
  fits: (m: StartMaterial) => boolean;
  /** Its length when it isn't whole beats (startBeats). */
  spanSec?: (m: StartMaterial) => number;
  /** B's record gets up to speed over this long from its start (P5). */
  powerUpSec?: (m: StartMaterial) => number;
  /** The drums of the song play in it: its lead-in leaves them out. */
  playsDrums?: boolean;
  build: (x: StartArgs) => PlanEvent[];
}

const later = (phase: PhaseEffects) => phase.name === 'late' || phase.name === 'final';
/** B's beats of the start: k beats before the landing, first to last. */
const beatsOf = ({ from, T, gB }: StartArgs): number[] => {
  const n = Math.round((T - from) / gB.beat);
  return Array.from({ length: n }, (_, k) => n - k);
};
/** Hotter rounds build harder: a riser under the start, and the cymbal of a cymbal landing. */
function lift({ from, T, pickupAt, gB, phase, landing }: StartArgs): PlanEvent[] {
  const loud: Record<PhaseName, number> = STARTS.riserDb;
  return [
    ...(later(phase) ? [synth('riser', { t0: from, t1: pickupAt, fromHz: 700, toHz: 9000, fromDb: loud[phase.name] - 22, toDb: loud[phase.name], tone: false })] : []),
    ...swellLayer(landing, Math.max(from, T - 2 * gB.beat), pickupAt, STARTS.swellDb),
  ];
}
/** B itself runs into its hook from the next room, muffled, under a start's own sounds; the door opens on the landing. */
const nextDoor = ({ from, T }: StartArgs, level: number): PlanEvent[] => {
  const { hz, toHz } = STARTS.door;
  return [
    set('B.lpf', from - 0.002, hz), ramp('B.lpf', from, T - 0.008, hz, toHz, 'exp'), ramp('B.lpf', T - 0.006, T, toHz, OPEN_LPF, 'exp'),
    ramp('B.gain', from, from + 0.15, SILENT, level, 'lin'), ramp('B.gain', T - 0.004, T, level, 1, 'lin'),
  ];
};
/** B's own mix comes in on the landing (or its pickup), where the start's parts of it stop. */
const opensAt = (at: number): PlanEvent => ramp('B.gain', at - 0.004, at, SILENT, 1, 'lin');
const hits = (sound: 'stick' | 'crowdClap' | 'stomp' | 'needle', list: readonly (readonly [number, number])[]): PlanEvent[] =>
  (list.length ? [synth('hits', { sound, times: list.map(([t]) => t), levels: list.map(([, level]) => level) })] : []);

export const START_SPECS: Record<StartId, StartSpec> = {
  // The drummer counts the band in, the room clapping along on the last bar, the band heard from the next room.
  E1: {
    name: 'Stick count', feel: '“un, dos, tres”, live', family: 'count', leave: ['stop', 'rewind'], runsIn: true,
    fits: (m) => m.runSec >= m.spanSec,
    build(x) {
      const { T, gB } = x;
      const last = beatsOf(x).filter((k) => k <= gB.bpb);
      return [
        ...nextDoor(x, STARTS.door.count),
        ...hits('stick', beatsOf(x).map((k) => [T - k * gB.beat, STARTS.stick * (k <= gB.bpb ? 1 : 0.8)] as const)),
        ...hits('crowdClap', last.map((k) => [T - k * gB.beat, STARTS.clap * (1 - 0.1 * k)] as const)),
        ...lift(x),
      ];
    },
  },

  // The song's own drums alone, the room clapping the last bar (a song's drums often stop short of its hook), then everything.
  E2: {
    name: 'Drums first', feel: 'its beat, then the song', family: 'drums', leave: ['rewind', 'stop'], runsIn: false, playsDrums: true,
    fits: (m) => m.drums != null,
    build(x) {
      const { from, T, gB, hookSec, material } = x;
      const own: PlanEvent = { kind: 'stems', deck: 'B', at: from, until: T, parts: { drums: { from: STARTS.drums, to: STARTS.drums, t0: from, t1: from + 0.01 } } };
      const loop = grooveBed({ from, T, hookSec, gB });
      const bed: PlanEvent[] = material.drums === 'own' ? [own] : loop ? [{ ...loop, slices: loop.slices.map((s) => ({ ...s, gain: STARTS.drums })) }] : [];
      return [...bed, ...hits('crowdClap', [3, 1].map((k) => [T - k * gB.beat, STARTS.clap * 0.8] as const)), ...lift(x)];
    },
  },

  // The band without drums or voice, the drums joining for the last bar.
  E3: {
    name: 'Riff first', feel: 'its tune, stacking up', family: 'riff', leave: ['stop', 'rewind'], runsIn: true,
    fits: (m) => m.tune,
    build(x) {
      const { from, T, gB, material } = x;
      const drumsAt = Math.max(from, T - gB.bar);
      const parts: StemParts = { drums: { from: SILENT, to: 0.9, t0: drumsAt, t1: drumsAt + 0.01 } };
      return [
        ...(['other', 'bass'] as const).map((part): PlanEvent => ({
          kind: 'stemLane', deck: 'B', part, at: from, until: T, direct: [[from, 0]], solo: [[from, 0], [from + 0.02, STARTS.tune], [T, STARTS.tune]],
        })),
        ...(material.drums === 'own' ? [{ kind: 'stems', deck: 'B', at: from, until: T, parts } as const] : hits('crowdClap', beatsOf(x).filter((k) => k <= gB.bpb).map((k) => [T - k * gB.beat, STARTS.clap * 0.8] as const))),
        ...lift(x),
        opensAt(T),
      ];
    },
  },

  // Its singer alone, from the start of a sentence, the room keeping the beat, the band on the landing.
  E4: {
    name: 'Voice first', feel: 'sing it with them', family: 'voice', leave: ['stop', 'rewind'], runsIn: true,
    fits: (m) => m.voiceSec != null,
    spanSec: (m) => m.voiceSec ?? m.spanSec,
    build(x) {
      const { from, T, gB, landing } = x;
      return [
        {
          kind: 'stemLane', deck: 'B', part: 'vocals', at: from, until: T, direct: [[from, 0]],
          solo: [[from, 0], [from + 0.03, STARTS.voice], [T, STARTS.voice]], reverb: [[from, 0], [from + 0.03, STARTS.voiceRoom], [T, STARTS.voiceRoom]],
        },
        ...hits('crowdClap', [9, 7, 5, 3, 1].filter((k) => T - k * gB.beat >= from).map((k) => [T - k * gB.beat, STARTS.clap * 0.7] as const)),
        ...swellLayer(landing, T - 2 * gB.beat, T, STARTS.swellDb),
        opensAt(T),
      ];
    },
  },

  // The needle drops on an old gramophone; the hook is the same song in the room.
  E5: {
    name: 'Needle drop', feel: 'an old record, then loud', family: 'needle', leave: ['rewind'], runsIn: true,
    fits: (m) => m.runSec >= m.spanSec,
    build(x) {
      const { from, T } = x;
      const [lo, hi] = STARTS.gramophoneHz;
      return [
        ...hits('needle', [[from, STARTS.needle]]),
        synth('vinyl', { t0: from, t1: T, level: STARTS.vinyl }),
        set('B.hpf', from - 0.002, lo), set('B.lpf', from - 0.002, hi),
        ramp('B.gain', from + 0.05, from + 0.12, SILENT, STARTS.gramophone, 'lin'),
        ramp('B.gain', T - 0.004, T, STARTS.gramophone, 1, 'lin'),
        ramp('B.hpf', T - 0.006, T, lo, 20, 'exp'), ramp('B.lpf', T - 0.006, T, hi, OPEN_LPF, 'exp'),
        ...lift(x),
      ];
    },
  },

  // The deck is switched on: the record winds up to speed and runs into its hook.
  E6: {
    name: 'Tape start', feel: 'the record winds up', family: 'tape', leave: ['rewind'], runsIn: true,
    fits: (m) => m.runSec >= m.spanSec,
    powerUpSec: (m) => Math.min(STARTS.windUpSec, 0.45 * m.spanSec),
    build(x) {
      const { from, T } = x;
      return [
        ramp('B.gain', from, from + 0.08, SILENT, STARTS.run, 'lin'),
        ramp('B.gain', T - 0.004, T, STARTS.run, 1, 'lin'),
        set('B.hpf', from - 0.002, STARTS.runHpfHz), ramp('B.hpf', T - 0.006, T, STARTS.runHpfHz, 20, 'exp'),
        ...lift(x),
      ];
    },
  },

  // It plays from under water and comes up on the hook.
  E7: {
    name: 'Out of the water', feel: 'a filter opening', family: 'filter', leave: ['stop', 'rewind'], runsIn: true,
    fits: (m) => m.runSec >= m.spanSec,
    build(x) {
      const { from, T, gB } = x;
      const { fromHz, midHz, toHz, fromLevel } = STARTS.water; // little is left of a song down there: louder until it opens
      const mid = T - gB.bar / 2;
      return [
        ramp('B.gain', from, from + 0.05, SILENT, fromLevel, 'lin'), ramp('B.gain', from + 0.05, mid, fromLevel, 1, 'lin'),
        ramp('B.lpf', from, mid, fromHz, midHz, 'exp'), ramp('B.lpf', mid, T - 0.01, midHz, toHz, 'exp'), ramp('B.lpf', T - 0.008, T, toHz, OPEN_LPF, 'exp'),
        ...lift(x),
      ];
    },
  },

  // Stomp, stomp, clap: the room is the band, the song waiting next door.
  E8: {
    name: 'Stomp and clap', feel: 'the whole room plays', family: 'stomp', leave: ['stop', 'cut'], runsIn: true,
    fits: (m) => m.runSec >= m.spanSec,
    build(x) {
      const { T, gB } = x;
      // On eighths ("tum-tum pa"), or on beats when the song is too fast for feet.
      const fast = gB.beat < STARTS.stompFastBeatSec;
      const beats = beatsOf(x);
      const stomps = beats.flatMap((k) => (fast ? (k % 4 === 0 || k % 4 === 3 ? [k] : []) : k % 2 === 0 ? [k, k - 0.5] : []));
      const claps = beats.flatMap((k) => (fast ? (k % 4 === 2 ? [k] : []) : k % 2 === 1 ? [k] : []));
      if (!fast) claps.push(0.5);
      return [
        ...nextDoor(x, STARTS.door.stomp),
        ...hits('stomp', stomps.map((k) => [T - k * gB.beat, STARTS.stomp] as const)),
        ...hits('crowdClap', claps.map((k) => [T - k * gB.beat, STARTS.clap] as const)),
        ...lift(x),
      ];
    },
  },

  // The hook's first chord hit in threes ("tum, tum, tum"), echoing, a breath, and the song.
  E9: {
    name: 'Hit and breath', feel: 'one hit, a breath, in', family: 'stab', leave: ['cut'], runsIn: false,
    fits: () => true,
    build(x) {
      const { from, T, pickupAt, gB, hookSec, phase } = x;
      const cfg = STARTS.hit;
      const dur = Math.min(cfg.beats * gB.beat, 0.5 * (pickupAt - from));
      // The breath: the bar's last beats, or all of a longer pickup, B's own singer already in.
      const breathAt = Math.min(T - (cfg.breathBeats - cfg.beats) * gB.beat, pickupAt - 0.1);
      const at = Array.from({ length: 8 }, (_, k) => from + (8 * Math.floor(k / 3) + 3 * (k % 3)) * 0.5 * gB.beat).filter((t, k) => k === 0 || t + dur <= breathAt + 0.01);
      const shut = at[at.length - 1] + dur + 0.01;
      return [
        set('B.gain', from - 0.002, cfg.level), set('B.hpf', from - 0.002, cfg.hpfHz),
        { kind: 'slices', deck: 'B', slices: at.map((t) => ({ at: t, offset: hookSec, dur, gain: 1 })), fadeMs: 6 },
        set('echo.time', from - 0.002, 0.75 * gB.beat), set('echo.feedback', from - 0.002, cfg.feedback), set('echo.hpf', from - 0.002, 250), set('echo.return', from - 0.002, 1),
        set('B.echoSend', from - 0.002, cfg.send), set('B.echoSend', shut, 0),
        set('B.gain', shut, SILENT), set('B.hpf', shut, 20),
        synth('swell', { t0: T - 2 * gB.beat, t1: pickupAt, peakDb: STARTS.swellDb }),
        ramp('echo.return', T - gB.beat, T, 1, SILENT, 'lin'), set('echo.return', T + 1, 1), set('echo.feedback', T + 1, 0),
        ...(phase.name === 'early' ? [] : [sfx('boom', from, cfg.boomDb[phase.name])]),
      ];
    },
  },
};

/** What hits on the landing of a start whose song was already running (the others land like any transition, landB). */
export const runIn = ({ T, phase, landing }: { T: number; phase: PhaseEffects; landing: Landing }): PlanEvent[] => impactLayer({ T, phase, landing });
