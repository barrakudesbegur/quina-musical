// What dances on Cartrons to the song playing now (ANIMATIONS.md `card-hop`, `cell-beat`, `win-shout`; the user's picks of
// 25 Dec 2026): with several cards, the tile that holds the song hops, or, if the song completed its Line or its Quina,
// its word stamps; on a whole card (the only one, or a tile opened), the song's cell beats. Only while that song is
// heard: from two beats after its landing until the next Spin starts or it ends. The loops run on the phone's pulse
// (`--beat-period`, as `mark-bob`), and the bar's first beat has a loop of its own (`barLoop`). Pure; the browser's side
// (starting on a beat, settling, resting while the page scrolls) is device/dance.svelte.ts.
import type { PublicBeat } from '../feed/public.ts';
import { BEAT_PULSE, beatsPerSide, type PulseCss } from '../../../packages/rules/beat-glide.ts';
import { pulseGrid, type BobClock } from './beat.ts';

export const DANCE = Object.freeze({
  /** What the loops' keyframes are called (dance.css), whose animations device/bob.ts pins. */
  animations: 'player-dance-',
  /** The dance starts this many beats after the landing: the mark drops in first, and the flash passes. */
  afterBeats: 2,
  /** Every loop is at rest this share of a beat before the beat (the keyframes in dance.css; the bulbs' swell too): the
   *  moment a dance starts. */
  lead: 0.1,
  /** A dance never starts sooner than this: the pulse is written every 100 ms while it glides, and a dance waits for it
   *  to settle. */
  slackMs: 150,
  /** The page has stopped scrolling. */
  scrollRestMs: 250,
  /** A dance that stops settles from where it is. */
  settleMs: 220,
});

/** When the dance may start (its first beat, on the document timeline), and the loop it follows (`mark-bob`'s, two sides). */
export interface DanceCue {
  fromMs: number;
  loop: PulseCss;
}

export function danceCue(landing: { atMs: number }, beat: PublicBeat, clock: BobClock, loop: PulseCss): DanceCue {
  const landed = landing.atMs - clock.offsetMs - (clock.localNowMs - clock.timelineNowMs);
  return { fromMs: landed + (DANCE.afterBeats * 60_000) / beat.bpm, loop };
}

/** When to start, `nowMs` on: the loops' rest just before the first beat that is still to come and not before the cue's. */
export function danceStart(cue: DanceCue, nowMs: number): number {
  const side = cue.loop.periodMs / 2;
  const lead = DANCE.lead * side;
  // The landing is on a beat, give or take the clocks: a quarter of a side keeps the second beat the second.
  const earliest = Math.max(cue.fromMs - side / 4, nowMs + DANCE.slackMs + lead);
  return cue.loop.delayMs + Math.ceil((earliest - cue.loop.delayMs) / side) * side - lead;
}

/** The bar's loop, starting on its first beat: whole sides of `loop` (so it stays in step with it), from the side nearest
 * the song's downbeat. */
export function barLoop(loop: PulseCss, beat: PublicBeat, clock: BobClock): PulseCss {
  const side = loop.periodMs / 2;
  const sides = Math.max(1, Math.round(beat.beatsPerBar / beatsPerSide(beat.bpm, beat.beatsPerBar, BEAT_PULSE.maxSidesPerMinute)));
  const downbeat = pulseGrid(beat, clock)?.anchorMs ?? 0;
  const first = Math.round((downbeat - loop.delayMs) / side);
  const periodMs = sides * side;
  const at = loop.delayMs + (((first % sides) + sides) % sides) * side;
  return { periodMs, delayMs: at > 0 ? at - periodMs : at };
}

/** What a tile does: its word stamps (the song completed its Line or its Quina), or it hops (it holds the song). */
export function tileDance(tile: { holds: boolean; big: unknown }): 'shout' | 'hop' | undefined {
  if (!tile.holds) return undefined;
  return tile.big ? 'shout' : 'hop';
}
