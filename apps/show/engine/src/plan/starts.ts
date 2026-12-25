// The quick starts: how a song comes in mid-round when no song is leaving (after a failed Check's fail song, a Line's
// Celebration, Pausa, or nothing at all). Until 24 December 2026 these were a riser and a roll over the whole Spin, 7 to 10
// seconds of them. Now the hook lands 3 to 5 s after the press whatever the Pace. A round's first song keeps its long build.
//
// Fourteen were tried in two rounds. The user kept what is made of the song itself: its singer alone, and its own groove under
// a short build. Nothing needs the song's bars muffled, a crowd, a record or the drum.
//
// Nothing sets the clock here, so the landing goes where the start wants it. Pure.
import type { RecipeFamily, RecipeId, StartId } from '@quina/protocol';
import type { PhaseEffects } from '../config.ts';
import { SILENT, ramp } from './events.ts';
import type { PlanEvent } from './events.ts';
import { buildLayers } from './bridges.ts';
import type { Breath } from '../audio/breaths.ts';
import type { Landing } from './landing.ts';
import type { HookGrid } from './timeline.ts';
import { STARTS } from '../config.ts';

/** How the music playing leaves at the press: a tape stop. Null when nothing plays, or under a round's first build. */
export interface Leave {
  at: number;
  sec: number;
}

/** What a song offers to start with, before the hook it lands on. */
export interface StartMaterial {
  gB: HookGrid;
  hookSec: number;
  /** Its hook has drums to loop (plan/entrance.ts grooveBed). */
  groove: boolean;
  /** Music plays, to leave with the start's tape stop. */
  music: boolean;
  /** How long before the hook each breath is from which its singing runs into the hook without a hole (audio/breaths.ts). */
  breaths: readonly Breath[];
}

export interface StartArgs {
  /** The start is first heard here; the hook's downbeat sounds at `T`, B's own mix opens at `pickupAt`. */
  from: number;
  T: number;
  pickupAt: number;
  phase: PhaseEffects;
  landing: Landing;
  material: StartMaterial;
}

export interface StartTiming {
  leaveSec: number;
  heardSec: number;
  spanSec: number;
}

export interface StartSpec {
  name: string;
  feel: string;
  family: RecipeFamily;
  /** B's own voice plays from the start's first moment to the hook, and `build` opens B there. */
  runsIn: boolean;
  /** The tape stop's length, when the start is first heard after the press, and for how long before the hook; null when the
   * song can't. */
  timing: (m: StartMaterial) => StartTiming | null;
  build: (x: StartArgs) => PlanEvent[];
}

/** Whole or half bars of the song after a short tape stop. */
function onBeat({ gB, music }: StartMaterial): StartTiming {
  const heardSec = music ? 0.45 : STARTS.atOnceSec;
  return { leaveSec: 0.5, heardSec, spanSec: startBeats(gB, heardSec, STARTS.grooveSec) * gB.beat };
}
/** No groove to build on, and bars of its own before the hook to come in with. */
const ownBars = (m: StartMaterial): boolean => !m.groove && m.hookSec >= onBeat(m).spanSec;

export const START_SPECS: Record<StartId, StartSpec> = {
  // The hook's own drums looping under a short build, a round's first one (R7) made shorter: the planner lays the groove, as
  // there. The same light build in every Phase, the one the user picked by ear.
  E2: {
    name: 'Its own groove', feel: 'its drums build up to it', family: 'build', runsIn: false,
    timing: (m) => (ownBars(m) ? null : onBeat(m)),
    build: ({ from, pickupAt, phase, landing, material: { gB } }) => buildLayers({ t0: from, gapStart: pickupAt, pickupAt, gB, phase, rng: () => 0.99, landing, ...STARTS.grooveRoll }),
  },

  // A hook with no drums to loop (8 of 135 songs): the song itself, from its own bars before the hook.
  E3: {
    name: 'Its own way in', feel: 'the song from a little before', family: 'run', runsIn: true,
    timing: (m) => (ownBars(m) ? onBeat(m) : null),
    build: ({ from, T }) => [ramp('B.gain', from, from + 0.12, SILENT, STARTS.run, 'lin'), ramp('B.gain', T - 0.004, T, STARTS.run, 1, 'lin')],
  },

  // Everything winds down to nothing, and its singer is alone in an empty hall, from a breath into the hook.
  E4: {
    name: 'Voice alone', feel: 'only the voice, then everyone', family: 'voice', runsIn: true,
    timing({ breaths, music }) {
      const { usual, least, most } = STARTS.voiceStopSec;
      const all = breaths.flatMap(({ sec: spanSec, sentence }): (StartTiming & { off: number })[] => {
        const stop = Math.min(most, Math.max(usual, STARTS.minSec - spanSec));
        const leaveSec = stop + spanSec > STARTS.maxSec ? least : stop;
        const heardSec = music ? leaveSec : STARTS.atOnceSec;
        return heardSec + spanSec >= STARTS.minSec - 1e-9 && heardSec + spanSec <= STARTS.voiceMaxSec
          ? [{ leaveSec, heardSec, spanSec, off: Math.abs(heardSec + spanSec - STARTS.voiceSec) + (sentence ? 0 : STARTS.sentenceSec) }] : [];
      });
      const [best] = all.sort((a, b) => a.off - b.off);
      return best ? { leaveSec: best.leaveSec, heardSec: best.heardSec, spanSec: best.spanSec } : null;
    },
    build: ({ from, T }) => [
      {
        kind: 'stemLane', deck: 'B', part: 'vocals', at: from, until: T, direct: [[from, 0]],
        solo: [[from, 0], [from + 0.03, STARTS.voice], [T, STARTS.voice]], reverb: [[from, 0], [from + 0.03, STARTS.voiceRoom], [T, STARTS.voiceRoom]],
      },
      // B's own mix comes in on the landing, where the voice alone stops.
      ramp('B.gain', T - 0.004, T, SILENT, 1, 'lin'),
    ],
  },
};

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

/** How loud the drum's ticks are under a transition of this type. */
export const tickLevel = (recipe: RecipeId): number => (recipe in START_SPECS ? STARTS.tickLevel : 1);
