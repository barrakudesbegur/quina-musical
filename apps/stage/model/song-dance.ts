// What moves on the projector while a song plays, so it is never too much (the user, 25 Dec 2026, of the window's beat:
// "nice, but should not happen always. because if we have many animations it may be oberwealming"): for each 4-bar phrase
// one thing or none, by how hot the round is; the bulbs go on meanwhile. It comes from the song, its landing, the Heat's
// samples and the music's grid, so every screen shows the same. All its numbers are here. Pure:
// tests/ui/stage/song-dance.test.ts draws whole songs with it.
import { heatLevel, type HeatLevel } from '../../../packages/ui/motion/garland.ts';
import { PHRASE_BARS } from '@quina/protocol';
import type { MusicSteps } from './music-steps.ts';
import { HIT_ATTACK, drumDance, knock, speaker, type CoverPose } from './moves.ts';

/** The window beats like a loudspeaker, the title does the wave, or the drum's covers dance. */
export type SongMove = 'window' | 'wave' | 'drum';
/** What the round's screen moves: a landing's knock too, on its own bar, before any of them. */
export type StageMove = SongMove | 'knock';

export const SONG_DANCE = Object.freeze({
  /** A landing's knock: it echoes on the bar's other beats that come this soon after it, and with no beat known (`aloneMs`
   * long) it doesn't. */
  knock: Object.freeze({ echoesMs: 2000, aloneMs: 500 }),
  /** But for its knock, nothing moves this long after a landing: people read the title and look for the song on their cards. */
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
  /** A landing's knock on the whole ring, 0..1. */
  knock: number;
  /** The wave the window sends out on a beat: how far out it is (0..1) of its `reach` (in windows), and how strong. */
  wave: { out: number; gain: number; reach: number } | null;
  /** The cover `k` places from the window. */
  cover: ((k: number) => CoverPose) | null;
}

/** The window's waves: its own beat's, and a landing's. */
const WAVES = Object.freeze({ window: Object.freeze({ reach: 0.55, gain: 0.85 }), knock: Object.freeze({ reach: 0.8, gain: 1 }) });

/** The song on screen, as its dance needs it. */
export interface DancedSong {
  songId: number;
  landedAtMs: number;
  /** When the Spin that ends it starts, once known. */
  spinAtMs: number | null;
}

export interface SongDance {
  move: StageMove;
  /** Steps since the phrase began (a knock's: since the landing); just below 0 as its first beat's hit rises. */
  step: number;
  perBar: number;
  /** 0..1: in from rest and back to it. */
  gain: number;
  level: HeatLevel;
  /** A knock's: a step's length, and on how many of the next ones it echoes. */
  knock?: { stepMs: number; echoes: number };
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

/**
 * The knock of the song's landing at `nowMs`, or null once its bar is over: the ring takes the hit as it lands and echoes
 * it on the bar's next beats. On the music's own beat when the landing is on it, as the engine lands them; else (no beat
 * known) the hit alone. A Spin pressed at once ends it.
 */
export function landingKnock(song: DancedSong, music: MusicSteps | null, nowMs: number): SongDance | null {
  const sinceMs = nowMs - song.landedAtMs;
  const perBar = music?.perBar ?? 1;
  if (sinceMs < 0 || song.spinAtMs !== null) return null;
  // How far the bar's own steps are from the landing's.
  const off = music ? mod(music.at - sinceMs / music.stepMs + perBar / 2, perBar) - perBar / 2 : 1;
  const onBeat = music !== null && Math.abs(off) < 0.25;
  const stepMs = onBeat ? music.stepMs : SONG_DANCE.knock.aloneMs;
  const echoes = onBeat ? Math.min(perBar - 1, Math.floor(SONG_DANCE.knock.echoesMs / stepMs)) : 0;
  const step = sinceMs / stepMs;
  // The first hit is the landing's; its echoes are the music's.
  const at = onBeat && step > 0.5 ? step + off : step;
  if (at >= Math.max(1.2, echoes + 1)) return null;
  return { move: 'knock', step: at, perBar, gain: 1, level: 'cold', knock: { stepMs, echoes } };
}

/** The drum's part of a dance: the window's beat or its covers' (null: the title's wave, or rest). */
export function drumPose(dance: SongDance | null): DrumPose | null {
  if (!dance || dance.move === 'wave') return null;
  const { step, perBar, gain, level } = dance;
  if (dance.move === 'window') {
    const { swell, wave } = speaker(step, perBar);
    return { swell: swell * gain, knock: 0, wave: wave === null ? null : { out: wave, gain: WAVES.window.gain * gain, reach: WAVES.window.reach }, cover: null };
  }
  if (dance.move === 'knock') {
    const { push, wave } = knock(step, dance.knock?.stepMs ?? SONG_DANCE.knock.aloneMs, dance.knock?.echoes ?? 0);
    return { swell: 0, knock: push * gain, wave: wave === null ? null : { out: wave, gain: WAVES.knock.gain * gain, reach: WAVES.knock.reach }, cover: null };
  }
  const size = level === 'fire' ? SONG_DANCE.drum.fire : SONG_DANCE.drum.hot;
  return {
    swell: 0,
    knock: 0,
    wave: null,
    cover: (k) => {
      const { up, tip } = drumDance(step, k, perBar);
      // The one in the window stays in its frame.
      const share = k === 0 ? SONG_DANCE.drum.inWindow : 1;
      return { up: up * size.up * gain * share, tip: k === 0 ? 0 : tip * size.tip * gain };
    },
  };
}

/** Seen this far into its phrase for the first time, a dance didn't start there. */
const JOINED_STEPS = 0.5;

/** A song's dance as it is drawn: one cut short (a Spin pressed, Parlem) goes back to rest over a few frames. */
export class DanceFollower {
  private last: { dance: SongDance; atMs: number; stepMs: number } | null = null;
  /** When it joined a phrase already under way (Parlem let go in the middle): it comes in from there. */
  private joinedMs = Number.NEGATIVE_INFINITY;

  follow(dance: SongDance | null, music: MusicSteps | null, nowMs: number): SongDance | null {
    if (dance) {
      if (!this.last) this.joinedMs = dance.step > JOINED_STEPS ? nowMs : Number.NEGATIVE_INFINITY;
      const eased = { ...dance, gain: dance.gain * smooth((nowMs - this.joinedMs) / SONG_DANCE.stopMs) };
      this.last = { dance: eased, atMs: nowMs, stepMs: dance.knock?.stepMs ?? music?.stepMs ?? SONG_DANCE.knock.aloneMs };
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
