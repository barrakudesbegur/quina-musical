// The quick starts: how a song comes in mid-round when no song is leaving (after a failed Check's fail song, a Line's
// Celebration, Pausa, or nothing at all). Until 24 December 2026 these were a riser and a roll over the whole Spin, 7 to 10
// seconds of them; the user: "the transition doesnt need to be 9s long … and we can make some transitions from silence".
// The hook lands 3 to 5 s after the press whatever the Pace. A round's first song keeps its long build.
//
// The first nine shared a shape (the music stopped the same ways, the song's own bars came in muffled for the same 3.6 s, the
// same impact), so the ear heard one start with nine middles; the user, 25 December: "the new transitions all seem very
// similar". Each of these five is its own from the press to the landing: how the music leaves, how long it is, how full, where
// it goes (it climbs, it steps up, it drops to nothing) and how it lands. Two in a row are never of the same mood.
//
// Nothing sets the clock here, so the landing goes where the start wants it. Each says what it needs of the song and is never
// drawn without it. Pure.
import type { PhaseName } from '../config.ts';
import type { RecipeFamily, StartId } from '@quina/protocol';
import { OPEN_LPF, SILENT, ramp, set, sfx, synth } from './events.ts';
import type { PlanEvent, StemName } from './events.ts';
import { grooveBed } from './entrance.ts';
import type { ImpactKind } from './landing.ts';
import type { Lines } from './lines.ts';
import type { StemBars } from './moves.ts';
import type { HookGrid } from './timeline.ts';
import { STARTS } from '../config.ts';

/** How the music playing leaves at the press: under the start's sounds, on a tape stop, on a rewind, or cut dead. */
export type LeaveMove = 'under' | 'stop' | 'rewind' | 'cut';

/** What a song offers to start with, before the hook it lands on. */
export interface StartMaterial {
  gB: HookGrid;
  hookSec: number;
  /** Music plays, to leave with the start's move. */
  music: boolean;
  /** The song itself sounds for this long right before its hook (bars that are loud enough). */
  runSec: number;
  /** Its drums alone: its own bars before the hook, or the hook's groove looped. */
  drums: 'own' | 'groove' | null;
  /** Its bass, and the rest of its band without the voice, can be heard before the hook (mean of the last two bars), separated. */
  bass: boolean;
  tune: boolean;
  /** How long before the hook each sentence starts from which its singing runs into the hook without a hole. */
  sung: readonly number[];
}

export function startMaterial({ gB, hook, stems, bars, lines, music }: {
  gB: HookGrid; hook: { downbeatSec: number; downbeatIndex: number }; music: boolean;
  stems: { readonly parts: readonly StemName[]; readonly groove?: boolean } | null | undefined; bars: StemBars | null | undefined; lines: Lines | null | undefined;
}): StartMaterial {
  // Without its levels a song counts as audible, as its stems do (audio/stems.ts).
  const at = (part: keyof StemBars, k: number) => (bars ? (bars[part]?.[hook.downbeatIndex - k] ?? -120) : 0);
  const quietest = (part: keyof StemBars) => Math.min(at(part, 1), at(part, 2));
  const mean = (part: keyof StemBars) => (at(part, 1) + at(part, 2)) / 2;
  let run = 0;
  while (run < 8 && Math.max(at('drums', run + 1), at('bass', run + 1), at('vocals', run + 1), at('other', run + 1)) >= STARTS.audibleDb) run++;
  // Its own drums, unless they are thin there and the hook's groove is at hand to loop.
  const groove = Boolean(stems?.groove);
  const own = Boolean(stems?.parts.includes('drums')) && quietest('drums') >= (groove ? at('drums', 0) - STARTS.thinDrumsDb : STARTS.drumsDb);
  return {
    gB, hookSec: hook.downbeatSec, music,
    runSec: Math.min(hook.downbeatSec, bars ? run * gB.bar : Infinity),
    drums: own ? 'own' : groove ? 'groove' : null,
    bass: stems != null && mean('bass') >= STARTS.tuneDb,
    tune: stems != null && mean('other') >= STARTS.tuneDb,
    sung: stems?.parts.includes('vocals') ? sungInto(lines, hook.downbeatSec) : [],
  };
}

function sungInto(lines: Lines | null | undefined, hookSec: number): number[] {
  const out: number[] = [];
  let next = hookSec; // where the singing after this sentence starts
  const sung = [...(lines ?? [])].filter(([from]) => from < hookSec - 0.4).sort((a, b) => b[0] - a[0]);
  for (const [k, [from, to]] of sung.entries()) {
    if (next - Math.min(to, hookSec) > STARTS.voiceGapSec) break; // a hole before the hook
    next = from;
    // A breath before its first word, never the last word of the sentence before.
    out.push(hookSec - from + Math.min(STARTS.voicePreSec, Math.max(0.02, (from - (sung[k + 1]?.[1] ?? 0)) / 2)));
  }
  return out.filter((lead) => lead <= hookSec);
}

/** What a start needs of the song: nothing, its own bars before the hook, its band, or a sentence into the hook. */
type Needs = 'nothing' | 'run' | 'band' | 'voice';

