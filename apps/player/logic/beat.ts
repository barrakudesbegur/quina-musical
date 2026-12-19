// The beat of the song heard now, for `mark-bob` (ANIMATIONS.md, the user, 28 Nov: the card marks bob like a head on
// the beat) and the garland's `bulb-beat`. The feed's `PublicState.beat` (Sound engine's BeatInfo, projected by the
// cloud): the tempo as heard, the bar's length, and a bar's first beat on the cloud's clock (the one the phone already
// offsets for the drum); null when no song is heard. `songBeat` is the only place in the app that reads it; `pulseGrid`
// puts it on the document timeline for the pulse (device/pulse.svelte.ts follows it, gliding at every change). Pure: the
// browser's side (pinning each bob, bobbing only what shows) is device/bob.ts.
import type { PublicBeat, PublicLanding, PublicState } from '../feed/public.ts';
import type { YourSong } from './your-song.ts';
import { BEAT_PULSE, sidePulseGrid, type PulseCss, type PulseGrid } from '../../../packages/rules/beat-glide.ts';

export type { PublicBeat };

export const BOB = {
  /** A side (and a bulb's pulse) never comes faster than this (per minute): above it a side takes two beats (or a bar in
   *  3/4). The screens' one value (packages/rules/beat-glide.ts). */
  maxSidesPerMinute: BEAT_PULSE.maxSidesPerMinute,
  /** The keyframes' name (player.css), whose animations device/bob.ts pins. */
  animation: 'player-mark-bob',
  /** The demo's beat (`&bpm=`, development and demos only): the bar it builds. */
  demoBeatsPerBar: 4,
} as const;

const isNum = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);

/** A usable beat, or null (absent, null, or a field that isn't a positive number). */
function checked(beat: unknown): PublicBeat | null {
  if (typeof beat !== 'object' || beat === null) return null;
  const { bpm, beatsPerBar, downbeatAtMs } = beat as Record<string, unknown>;
  if (!isNum(bpm) || bpm <= 0 || !isNum(downbeatAtMs)) return null;
  const bar = isNum(beatsPerBar) && Number.isInteger(beatsPerBar) && beatsPerBar >= 1 ? beatsPerBar : 4;
  return { bpm, beatsPerBar: bar, downbeatAtMs };
}

/**
 * The adapter: the beat of the song heard now, from the feed (`state.beat`); absent or null, no bob. A demo's `&bpm=`
 * (`demoBpm`, honoured only in development and demos by main.ts) stands in for a feed that has none: a 4-beat bar
 * whose downbeat is the latest landing, so it goes through the same path.
 */
export function songBeat(state: PublicState | null, latest: PublicLanding | null, demoBpm: number | null = null): PublicBeat | null {
  const sent = checked(state?.beat);
  if (sent) return sent;
  if (demoBpm === null || !latest) return null;
  return checked({ bpm: demoBpm, beatsPerBar: BOB.demoBeatsPerBar, downbeatAtMs: latest.atMs });
}

/** The clocks a beat is put on the document timeline with. */
export interface BobClock {
  /** The cloud's clock minus the local one (ms): `app.cloudNow - app.localNow`, the drum's. */
  offsetMs: number;
  /** Local `Date.now()` now. */
  localNowMs: number;
  /** The document timeline's time now (`performance.now()`: the same origin). */
  timelineNowMs: number;
}

/**
 * The song's beat as the phone's pulse (packages/rules/beat-glide.ts): one cycle a side of the swing (one beat, or for
 * a fast pulse two or a bar: beatsPerSide), a cycle starting on the downbeat, put on the document timeline (the cloud's
 * downbeat less the clock offset, then the local clock's place on the timeline). `mark-bob` loops two sides, the
 * garland's `bulb-beat` pulses once a side. null: no beat (the idle pulse).
 */
export function pulseGrid(beat: PublicBeat | null, clock: BobClock): PulseGrid | null {
  if (!beat) return null;
  const downbeatMs = beat.downbeatAtMs - clock.offsetMs - (clock.localNowMs - clock.timelineNowMs);
  return sidePulseGrid({ bpm: beat.bpm, beatsPerBar: beat.beatsPerBar, downbeatMs });
}

interface BeatInput {
  feedOnline: boolean;
  state: PublicState | null;
  beat: PublicBeat | null;
}

/**
 * What the pulse hears from the feed (device/pulse.svelte.ts). Null: what plays isn't known (no live feed yet, a state
 * saved by this tab painted at boot, the feed down): the pulse keeps its course and takes the next beat heard at once.
 * With the laptop's link lost the cloud keeps its last beat, which may no longer be what plays: no beat (the idle pulse),
 * and not `known`, so the beat heard once the link is back is taken at once too (the user, 4 Dec: a page opened
 * mid-song took seconds to reach its tempo). Otherwise the song's beat, or none.
 */
export function heardBeat(input: BeatInput): { beat: PublicBeat | null; known: boolean } | null {
  if (!input.feedOnline || !input.state) return null;
  if (input.state.link.online === false) return { beat: null, known: false };
  return { beat: input.beat, known: true };
}

/** Historial and the compact reel swing only during a live match on a playing card.
 * The cards themselves keep their ordinary idle pulse. */
export function songMarksBob(input: BeatInput & { yourSong: YourSong | null }): boolean {
  return input.yourSong !== null && heardBeat(input)?.beat != null;
}

/** The CSS custom properties for a loop. */
export function pulseStyle(css: PulseCss): { period: string; delay: string } {
  return { period: `${css.periodMs}ms`, delay: `${css.delayMs}ms` };
}

/** What lets the marks bob: the round in `play` (so never in a Check or a Celebration), with no Pausa, the phone not
 *  offline. Through a change of song they keep swinging, gliding to the next song's beat, and with no beat (Hold music,
 *  the laptop's link lost) they swing to the slow idle pulse (the user, 4 Dec 2026). Reduced motion is the CSS's
 *  (player.css). */
export function bobOn(input: { scene: string; paused: boolean; offline: boolean }): boolean {
  return input.scene === 'play' && !input.paused && !input.offline;
}

/** A short accent on a new landing. A refresh or a reconnection cannot restart an old one. */
export function landingAccent(landing: PublicLanding | null, nowMs: number): boolean {
  return landing !== null && nowMs >= landing.atMs && nowMs - landing.atMs < 4000;
}
