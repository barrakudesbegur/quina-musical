// How the music playing with no song (a fail song, the Winning song, Pausa's) leaves under a quick start: on the press,
// with a move the room hears as ours, instead of fading for a second and a half under the build.
import type { LeaveMove } from '../plan/starts.ts';
import { readFrames } from '../frames.ts';

export interface Leaving {
  move: LeaveMove;
  at: number;
  sec: number;
}

/** What a player hands over to leave: its source, its fader, the node its source plays into and where it is at `at`. */
interface Playing {
  source: AudioBufferSourceNode;
  gain: AudioParam;
  input: AudioNode;
  posSec: number;
}

/** The rewind reads this much of what just played, backwards, from this many times its speed down to nearly still. */
const REWIND = { seconds: 1.1, from: 2.3, to: 0.4 };

/** The move, scheduled; silent at `at + sec`. The player disposes of its nodes after it, as after a fade. */
export function leaveWith(ctx: BaseAudioContext, { source, gain, input, posSec }: Playing, { move, at, sec }: Leaving): void {
  const t = Math.max(at, ctx.currentTime);
  const end = t + sec;
  const level = gain.value;
  gain.cancelScheduledValues(t);
  gain.setValueAtTime(level, t);
  if (move === 'cut') {
    gain.linearRampToValueAtTime(0, end);
  } else {
    gain.setValueAtTime(level, t + 0.6 * sec);
    gain.linearRampToValueAtTime(0, end);
  }
  if (move === 'stop') {
    source.playbackRate.setValueAtTime(source.playbackRate.value, t);
    source.playbackRate.linearRampToValueAtTime(0.05, end);
  }
  const buffer = source.buffer;
  if (move === 'rewind' && buffer) {
    const last = Math.min(buffer.length, Math.round(posSec * buffer.sampleRate));
    const first = Math.max(0, last - Math.round(REWIND.seconds * buffer.sampleRate));
    if (last - first > 0.2 * buffer.sampleRate) {
      const back = ctx.createBuffer(buffer.numberOfChannels, last - first, buffer.sampleRate);
      readFrames(buffer, first, last).channels.forEach((data, c) => back.copyToChannel(data.reverse(), c));
      const src = ctx.createBufferSource();
      src.buffer = back;
      src.playbackRate.setValueAtTime(REWIND.from, t);
      src.playbackRate.linearRampToValueAtTime(REWIND.to, end);
      src.connect(input);
      src.start(t);
      src.stop(end + 0.02);
      source.stop(t);
      return;
    }
  }
  source.stop(end + 0.02);
}