export interface StartArgs {
  /** The start is first heard here; the hook's downbeat sounds at `T`. */
  from: number;
  T: number;
  phase: PhaseName;
  material: StartMaterial;
}

export interface StartSpec {
  name: string;
  feel: string;
  family: RecipeFamily;
  /** What it feels like in the room: the full crowd, hardly anything, or a small thing far away. Hardly ever the same twice running. */
  mood: 'full' | 'bare' | 'small';
  /** How what plays leaves, over `sec`; the start is first heard `heardSec` after the press. */
  leave: { move: LeaveMove; sec: number; heardSec: number };
  /** The Spin it aims for; `beats`: a whole number of the song's beats after the start is first heard. */
  targetSec: number;
  beats: boolean;
  needs: Needs;
  /** B itself (or its parts) plays from the start's first moment to the hook, and `build` opens it on the landing. Without
   * it, it opens on its pickup: a lead-in under every start would be one more thing they share. */
  runsIn: boolean;
  /** B's record gets up to speed over this long from its start (P5), from this rate. */
  windUp?: { sec: number; from: number };
  /** The drum's own ticks are the sound of it (audio/synth/hands.ts soloTick). */
  drumSolo?: boolean;
  /** What hits on the landing, besides the song itself. */
  landing: { impact: ImpactKind; boost?: number; boomDb?: Readonly<Record<PhaseName, number>>; crash?: number };
  build: (x: StartArgs) => PlanEvent[];
}

/** B's own mix comes in on the landing, where the start's parts of it stop. */
const opensAt = (at: number): PlanEvent => ramp('B.gain', at - 0.004, at, SILENT, 1, 'lin');
const hits = (sound: 'crowdClap' | 'stomp' | 'needle' | 'crash', list: readonly (readonly [number, number])[]): PlanEvent[] =>
  (list.length ? [synth('hits', { sound, times: list.map(([t]) => t), levels: list.map(([, level]) => level) })] : []);

/** The claps of a crowd that speeds up: from `slowSec` apart to `fastSec` apart, the last gap ending on `T`. */
export function speedingUp(from: number, T: number, slowSec: number, fastSec: number): number[] {
  // Each gap is the one before times a ratio; how many fit the span exactly sets the ratio's last bit.
  const n = Math.max(2, Math.round((T - from) / ((slowSec - fastSec) / Math.log(slowSec / fastSec))));
  const gaps = Array.from({ length: n }, (_, k) => slowSec * (fastSec / slowSec) ** (k / (n - 1)));
  const scale = (T - from) / gaps.reduce((a, b) => a + b, 0);
  const out: number[] = [];
  let t = from;
  for (const gap of gaps) {
    out.push(t);
    t += gap * scale;
  }
  return out;
}

