// The outgoing song finishes its sentence before a transition takes it away (the user, 2026-12-23: «'Cos I can—» instead of
// «'Cos I can't resist it no more»: "this is a general advice"). The prep says where every sung sentence starts and ends
// (data/stems `lines`). The planner prefers a landing where A's voice goes between two of them; when the sentence ends just
// after that, A's voice alone finishes it over the transition.
import { LINES } from '../config.ts';
import type { PlanEvent } from './events.ts';
import type { LaneWindow } from './moves.ts';

/** Sung sentences, [start, end] in the song's seconds, in order. */
export type Lines = readonly (readonly [number, number])[];

/** The sentence being sung at `sec` of the song and how much of it is left, unless it's as good as over. */
export function cutLine(lines: Lines | null | undefined, sec: number): { from: number; to: number; left: number } | null {
  const line = lines?.find(([from, to]) => from < sec - LINES.pickupSec && to > sec + LINES.overSec);
  return line ? { from: line[0], to: line[1], left: line[1] - sec } : null;
}

/** What a landing that takes A's voice away at `sec` costs the search: nothing between sentences. `room`: how long its
 * voice alone may go on after that (0: it can't). */
export function lineCost(lines: Lines | null | undefined, sec: number, room: number): number {
  const cut = cutLine(lines, sec);
  if (!cut) return 0;
  return cut.left <= Math.min(room, LINES.finishSec) ? LINES.finishCost : LINES.cutCost;
}

/** When A's dry voice is gone from a plan's events: the first thing that takes it, whatever the move. */
export function voiceGoneAt(events: readonly PlanEvent[], from: number, stopAt: number): number {
  let gone = stopAt;
  for (const e of events) {
    if (e.kind === 'ramp' && e.t0 >= from) {
      if (e.target === 'A.gain' && e.to <= 0.02 && e.from > 0.02) gone = Math.min(gone, (e.t0 + e.t1) / 2);
      if (e.target === 'A.rate' && e.to < 0.5) gone = Math.min(gone, e.t0 + 0.3 * (e.t1 - e.t0));
    } else if (e.kind === 'spinback') gone = Math.min(gone, e.at);
    else if (e.kind === 'slices' && e.deck === 'A' && !e.direct) gone = Math.min(gone, e.slices[0]?.at ?? gone);
    else if (e.kind === 'stemLane' && e.deck === 'A' && e.part === 'vocals' && e.direct.some(([, v]) => v <= -0.99)) {
      // Taken out of the mix; on its own past the fader (`solo`) it sings on until that closes.
      const out = e.direct.find(([, v]) => v <= -0.99)?.[0] ?? gone;
      const solo = e.solo?.filter(([, v]) => v > 0.05).at(-1)?.[0];
      gone = Math.min(gone, solo ?? out);
    }
  }
  return gone;
}

/**
 * A's voice alone from just before the move takes it to the end of its sentence, dry, over whatever the transition does.
 * Nothing when the move already does something with A's voice, or its separated voice isn't there.
 */
export function finishLine({ gone, until, level, lanes, events }: { gone: number; until: number; level: number; lanes: LaneWindow | null; events: readonly PlanEvent[] }): PlanEvent[] {
  if (!lanes?.parts.includes('vocals') || lanes.from > gone - LINES.takeOverSec || lanes.to < until + LINES.ringSec) return [];
  // Its voice is part of the move (thrown, peeled, braked round), or the tape changes speed under it.
  if (events.some((e) => (e.kind === 'stemLane' && e.deck === 'A' && e.part === 'vocals') || (e.kind === 'ramp' && e.target === 'A.rate') || e.kind === 'spinback' || (e.kind === 'slices' && e.deck === 'A'))) return [];
  const at = gone - LINES.takeOverSec;
  const end = until + LINES.ringSec;
  return [{
    kind: 'stemLane', deck: 'A', part: 'vocals', at, until: end,
    direct: [[at, 0], [at + 0.03, -1]],
    solo: [[at, 0], [at + 0.03, level], [until, level], [end, 0]],
    // Its last word rings a little, so it doesn't stop dry over the new song.
    reverb: [[at, 0], [until - 0.2, 0], [until, LINES.ringSend], [end, 0]],
  }];
}
