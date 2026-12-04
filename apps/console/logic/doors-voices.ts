// The doors' voices and the start on the console (the user, 4 Dec 2026: "Before the show starts, in the console, i want
// to see the time until the next voice anoucement. and also the time until the quina starts (6pm). And i want to be able
// to play them earlier, or repeat."). Pure: the doors panel (BeforePanel) and «Ara sona» (IntervalMusic) read these.
//   - the start: whole minutes to the plan's start, rounded up as the Break's ring counts them; at it «Ara»; once past,
//     how late, in the Drift chip's words («+3 min», formatDrift);
//   - the next voice (`voiceNext`): when it's due and how long until then (m:ss); due but waiting for a quiet moment
//     (D204), and why when the state says (Pausa, Parlem, another voice, «Llançament», the drum roll); none left; or the
//     voices switched off for the night (`game.autoSounds.voices`), when no button shows;
//   - «Repeteix»: the last doors cue that played (`voiceLast`);
//   - the voice playing (`voice`): a doors cue's line and its progress.
import { doorsCueMinutes, isDoorsCue, type DoorsVoiceCue, type ShowState } from '@quina/protocol';
import { formatDrift, secondsLeft } from '../../../packages/rules/time.ts';

const MINUTE_MS = 60_000;

export type StartCountdown =
  /** Whole minutes to go, rounded up: «d'aquí a 42 min», the last one «1». */
  | { kind: 'ahead'; minutes: number }
  /** At the start, until the Drift chip would call it late. */
  | { kind: 'now' }
  /** Past it: the Drift chip's words («+3 min»). */
  | { kind: 'late'; drift: string };

export function startCountdown(startAtMs: number, nowMs: number): StartCountdown {
  const leftMs = startAtMs - nowMs;
  if (leftMs > 0) return { kind: 'ahead', minutes: Math.ceil(leftMs / MINUTE_MS) };
  const drift = formatDrift(-leftMs / 1000);
  return drift === formatDrift(0) ? { kind: 'now' } : { kind: 'late', drift };
}

/** Why a due voice waits (the engine's voiceQuiet, as the doors' state shows it). */
export type VoiceWait = 'pause' | 'voice' | 'parlem' | 'throw' | 'drumroll';

export type NextVoice =
  /** The night's voices are switched off (Sons automàtics): no countdown, no buttons. */
  | { kind: 'off' }
  /** None left before the start. */
  | { kind: 'none' }
  /** Due at `atMs`, `leftSec` from now. */
  | { kind: 'due'; cue: DoorsVoiceCue; atMs: number; leftSec: number }
  /** Due, waiting for a quiet moment; `why` when the state tells. */
  | { kind: 'waiting'; cue: DoorsVoiceCue; atMs: number; why: VoiceWait | null };

type VoiceState = Pick<ShowState, 'game' | 'pause' | 'throwSong'> & Partial<Pick<ShowState, 'voice' | 'voiceNext' | 'voiceLast' | 'sceneParlem' | 'padHold'>>;

export function voicesOn(state: Pick<ShowState, 'game'>): boolean {
  return state.game.autoSounds.voices;
}

export function nextVoice(state: VoiceState, nowMs: number): NextVoice {
  if (!voicesOn(state)) return { kind: 'off' };
  const next = state.voiceNext;
  if (!next || !isDoorsCue(next.cue)) return { kind: 'none' };
  if (next.atMs > nowMs) return { kind: 'due', cue: next.cue, atMs: next.atMs, leftSec: secondsLeft(next.atMs, nowMs) ?? 0 };
  return { kind: 'waiting', cue: next.cue, atMs: next.atMs, why: waitReason(state) };
}

function waitReason(state: VoiceState): VoiceWait | null {
  if (state.pause) return 'pause';
  if (state.voice) return 'voice';
  if (state.sceneParlem) return 'parlem';
  if (state.throwSong?.playing) return 'throw';
  if (state.padHold) return 'drumroll';
  return null;
}

/** The cue «Repeteix» plays: the last doors cue that played, while the voices are on. */
export function repeatCue(state: VoiceState): DoorsVoiceCue | null {
  const last = state.voiceLast?.cue;
  return voicesOn(state) && last && isDoorsCue(last) ? last : null;
}

/** A doors cue as its recording says it: «15 min», «1 h». */
export function cueWhen(cue: DoorsVoiceCue): { minutes: number } | { hours: number } {
  const minutes = doorsCueMinutes(cue);
  return minutes % 60 === 0 ? { hours: minutes / 60 } : { minutes };
}

export interface VoicePlaying {
  cue: DoorsVoiceCue;
  /** Seconds since it started (0 until its lead starts), and its length once the runtime knows it. */
  elapsedSec: number;
  durationSec: number | null;
}

/** A doors cue playing (`voice`), for «Ara sona»; null for none, or another cue (the night's opening, the goodbye). */
export function doorsVoicePlaying(state: Partial<Pick<ShowState, 'voice'>>, nowMs: number): VoicePlaying | null {
  const voice = state.voice;
  if (!voice || !isDoorsCue(voice.cue)) return null;
  const durationSec = voice.durationMs === null ? null : Math.round(voice.durationMs / 1000);
  const elapsed = Math.max(0, Math.floor((nowMs - voice.sinceMs) / 1000));
  return { cue: voice.cue, elapsedSec: durationSec === null ? elapsed : Math.min(elapsed, durationSec), durationSec };
}
