// What moves on the projector while a song plays, so it is never too much (the user, 25 Dec 2026, of the window's beat:
// "nice, but should not happen always. because if we have many animations it may be oberwealming"): for each 4-bar phrase
// one thing or none, by how hot the round is; the bulbs go on meanwhile. It comes from the song, its landing, the Heat's
// samples and the music's grid, so every screen shows the same. All its numbers are here. Pure:
// tests/ui/stage/song-dance.test.ts draws whole songs with it.
import { heatLevel, type HeatLevel } from '../../../packages/ui/motion/garland.ts';
import { PHRASE_BARS } from '@quina/protocol';
import type { MusicSteps } from './music-steps.ts';
import { HIT_ATTACK, drumDance, speaker, type CoverPose } from './moves.ts';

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
  /** How far the drum's covers go: up in board px, and tipped in degrees; the one in the window this share of it. */
  drum: Object.freeze({ hot: Object.freeze({ up: 34, tip: 5 }), fire: Object.freeze({ up: 46, tip: 6.5 }), inWindow: 0.3 }),
  /** Steps in which a dance comes in from rest, and goes back to it. */
  inSteps: 1,
  outSteps: 2,
  /** One cut short is at rest after this. */
  stopMs: 300,
});

/** The drum's dance as its view draws it (render/drum.ts), in board px and degrees. */
export interface DrumPose {
  /** The swell of the gold window and the cover in it: 0 none, 1 the bar's first beat. */
  swell: number;
  /** The wave the window sends out on that beat: how far out (0..1) and how strong. */
  wave: { out: number; gain: number } | null;
  /** The cover `k` places from the window. */
  cover: ((k: number) => CoverPose) | null;
}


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

/** The drum's part of a dance: the window's beat or its covers' (null: the title's wave, or rest). */
export function drumPose(dance: SongDance | null): DrumPose | null {
  if (!dance || dance.move === 'wave') return null;
  const { step, perBar, gain, level } = dance;
  if (dance.move === 'window') {
    const { swell, wave } = speaker(step, perBar);
    return { swell: swell * gain, wave: wave === null ? null : { out: wave, gain }, cover: null };
  }
  const size = level === 'fire' ? SONG_DANCE.drum.fire : SONG_DANCE.drum.hot;
  return {
    swell: 0,
    wave: null,
    cover: (k) => {
      const { up, tip } = drumDance(step, k, perBar);
      // The one in the window stays in its frame.
      const share = k === 0 ? SONG_DANCE.drum.inWindow : 1;
      return { up: up * size.up * gain * share, tip: k === 0 ? 0 : tip * size.tip * gain };
    },
  };
}

/** A song's dance as it is drawn: one cut short (a Spin pressed, Parlem) goes back to rest over a few frames. */
/** Seen this far into its phrase for the first time, a dance didn't start there. */
const JOINED_STEPS = 0.5;

export class DanceFollower {
  private last: { dance: SongDance; atMs: number; stepMs: number } | null = null;
  /** When it joined a phrase already under way (Parlem let go in the middle): it comes in from there. */
  private joinedMs = Number.NEGATIVE_INFINITY;

  follow(dance: SongDance | null, music: MusicSteps | null, nowMs: number): SongDance | null {
    if (dance && music) {
      if (!this.last) this.joinedMs = dance.step > JOINED_STEPS ? nowMs : Number.NEGATIVE_INFINITY;
      const eased = { ...dance, gain: dance.gain * smooth((nowMs - this.joinedMs) / SONG_DANCE.stopMs) };
      this.last = { dance: eased, atMs: nowMs, stepMs: music.stepMs };
      return eased;
    }
    if (!this.last) return null;
    const { dance: was, atMs, stepMs } = this.last;
    const ms = nowMs - atMs;
    const step = was.step + ms / stepMs;
    const gain = was.gain * (1 - smooth(ms / SONG_DANCE.stopMs));
    // One at its own end is at rest already.
    if (ms < 0 || gain <= 0 || step >= PHRASE_BARS * was.perBar - HIT_ATTACK) {
      this.last = null;
      return null;
    }
    return { ...was, step, gain };
  }

  /** At rest at once (the scene was away). */
  stop(): void {
    this.last = null;
  }
}
