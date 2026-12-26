// A Trio's songs, ready to play (plan/trio.ts): a few seconds round each one's hook, whole and its drums alone, measured
// once. The song that lands comes from what the show has already decoded; the two beside it, which stay songs to come,
// are decoded only there (audio/flac-window.ts: about 20 ms and 5 MB each, against 90 MB for a whole song).
import { checkAnalysis, stemWindowFor, type Analysis, type Hook } from '../analysis.ts';
import { bufferFrames } from '../frames.ts';
import { pickHook } from '../plan/hooks.ts';
import { equalPowerCurves } from '../plan/checksong.ts';
import { trimDbFor } from '../plan/planner.ts';
import { breathBeats, HookBeats, hookBpm, isSteady, type TrioSong } from '../plan/trio.ts';
import type { FloorEvent, LookEvent } from '../plan/events.ts';
import type { Lines } from '../plan/lines.ts';
import { TRIO } from '../config.ts';
import { decodeWindow } from './flac-window.ts';
import { fetchJson, type SongLoader } from './loader.ts';
import type { StemStore } from './stems.ts';
import type { LooksBus } from './graph.ts';

/** A piece of a song: its audio from `fromSec` of it. */
interface Piece {
  buffer: AudioBuffer;
  fromSec: number;
}

/** A Trio's song and what it plays from. `scale` brings its drums back to the record's level. */
interface TrioAudio {
  song: TrioSong;
  mix: Piece;
  drums: Piece;
  scale: number;
}

export class TrioStore {
  private readonly ctx: BaseAudioContext;
  private readonly stems: StemStore;
  private readonly loader: SongLoader;
  /** The songs beside the next one; null until it is decoded, or when it can't be. */
  private readonly beside = new Map<number, TrioAudio | null>();
  /** The landing song, measured at the press; it holds the whole song, so it goes as soon as the Trio is over. */
  private landing: TrioAudio | null = null;
  private wanted: readonly number[] = [];

  constructor(ctx: BaseAudioContext, stems: StemStore, loader: SongLoader) {
    this.ctx = ctx;
    this.stems = stems;
    this.loader = loader;
  }

  /** Decode the songs beside the next one, and drop the ones before. Never rejects: without them a Suspense is a build. */
  async prepare(ids: readonly number[]): Promise<void> {
    this.wanted = ids;
    for (const id of [...this.beside.keys()]) if (!ids.includes(id)) this.beside.delete(id);
    for (const id of ids) {
      if (this.wanted !== ids) return; // another landing has asked for others
      if (this.beside.has(id)) continue;
      this.beside.set(id, null);
      const audio = await this.load(id).catch((error: unknown) => {
        console.warn('trio', id, error);
        return null;
      });
      if (this.beside.has(id)) this.beside.set(id, audio);
    }
  }

  private async load(id: number): Promise<TrioAudio | null> {
    const meta = await this.stems.meta(id);
    if (!meta) return null;
    const analysis = checkAnalysis(await fetchJson(this.loader.analysisUrl(id)));
    const hook = pickHook(analysis, { bestHookOnly: true });
    if (!hook) return null;
    const from = Math.max(0, hook.downbeatSec - TRIO.leadSec);
    const to = hook.downbeatSec + TRIO.tailSec;
    const window = stemWindowFor(meta, from, to);
    if (!window) return null;
    const [mix, drums] = await Promise.all([
      this.piece(this.loader.audioUrl(id), 0, from, to),
      this.piece(`/stems/${id}/drums.${window.startSample}.flac`, window.startSample, from, to),
    ]);
    return mix && drums && measured(analysis, hook, mix, drums, 1 / meta.stemGain, meta.lines ?? null, false);
  }

  /** The seconds [from, to] of a song out of a file that starts at `startSample` of it. */
  private async piece(url: string, startSample: number, from: number, to: number): Promise<Piece | null> {
    const rate = this.ctx.sampleRate;
    const [first, last] = [from, to].map((sec) => Math.round(sec * rate) - startSample);
    const window = await decodeWindow(this.ctx, url, first, last);
    return window && { buffer: window.buffer, fromSec: (window.startSample + startSample) / rate };
  }

