// How the music playing with no song (a fail song, the Winning song, Pausa's) leaves under a quick start: a tape stop on the
// press, heard as ours, instead of fading for a second and a half under the build.
import type { Leave } from '../plan/starts.ts';

/** Slows `source` to a stop on its fader; silent at `at + sec`. The player disposes of its nodes after it, as after a fade. */
export function tapeStop(ctx: BaseAudioContext, source: AudioBufferSourceNode, gain: AudioParam, { at, sec }: Leave): void {
  const t = Math.max(at, ctx.currentTime);
  const end = t + sec;
  const level = gain.value;
  gain.cancelScheduledValues(t);
  gain.setValueAtTime(level, t);
  gain.setValueAtTime(level, t + 0.6 * sec);
  gain.linearRampToValueAtTime(0, end);
  source.playbackRate.setValueAtTime(source.playbackRate.value, t);
  source.playbackRate.linearRampToValueAtTime(0.05, end);
  source.stop(end + 0.02);
}
