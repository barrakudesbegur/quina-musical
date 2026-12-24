// The Celebration's 'winningSong' music: the Winning song from the hook it landed on (its pickup), on to its end, then
// again from its start, a Repeat (Q7, the user's (a) of 3 Dec: no more 8 bars of its chorus over and over). The Repeat's
// seam (plan/repeat.ts) is baked into the buffer it plays, so one looping source plays it for as long as the Celebration
// lasts. On the Hold music bus (through the win slider) so a Check ducks it like any other bed and a Hold never does.
import type { AudioGraph } from './graph.ts';
import type { Analysis } from '../analysis.ts';
import { bestHook } from '../plan/hooks.ts';
import { bakeRepeat, type RepeatSeam } from '../plan/repeat.ts';
import { readFrames } from '../frames.ts';
import { repeatGrid, type OutgoingMusic } from '../interval/plan.ts';
import type { Handoff } from './interval.ts';
import { loopPosition } from './holdmusic.ts';
import { leaveWith, type Leaving } from './leave.ts';

/** The Winning song as the Celebration plays it. Times are the buffer's seconds (its 0 is the song's `originSec`). */
export interface WinningMusic {
  /** The song from `originSec` to its cut, the seam's crossfade baked in before its end. */
  buffer: AudioBuffer;
  originSec: number;
  /** The first pass starts here (the hook's pickup); each later one at `loopStartSec`; every pass is cut at `loopEndSec`. */
  startSec: number;
  loopStartSec: number;
  loopEndSec: number;
  hookId: string;
  /** The hook's loudness trim. */
  gainDb: number;
  /** The song's downbeats (buffer seconds), its beat and meter: the Interval hands over on one of them. */
  downbeats: number[];
  beatSec: number | null;
  beatsPerBar: number;
}

/**
 * The Winning song's music: from `hookId` (the hook it landed on, else its best one), Repeated on `seam`. Null when it has
 * no valid hook.
 */
export function winningMusic(ctx: BaseAudioContext, song: AudioBuffer, analysis: Analysis, hookId: string | null, seam: RepeatSeam): WinningMusic | null {
  const hook = analysis.hooks.find((h) => h.valid && h.id === hookId) ?? bestHook(analysis);
  if (!hook) return null;
  const sr = song.sampleRate;
  const pickupSec = Math.min(Math.max(0, hook.downbeatSec - (hook.pickupSec || 0)), seam.cutSec - 2 * seam.xfadeSec);
  const originFrame = Math.round(Math.max(0, Math.min(pickupSec, seam.fromSec)) * sr);
  const cutFrame = Math.round(seam.cutSec * sr);
  const baked = bakeRepeat(readFrames(song, originFrame, cutFrame).channels, sr, originFrame / sr, seam);
  const buffer = ctx.createBuffer(song.numberOfChannels, cutFrame - originFrame, sr);
  baked.channels.forEach((data, c) => buffer.copyToChannel(data, c));
  const originSec = originFrame / sr;
  return {
    buffer, originSec, startSec: pickupSec - originSec, loopStartSec: baked.loopStartSec, loopEndSec: baked.loopEndSec, hookId: hook.id,
    gainDb: hook.gainToTargetDb ?? analysis.loudness?.gainToTargetDb ?? 0,
    downbeats: analysis.downbeats.map((d) => d - originSec),
    beatSec: analysis.tempo.bpm > 0 ? 60 / analysis.tempo.bpm : null,
    beatsPerBar: analysis.tempo.beatsPerBar || 4,
  };
}

interface LoopVoice {
  source: AudioBufferSourceNode;
  gain: GainNode;
  /** The song's bars on the audio clock: the Interval hands over on one of its downbeats. */
  grid: OutgoingMusic;
  /** What it plays, from when (Pausa saves where it is, D128). */
  music: WinningMusic;
  levelDb: number;
  startAt: number;
  offsetSec: number;
}

/** The Winning song Pausa took off: it comes back from `posSec`. */
export interface SuspendedLoop {
  music: WinningMusic;
  levelDb: number;
  posSec: number;
}

export class WinningLoop {
  readonly graph: AudioGraph;
  voice: LoopVoice | null = null;

  constructor(graph: AudioGraph) {
    this.graph = graph;
  }

  get playing(): boolean {
    return this.voice != null;
  }