  /** The song that would land, on `hook`, measured: from the show's own decode, once its drums are in. */
  landingOn(songId: number, hook: Hook): TrioSong | null {
    if (this.landing?.song.songId !== songId || this.landing.song.hook.id !== hook.id) {
      const whole = this.loader.get(songId);
      const stems = this.stems.forHook(songId, hook.id);
      const drums = stems?.buffers.drums;
      this.landing = whole && stems && drums
        ? measured(whole.analysis, hook, { buffer: whole.buffer, fromSec: 0 }, { buffer: drums, fromSec: stems.startSec }, stems.scale, this.stems.sungLines(songId), true)
        : null;
    }
    return this.landing?.song ?? null;
  }

  /** The Trio landed or was cancelled. */
  over(): void {
    this.landing = null;
  }

  /** A song beside it, once decoded. */
  besideIt(songId: number): TrioSong | null {
    return this.beside.get(songId)?.song ?? null;
  }

  private audio(songId: number): TrioAudio | null {
    return this.landing?.song.songId === songId ? this.landing : (this.beside.get(songId) ?? null);
  }

  /** A look: the record less its own drums, so every record dances to the same ones. */
  playLook(bus: LooksBus, { songId, at, end, offset, rate, gain, inSec, outSec }: LookEvent): void {
    const audio = this.audio(songId);
    if (!audio) return;
    const { mix, drums, scale } = audio;
    const level = this.fader(bus.records, at, end, gain, inSec, outSec);
    if (!level) return;
    this.play(level, mix, at, end, offset, rate);
    const less = this.ctx.createGain();
    less.gain.value = -scale;
    less.connect(level);
    this.play(less, drums, at, end, offset, rate);
  }

  /** A piece of the floor. */
  playFloor(bus: LooksBus, { songId, at, end, offset, rate }: FloorEvent): void {
    const audio = this.audio(songId);
    const level = audio && this.fader(bus.floor, at, end, audio.scale, TRIO.cutSec, TRIO.cutSec);
    if (level) this.play(level, audio.drums, at, end, offset, rate);
  }

  /** A gain that comes up to `gain` and goes again between `at` and `end`, with equal power. Null when there is no time for it. */
  private fader(out: AudioNode, at: number, end: number, gain: number, inSec: number, outSec: number): GainNode | null {
    const start = Math.max(at, this.ctx.currentTime);
    const up = Math.max(TRIO.cutSec, at + inSec - start);
    const down = Math.min(outSec, end - start - up - 0.001);
    if (down <= 0) return null;
    const level = this.ctx.createGain();
    const curves = equalPowerCurves(gain, 32);
    level.gain.value = 0;
    level.gain.setValueCurveAtTime(curves.in, start, up);
    level.gain.setValueCurveAtTime(curves.out, end - down, down);
    level.connect(out);
    return level;
  }

  private play(out: AudioNode, { buffer, fromSec }: Piece, at: number, end: number, offset: number, rate: number): void {
    const start = Math.max(at, this.ctx.currentTime);
    const source = this.ctx.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = rate;
    source.connect(out);
    source.start(start, Math.max(0, offset - fromSec + (start - at) * rate));
    source.stop(end + 0.01);
  }
}

