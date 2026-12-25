// What moves on the projector while a song plays, so it is never too much (the user, 25 Dec 2026, of the window's beat:
// "nice, but should not happen always. because if we have many animations it may be oberwealming"): for each 4-bar phrase
// one thing or none, by how hot the round is; the bulbs go on meanwhile. It comes from the song, its landing, the Heat's
// samples and the music's grid, so every screen shows the same. All its numbers are here. Pure:
// tests/ui/stage/song-dance.test.ts draws whole songs with it.
import { heatLevel, type HeatLevel } from '../../../packages/ui/motion/garland.ts';
import { PHRASE_BARS } from '@quina/protocol';
import type { MusicSteps } from './music-steps.ts';
import { HIT_ATTACK } from './moves.ts';

/** The window beats like a loudspeaker, the title does the wave, or the drum's covers dance. */
export type SongMove = 'window' | 'wave' | 'drum';

export const SONG_DANCE = Object.freeze({
  /** Nothing moves this long after a landing: people read the title and look for the song on their cards. */
  readMs: 4000,
  /** Nor this long before a Spin that is known. */
  beforeSpinMs: 2000,
  /** The phrases of each heat, in order and over again; a song starts at its own place in them. The drum dances only in a
   * hot round. */
  phrases: Object.freeze({
    cold: Object.freeze(['wave', null, null, null, 'window', null, null, null]),
    warm: Object.freeze(['window', null, 'wave', null]),
    hot: Object.freeze(['drum', null, 'wave', 'drum', null, 'window']),
    fire: Object.freeze(['drum', 'wave', 'drum', null, 'drum', 'window', 'drum', null]),
  } satisfies Record<HeatLevel, readonly (SongMove | null)[]>),
  /** How far the drum's covers go: up in board px, and tipped in degrees. */
  drum: Object.freeze({ hot: Object.freeze({ up: 26, tip: 4.5 }), fire: Object.freeze({ up: 46, tip: 6.5 }) }),
  /** Steps in which a dance comes in from rest, and goes back to it. */
  inSteps: 1,
  outSteps: 2,
});

/** The song on screen, as its dance needs it. */
export interface DancedSong {
  songId: number;
  landedAtMs: number;
  /** When the Spin that ends it starts, once known. */
  spinAtMs: number | null;
}

export interface SongDance {
  move: SongMove;
  /** Steps since the phrase began; just below 0 as its first beat's hit rises. */
  step: number;
  perBar: number;
  /** 0..1: in from rest and back to it. */
  gain: number;
  level: HeatLevel;
}

const mod = (a: number, n: number) => ((a % n) + n) % n;
const smooth = (x: number) => {
  const u = Math.min(1, Math.max(0, x));
  return u * u * (3 - 2 * u);
};

/** What the `phrase`-th 4 bars of a song since its landing do, at a heat. */
export function phraseMove(songId: number, phrase: number, level: HeatLevel): SongMove | null {
  const list: readonly (SongMove | null)[] = SONG_DANCE.phrases[level];
  return list[mod(songId + phrase, list.length)] ?? null;
}

/**
 * The song's dance at `nowMs`, or null: rest. `heatAt` is the Heat shown at a time: each phrase keeps the one it began
 * with. A phrase that begins while people still read joins at its first whole bar after that (the wave, which is the
 * phrase's first bar, waits for the next phrase that has it).
 */
export function songDance(song: DancedSong, music: MusicSteps, nowMs: number, heatAt: (ms: number) => number): SongDance | null {
  if (!music.phrased) return null;
  const { perBar, stepMs } = music;
  const steps = PHRASE_BARS * perBar;
  // A hit peaks on its beat: a phrase begins as its first one rises.
  const step = music.at >= steps - HIT_ATTACK ? music.at - steps : music.at;
  const beganMs = nowMs - step * stepMs;
  const phrase = Math.max(0, Math.round((beganMs - song.landedAtMs) / (steps * stepMs)));
  const level = heatLevel(heatAt(beganMs));
  const move = phraseMove(song.songId, phrase, level);
  if (!move) return null;
  // The first bar it may move in, in the phrase's steps.
  const read = Math.max(0, (song.landedAtMs + SONG_DANCE.readMs - beganMs) / stepMs);
  const from = Math.ceil(read / perBar - 1e-6) * perBar;
  if (from >= steps || (move === 'wave' && from > 0) || step < from - HIT_ATTACK) return null;
  const stopMs = song.spinAtMs === null ? Infinity : song.spinAtMs - SONG_DANCE.beforeSpinMs;
  const spin = smooth((stopMs - nowMs) / 400);
  // The wave starts and ends by itself; the window's first beat hits as it is.
  const inU = move === 'drum' ? smooth((step - from) / SONG_DANCE.inSteps) : 1;
  const outU = move === 'drum' ? smooth((steps - step) / SONG_DANCE.outSteps) : 1;
  const gain = spin * Math.min(inU, outU) * music.gain;
  return gain > 0 ? { move, step, perBar, gain, level } : null;
}