  /** Play `music` from `at`: from its hook (or `fromSec`) on, Repeated, fading in to `levelDb`. */
  start(music: WinningMusic, { at, levelDb, fadeSec, fromSec = music.startSec }: { at: number; levelDb: number; fadeSec: number; fromSec?: number }): void {
    const { ctx } = this.graph;
    this.stop({ fadeSec: 0.3 });
    const when = Math.max(at, ctx.currentTime + 0.02);
    const source = ctx.createBufferSource();
    source.buffer = music.buffer;
    source.loop = true;
    source.loopStart = music.loopStartSec;
    source.loopEnd = music.loopEndSec;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0, when);
    gain.gain.linearRampToValueAtTime(10 ** ((levelDb + music.gainDb) / 20), when + Math.max(0.05, fadeSec));
    source.connect(gain).connect(this.graph.vol.win);
    source.start(when, fromSec);
    const grid = repeatGrid({ startAt: when, offsetSec: fromSec, loopStartSec: music.loopStartSec, loopEndSec: music.loopEndSec, downbeats: music.downbeats, beatSec: music.beatSec, beatsPerBar: music.beatsPerBar });
    this.voice = { source, gain, grid, music, levelDb, startAt: when, offsetSec: fromSec };
  }

  /** Pausa (D128): the song fades out from `at`; what comes back is where it was then. Null when none plays. */
  suspend({ at = this.graph.ctx.currentTime, fadeSec = 1.2 }: { at?: number; fadeSec?: number } = {}): SuspendedLoop | null {
    const voice = this.voice;
    if (!voice) return null;
    const t = Math.max(at, this.graph.ctx.currentTime);
    const posSec = loopPosition(voice.offsetSec, t - voice.startAt, voice.music.loopStartSec, voice.music.loopEndSec);
    this.stop({ at: t, fadeSec });
    return { music: voice.music, levelDb: voice.levelDb, posSec };
  }

  /** After Pausa: the song plays on from where it was, fading in (D135). */
  resume(saved: SuspendedLoop, { at, fadeSec }: { at: number; fadeSec: number }): void {
    this.start(saved.music, { at, levelDb: saved.levelDb, fadeSec, fromSec: saved.posSec });
  }

  /** Hand the song over to the Interval playlist, which echoes it out on one of its downbeats (see HoldMusic.handoff). */
  handoff(): Handoff | null {
    const voice = this.voice;
    if (!voice) return null;
    this.voice = null;
    voice.gain.disconnect();
    const { ctx } = this.graph;
    return {
      title: 'Winning song',
      grid: voice.grid,
      output: voice.gain,
      bus: this.graph.vol.win,
      release: (at) => {
        try {
          voice.source.stop(Math.max(at, ctx.currentTime));
        } catch {}
        setTimeout(() => {
          voice.source.disconnect();
          voice.gain.disconnect();
        }, Math.max(0, at - ctx.currentTime) * 1000 + 300);
      },
    };
  }

  /** A quick start presses over it (audio/leave.ts): it goes at once, with a move. */
  leave(leaving: Leaving): void {
    const voice = this.voice;
    if (!voice || leaving.at <= voice.startAt) return this.stop({ at: leaving.at, fadeSec: leaving.sec }); // not heard yet
    this.voice = null;
    const { ctx } = this.graph;
    const posSec = loopPosition(voice.offsetSec, leaving.at - voice.startAt, voice.music.loopStartSec, voice.music.loopEndSec);
    leaveWith(ctx, { source: voice.source, gain: voice.gain.gain, input: voice.gain, posSec }, leaving);
    setTimeout(() => voice.gain.disconnect(), (leaving.at - ctx.currentTime + leaving.sec) * 1000 + 300);
  }

  stop({ at = this.graph.ctx.currentTime, fadeSec = 1 }: { at?: number; fadeSec?: number } = {}): void {
    const voice = this.voice;
    if (!voice) return;
    this.voice = null;
    const { ctx } = this.graph;
    const t = Math.max(at, ctx.currentTime);
    voice.gain.gain.cancelScheduledValues(t);
    voice.gain.gain.setValueAtTime(voice.gain.gain.value, t);
    voice.gain.gain.linearRampToValueAtTime(0, t + fadeSec);
    voice.source.stop(t + fadeSec + 0.05);
    setTimeout(() => voice.gain.disconnect(), (t - ctx.currentTime + fadeSec) * 1000 + 300);
  }
}