export const START_SPECS: Record<StartId, StartSpec> = {
  // The room starts clapping over the music, faster and faster, until it can't: a crash, and the song. No song in it at all.
  E1: {
    name: 'Clap it up', feel: 'the whole room, faster and faster', family: 'crowd', mood: 'full',
    leave: { move: 'under', sec: 1.6, heardSec: 0.04 }, targetSec: 4.7, beats: false, needs: 'nothing', runsIn: false,
    landing: { impact: 'sub', crash: STARTS.crash },
    build({ from, T }) {
      const cfg = STARTS.clapUp;
      const at = speedingUp(from, T, cfg.slowSec, cfg.fastSec);
      const climb = (k: number) => cfg.from + (cfg.to - cfg.from) * (k / (at.length - 1));
      return [
        ...hits('crowdClap', at.map((t, k) => [t, climb(k)] as const)),
        // Feet under the hands while they are slow enough to follow.
        ...hits('stomp', at.map((t, k) => [t, cfg.feet * climb(k)] as const).filter(([, ], k) => k < 0.7 * at.length)),
      ];
    },
  },

  // The song's own groove, drums and bass at full level from the very press; the rest of the band halfway, the singer on the
  // hook. It never stops moving, and nothing hits.
  E3: {
    name: 'The band kicks in', feel: 'drums and bass, then the band, then the singer', family: 'riff', mood: 'full',
    leave: { move: 'cut', sec: 0.03, heardSec: 0.03 }, targetSec: 4.3, beats: true, needs: 'band', runsIn: true,
    landing: { impact: 'none' },
    build({ from, T, material: { gB, hookSec, drums, tune } }) {
      const n = Math.round((T - from) / gB.beat);
      const restAt = tune ? T - Math.floor(n / 2) * gB.beat : from;
      const lane = (part: 'bass' | 'other', at: number): PlanEvent => ({
        kind: 'stemLane', deck: 'B', part, at: from, until: T, direct: [[from, 0]], solo: [[from, 0], [at, 0], [at + 0.015, STARTS.band], [T, STARTS.band]],
      });
      const loop = drums === 'groove' ? grooveBed({ from, T, hookSec, gB }) : null;
      return [
        lane('bass', from), lane('other', restAt),
        ...(drums === 'own' ? [{ kind: 'stems', deck: 'B', at: from, until: T, parts: { drums: { from: STARTS.bandDrums, to: STARTS.band, t0: from, t1: T } } } as const] : []),
        ...(loop ? [{ ...loop, slices: loop.slices.map((s) => ({ ...s, gain: STARTS.bandDrums })) }] : []),
        opensAt(T),
      ];
    },
  },

  // Everything winds down to nothing, and its singer is alone in an empty hall, from the start of a sentence into the hook.
  E4: {
    name: 'Voice alone', feel: 'only the voice, then everyone', family: 'voice', mood: 'bare',
    leave: { move: 'stop', sec: 0.95, heardSec: 0.95 }, targetSec: 4.2, beats: false, needs: 'voice', runsIn: true,
    landing: { impact: 'sub' },
    build: ({ from, T }) => [
      {
        kind: 'stemLane', deck: 'B', part: 'vocals', at: from, until: T, direct: [[from, 0]],
        solo: [[from, 0], [from + 0.03, STARTS.voice], [T, STARTS.voice]], reverb: [[from, 0], [from + 0.03, STARTS.voiceRoom], [T, STARTS.voiceRoom]],
      },
      opensAt(T),
    ],
  },

  // The needle drops on an old record that winds up to speed: small, thin and crackling, then the same song fills the room.
  E5: {
    name: 'Old gramophone', feel: 'tiny and crackling, then huge', family: 'needle', mood: 'small',
    leave: { move: 'rewind', sec: 0.45, heardSec: 0.45 }, targetSec: 3.5, beats: true, needs: 'run', runsIn: true,
    windUp: { sec: 0.9, from: 0.45 },
    landing: { impact: 'none' },
    build({ from, T }) {
      const { hz: [lo, hi], level, needle, vinyl } = STARTS.gramophone;
      return [
        ...hits('needle', [[from, needle]]),
        synth('vinyl', { t0: from, t1: T, level: vinyl }),
        set('B.hpf', from - 0.002, lo), set('B.lpf', from - 0.002, hi),
        ramp('B.gain', from + 0.12, from + 0.2, SILENT, level, 'lin'),
        ramp('B.gain', T - 0.004, T, level, 1, 'lin'),
        ramp('B.hpf', T - 0.006, T, lo, 20, 'exp'), ramp('B.lpf', T - 0.006, T, hi, OPEN_LPF, 'exp'),
      ];
    },
  },

  // The lights go out: no music, only the drum on the screen, its cards clacking past the pointer, slower and slower. It
  // stops on one, nobody breathes, and the song falls on the room. The one start only this show can have.
  E10: {
    name: 'Only the drum', feel: 'silence, the drum’s clacks, and bang', family: 'drum', mood: 'bare',
    leave: { move: 'cut', sec: 0.03, heardSec: 0.03 }, targetSec: 3.1, beats: false, needs: 'nothing', runsIn: false,
    drumSolo: true,
    landing: { impact: 'samples', boost: 0.35, boomDb: { early: -8, mid: -6, late: -4, final: -3 }, crash: STARTS.crash },
    build: ({ from, T }) => [
      sfx('thunk', from, STARTS.lightsOutDb), ...hits('stomp', [[from, 0.9]]),
      // The drum rests on its card for the last moment: the room breathes in.
      synth('swell', { t0: T - STARTS.breath.sec, t1: T, peakDb: STARTS.breath.db }),
    ],
  },
};

/** When the start is first heard after the Spin's start: as its music leaves, or at once with none. */
export const heardAfter = ({ leave }: StartSpec, { music }: StartMaterial): number => (music ? leave.heardSec : STARTS.atOnceSec);

/** The start's length in beats of B: the whole or half bars (whole beats of a waltz) that land nearest `targetSec`. */
export function startBeats({ beat, bpb }: Pick<HookGrid, 'beat' | 'bpb'>, heardSec: number, targetSec: number): number {
  const step = bpb % 2 === 0 ? bpb / 2 : 1;
  let best = { beats: bpb, cost: Infinity };
  for (let beats = step; beats <= Math.max(16, 2 * bpb); beats += step) {
    const D = heardSec + beats * beat;
    const outside = Math.max(0, STARTS.minSec - D, D - STARTS.maxSec);
    const cost = Math.abs(D - targetSec) + (beats % bpb ? STARTS.halfBarCost : 0) + 10 * outside;
    if (cost < best.cost) best = { beats, cost };
  }
  return best.beats;
}

/** How long the start is heard before the hook; null when the song lacks what it needs. */
export function startSpan(spec: StartSpec, m: StartMaterial): number | null {
  const heard = heardAfter(spec, m);
  const [lo, hi, want] = [STARTS.minSec - heard, STARTS.maxSec - heard, spec.targetSec - heard];
  if (spec.needs === 'voice') return m.sung.filter((s) => s >= lo && s <= hi).sort((a, b) => Math.abs(a - want) - Math.abs(b - want))[0] ?? null;
  const span = spec.beats ? startBeats(m.gB, heard, spec.targetSec) * m.gB.beat : want;
  if (spec.needs === 'run' && m.runSec < span) return null;
  if (spec.needs === 'band' && (!m.bass || !m.drums || m.hookSec < span + 0.1)) return null;
  return span;
}