/** The mean energy (dB) of `sec` seconds of a piece from song second `from`, each sample through `weigh`. */
function energyDb({ buffer, fromSec }: Piece, from: number, to: number, weigh: () => (x: number) => number): number {
  const rate = buffer.sampleRate;
  const a = Math.max(0, Math.round((from - fromSec) * rate));
  const channels = bufferFrames(buffer).frames(a, Math.max(a, Math.round((to - fromSec) * rate)));
  let sum = 0;
  let n = 0;
  for (const channel of channels) {
    const w = weigh();
    for (const x of channel) sum += w(x) ** 2;
    n += channel.length;
  }
  return 10 * Math.log10(sum / Math.max(1, n) + 1e-12);
}
const flat = () => (x: number) => x;
/** Its mids and highs: a step from one sample to the next is a gentle high-pass, near what an ear weighs. */
const steps = () => {
  let last = 0;
  return (x: number) => {
    const y = x - 0.9 * last;
    last = x;
    return y;
  };
};
/** All but a kick (`body`), or only a kick: a low-pass at about 120 Hz. */
const kick = (body: boolean, rate = 48000) => () => {
  const k = 1 - Math.exp((-2 * Math.PI * 120) / rate);
  let y = 0;
  let z = 0;
  return (x: number) => {
    y += k * (x - y);
    z += k * (y - z);
    return body ? x - y : z;
  };
};

function measured(analysis: Analysis, hook: Hook, mix: Piece, drums: Piece, scale: number, lines: Lines | null, lands: boolean): TrioAudio | null {
  if (!isSteady(analysis, hook)) return null;
  const beats = new HookBeats({ analysis, hook });
  const [from, to] = [beats.at(0), beats.at(4)];
  const heardDb = trimDbFor(analysis, hook) + energyDb(mix, from, to, kick(true));
  // The singer of the hook's line comes in this long before it (a line that starts over a beat before is another's end).
  const line = lines?.find(([a, b]) => a < from && b > from + 0.3);
  const before = line ? from - line[0] : 0;
  const near = before > 0.03 && before < (TRIO.pickupBeats * 60) / analysis.tempo.bpm;
  const way = near ? before + 0.04 : 0;
  const heard = way > 0 && energyDb(mix, from - way, from, steps) > energyDb(mix, from, to, steps) + TRIO.pickupFloorDb;
  const pickupSec = heard ? way : 0;
  const bpm = hookBpm(analysis, hook);
  const bar = analysis.tempo.beatsPerBar;
  const groove = lands ? fullestBar(beats, bar, drums) : 0;
  return {
    song: { songId: analysis.songId, analysis, hook, bpm, heardDb, pickupSec, lines, groove, breath: lands ? breathStart(beats, breathBeats(bpm, pickupSec), groove, bar, drums) : 0 },
    mix, drums, scale,
  };
}

/** The beat where the `n` beats of drums that lead into the landing start: the song's own before its hook, or, when they are
 * quiet or uneven there, the last ones of its groove's bar. */
function breathStart(beats: HookBeats, n: number, groove: number, bar: number, drums: Piece): number {
  const full = energyDb(drums, beats.at(groove), beats.at(groove + bar), flat);
  const beat = (beats.at(groove + bar) - beats.at(groove)) / bar;
  const own = Array.from({ length: n }, (_, k) => [beats.at(k - n), beats.at(k - n + 1)] as const);
  const plays = own.every(([x, y]) => x >= drums.fromSec && Math.abs(y - x - beat) < 2 * TRIO.steady * beat && energyDb(drums, x, y, flat) > full + TRIO.breathDrumsDb);
  return plays ? -n : groove + bar - n;
}

/** The beat where the hook's fullest bar of drums starts, of the ones decoded. */
function fullestBar(beats: HookBeats, bar: number, drums: Piece): number {
  const until = drums.fromSec + drums.buffer.duration;
  const even = beats.at(bar) - beats.at(0);
  let best = 0;
  let loudest = -Infinity;
  for (let b = 0; b < 6 && beats.at((b + 1) * bar) <= until; b++) {
    const [x, y] = [beats.at(b * bar), beats.at((b + 1) * bar)];
    if (Math.abs(y - x - even) > TRIO.steady * even) continue;
    const full = energyDb(drums, x, y, flat) + 0.5 * energyDb(drums, x, y, kick(false));
    if (full > loudest + (b ? 0.5 : 0)) [best, loudest] = [b, full];
  }
  return best * bar;
}
