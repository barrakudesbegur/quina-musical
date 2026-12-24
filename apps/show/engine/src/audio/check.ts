// A Check's sound, paced by the presenters (D107; show.ts CheckRevealEffect, CheckDuckEffect): each revealed song plays
// from its best hook's pickup until the next reveal, a step back or the Check's end; at its end it starts again, a
// Repeat as a song left playing has anywhere else (Q7, plan/repeat.ts). A ✓ (landed) plays as it is; a ✗ (not landed)
// the same, at the same level, until FLOW.check.missBreakAfterSec in, when its tape breaks (audio/fx/broken-tape.ts) and
// stays broken, its Repeat included. In a standing Check, where not landing is the point, a song
// that hasn't landed is a short knock instead. Some answers are held back by a suspense first (synth/check-suspense.ts,
// plan/check-suspense.ts), the song before sinking under it. Each sounds at the time the machine set for its press, and
// a press cuts the sound before it. Everything else (the songs, Hold music, the Celebration's music) is ducked far down
// from the first reveal until the cue, or a step back to none.
//
// A reveal starts at once on the song's snippet (tools/prep/snippets.py cuts 3 s from that pickup, /snippets/<id>.flac,
// its loudness trim and pickup in data/snippets/index.json), while the full song is fetched and decoded on the side (its
// own small window, so the round's decoded songs stay where they are). As soon as the song is decoded the snippet hands
// over to it, sample-aligned at the same level, so the switch can't be heard. Until then, or when the song can't be
// loaded, the snippet itself loops back to its start, so a reveal is never silent.
import { BREATH_SEC, checkSuspense, suspenseDrums, type SuspenseSound } from './synth/check-suspense.ts';
import { FILTER_RING_SEC, quietFilter } from './quiet-filter.ts';
import { brokenTape, type BrokenTape, type BrokenTapeOptions } from './fx/broken-tape.ts';
import { stillKnock } from './synth/still.ts';
import { atFrame, entryOffset, equalPowerCurves, handoverAt, passAt, pickupLoop, repeatLoop, resumePass, snippetStartSec, songSecAt, type CheckLoop, type VoiceClock } from '../plan/checksong.ts';
import { REPEAT } from '../config.ts';
import { bufferFrames, readFrames } from '../frames.ts';
import { bestHook } from '../plan/hooks.ts';
import { repeatSeam, songReference, soundBounds, type SoundBounds } from '../plan/repeat.ts';
import { deckBeat, type BeatGrid } from '../plan/beat.ts';
import type { AudioGraph } from './graph.ts';
import type { DecodedSong } from './loader.ts';
import type { TimedStep } from '../game/check.ts';

/** data/snippets/index.json (tools/prep/snippets.py): the fields read here. */
interface SnippetIndexEntry {
  id: number;
  gainDb: number;
  hookId?: unknown;
  startSec?: unknown;
}

/** Where a song's snippet starts in the song: its hook's pickup. */
export interface SnippetPick {
  hookId: string | null;
  startSec: number;
}

const isRecord = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null;
const isEntry = (x: unknown): x is SnippetIndexEntry => isRecord(x) && Number.isInteger(x.id) && typeof x.gainDb === 'number' && Number.isFinite(x.gainDb);

/** The snippets, decoded on demand (a Bingo's Check needs 12; a few dozen stay decoded). */
export class SnippetStore {
  readonly ctx: BaseAudioContext;
  readonly gains = new Map<number, number>();
  readonly picks = new Map<number, SnippetPick>();
  readonly buffers = new Map<number, Promise<AudioBuffer | null>>();
  private index: Promise<void> | null = null;
  static readonly KEEP = 36;

  constructor(ctx: BaseAudioContext) {
    this.ctx = ctx;
  }

  /** The loudness trims and pickups. Never rejects: without the index every snippet plays untrimmed. */
  loadIndex(): Promise<void> {
    this.index ??= (async () => {
      try {
        const response = await fetch('/data/snippets/index.json', { cache: 'no-store' });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const json: unknown = await response.json();
        const songs: unknown[] = isRecord(json) && Array.isArray(json.songs) ? json.songs : [];
        for (const s of songs) {
          if (!isEntry(s)) continue;
          this.gains.set(s.id, s.gainDb);
          if (typeof s.startSec === 'number' && Number.isFinite(s.startSec) && s.startSec >= 0) {
            this.picks.set(s.id, { hookId: typeof s.hookId === 'string' ? s.hookId : null, startSec: s.startSec });
          }
        }
      } catch (error) {
        console.warn('snippets index (run `npm run prep -- --steps snippets`)', error);
      }
    })();
    return this.index;
  }

  /** The decoded snippet, or null when the song has none. */
  get(songId: number): Promise<AudioBuffer | null> {
    let entry = this.buffers.get(songId);
    if (!entry) {
      entry = fetch(`/snippets/${songId}.flac`)
        .then(async (r) => (r.ok ? this.ctx.decodeAudioData(await r.arrayBuffer()) : null))
        .catch((error: unknown) => {
          console.warn('snippet', songId, error);
          return null;
        });
      this.buffers.set(songId, entry);
      // Oldest first: forget the oldest beyond KEEP.
      for (const id of [...this.buffers.keys()].slice(0, Math.max(0, this.buffers.size - SnippetStore.KEEP))) this.buffers.delete(id);
    }
    return entry;
  }
}

/** Where a Check's full songs come from (main.ts): one the round has decoded already, else the Check's own window. */
export interface CheckSongSource {
  /** The song when it is decoded already, else null. */
  get(songId: number): DecodedSong | null;
  /** The decoded song, decoding it if needed. */
  ensure(songId: number): Promise<DecodedSong>;
  /** Keep only these in the Check's own window (the round's songs are never touched). */
  retain(songIds: readonly number[]): void;
}

/** FLOW.check: the levels and timings read here. */
export interface CheckTuning {
  duckDb: number;
  duckFadeSec: number;
  snippetDb: number;
  missBreakAfterSec: number;
  brokenTape: Omit<BrokenTapeOptions, 'breakAt'>;
  stillDb: number;
  cutFadeSec: number;
  endFadeSec: number;
  handoverSec: number;
  handoverLeadSec: number;
  pickupXfadeSec: number;
  loopAheadSec: number;
  snippetTailSec: number;
  lateMinAheadSec: number;
  suspense: { sinkSec: number; sinkDb: number; sinkHz: number; lateFadeSec: number };
}

/** One pass of the snippet or the song on the audio clock: it jumps back to the pickup at `outAt`. */
interface Voice extends VoiceClock {
  kind: 'snippet' | 'song';
  source: AudioBufferSourceNode;
  gain: GainNode;
  loop: CheckLoop;
  outAt: number;
  /** From here on the voice is at its level, its fade-in over (a handover's ramps may start). */
  fullAt: number;
}

/** A ✓ or ✗ reveal's song: what it can play, and the pass sounding. */
interface SongSound {
  songId: number;
  at: number;
  out: GainNode;
  /** Its passes (a ✗'s through its tape), before the reveal's own gain: what a suspense takes under water. */
  mix: GainNode;
  /** Where its passes play into: `mix`, or a ✗'s broken tape before it. */
  input: AudioNode;
  /** A ✗'s broken tape, and when it breaks (audio clock). */
  tape: { fx: BrokenTape; breakAt: number } | null;
  level: number;
  pick: SnippetPick | null;
  snippet: { buffer: AudioBuffer; loop: CheckLoop } | null;
  song: { buffer: AudioBuffer; loop: CheckLoop } | null;
  /** The pass sounding, or the next one once it is scheduled; `prev`, the one before it (it plays up to its jump). */
  voice: Voice | null;
  prev: Voice | null;
  /** The snippet's exact start in the song (snippetStartSec), found at the handover. */
  originSec: number | null;
  sources: Set<AudioBufferSourceNode>;
}

/** A ✓ or ✗ reveal's song as Pausa saved it (D128): what it can play, and the pass and buffer second it was at (null: it
 * had not started yet). */
interface SuspendedSong {
  songId: number;
  /** A ✗: how long until its tape breaks (≤ 0: broken already); null for a ✓. */
  breakInSec: number | null;
  level: number;
  pick: SnippetPick | null;
  originSec: number | null;
  snippet: SongSound['snippet'];
  song: SongSound['song'];
  at: { kind: Voice['kind']; offsetSec: number } | null;
}

/** What a ✓ or ✗ reveal is playing now, for the debug view and the audio checks. */
export interface CheckPlaying {
  songId: number;
  kind: 'snippet' | 'song';
  /** The song second playing (the snippet's in song seconds too). */
  songSec: number;
  /** Where this pass jumps back to the pickup (context time). */
  outAt: number;
}

/** Plays one Check's reveals; a new reveal cuts the one before, and cancel() stops them all. */
export class CheckPlayer {
  readonly graph: AudioGraph;
  readonly snippets: SnippetStore;
  readonly songs: CheckSongSource;
  readonly tuning: CheckTuning;
  /** The reveal sounding now: its own gain, so the next press can cut it. */
  private out: GainNode | null = null;
  private sound: SongSound | null = null;
  /** The suspense sounding now, over the song it took under water. */
  private suspense: { sound: SuspenseSound; sunk: { song: SongSound; out: GainNode } | null } | null = null;
  /** The reveal's song Pausa saved, until Pausa ends (resume), or the Check does (cancel). */
  private suspended: SuspendedSong | null = null;
  /** Where each decoded song's sound starts and dies (its Repeat's seam), measured once. */
  private bounds = new WeakMap<AudioBuffer, SoundBounds>();
  claimId: string | null = null;

  constructor(graph: AudioGraph, snippets: SnippetStore, songs: CheckSongSource, tuning: CheckTuning) {
    this.graph = graph;
    this.snippets = snippets;
    this.songs = songs;
    this.tuning = tuning;
    // Drawn now: the first suspense starts 80 ms after its press.
    suspenseDrums(graph.ctx);
  }

  /** The music under the Check goes far down (from the first reveal), or comes back up: then the revealed song gives
   * way (a step back to none, the Check's end). Over `fadeSec` (a track with its own fanfare starting on the cue comes
   * up at once, F77), from `at` (now). */
  duck(on: boolean, fadeSec = this.tuning.duckFadeSec, keepRoundDown = false, at = this.graph.ctx.currentTime): void {
    // At a verdict the new track comes through hold, but the outgoing deck may still run for several seconds.
    // Keep it down until washOut transfers this attenuation to its own fader.
    this.graph.glide(this.graph.checkDuck.music.gain, on || keepRoundDown ? this.tuning.duckDb : 0, fadeSec, at);
    this.graph.glide(this.graph.checkDuck.hold.gain, on ? this.tuning.duckDb : 0, fadeSec, at);
    if (!on) this.stopSounds(this.graph.ctx.currentTime, this.tuning.endFadeSec);
  }

  /** The Check's own Parlem: its sounds glide to `db`, from `at` on; until then they stay where they are now. */
  talk(db: number, seconds: number, at?: number): void {
    const { gain } = this.graph.checkBus;
    if (at != null) this.graph.glide(gain, 20 * Math.log10(Math.max(1e-4, gain.value)), 0.01);
    this.graph.glide(gain, db, seconds, at);
  }

  /** A suspense and its answer are separate effects on the same lane. Never schedule a hook in advance of the
   * answer: the presenters can resolve early, pause, or discard the card during the suspense. */
  reveal(claimId: string, step: TimedStep, nextSongId: number | null = null): void {
    const { ctx } = this.graph;
    const previous = this.sound ?? this.suspense?.sunk?.song;
    this.suspended = null;
    this.claimId = claimId;
    if (step.suspense) return this.holdBack(step, step.suspense);
    this.stopSounds(Math.max(ctx.currentTime, step.at - 0.02), this.tuning.cutFadeSec);
    const out = this.output();
    if (step.sound === 'still') return stillKnock(ctx, out, { t0: step.at, levelDb: this.tuning.stillDb });
    // Keep the previous hook for a step back, the current one and the next.
    this.songs.retain([previous?.songId, step.songId, nextSongId].filter((id) => id != null));
    // A landed song disqualifies a standing card, but it really did play. Only an unplayed song breaks.
    const breakAt = step.sound === 'miss' && !step.landed ? step.at + this.tuning.missBreakAfterSec : null;
    this.playSong(out, step, nextSongId, breakAt);
  }

  private output(): GainNode {
    const out = this.graph.ctx.createGain();
    out.connect(this.graph.checkBus);
    this.out = out;
    return out;
  }

  /** The suspense from `transitionAt` to `at`, over the revealed song playing until then, taken under water. Resumed
   * after Pausa, it comes in where it would be. */
  private holdBack(step: TimedStep, heartbeats: readonly number[]): void {
    const { ctx } = this.graph;
    const now = ctx.currentTime;
    const start = step.transitionAt ?? step.at;
    if (!this.sound) this.stopSounds(Math.max(now, start - 0.02), this.tuning.cutFadeSec);
    const [song, was] = [this.sound, this.out];
    this.sound = null;
    const out = this.output();
    if (start < now) {
      out.gain.setValueAtTime(0, now);
      out.gain.linearRampToValueAtTime(1, now + this.tuning.suspense.lateFadeSec);
    }
    const sunk = song && was ? { song, out: was } : null;
    if (sunk) this.sink(sunk, out, start, step.at);
    this.suspense = { sound: checkSuspense(ctx, out, { start, end: step.at, heartbeats }), sunk };
    if (step.sound === 'still') return;
    this.songs.retain([song?.songId, step.songId].filter((id) => id != null));
    void this.snippets.loadIndex();
    void this.snippets.get(step.songId);
    void this.songs.ensure(step.songId).catch(() => undefined);
  }

  /** The song goes dark and low, but stays: the heart beats in its time. It keeps the level Parlem left it at, while the
   * Check's bus comes back up for the suspense at `start`. */
  private sink({ song, out: was }: { song: SongSound; out: GainNode }, into: GainNode, start: number, end: number): void {
    const { ctx, checkBus } = this.graph;
    const { sinkSec, sinkDb, sinkHz } = this.tuning.suspense;
    const heard = checkBus.gain.value;
    const low = Math.min(heard, 10 ** (sinkDb / 20));
    const water = ctx.createBiquadFilter();
    water.type = 'lowpass';
    water.Q.value = 0.9;
    water.frequency.setValueAtTime(18_000, start);
    water.frequency.exponentialRampToValueAtTime(sinkHz, start + sinkSec);
    quietFilter(water, end + FILTER_RING_SEC);
    const under = ctx.createGain();
    under.gain.value = 0;
    under.gain.setValueAtTime(0, start);
    under.gain.linearRampToValueAtTime(heard, start + 0.01);
    under.gain.linearRampToValueAtTime(low, start + sinkSec);
    under.gain.setValueAtTime(low, end - BREATH_SEC - 0.1);
    under.gain.linearRampToValueAtTime(0, end - BREATH_SEC);
    song.mix.connect(water).connect(under).connect(into);
    was.gain.setValueAtTime(1, start);
    was.gain.linearRampToValueAtTime(0, start + 0.01);
  }

  /** What the ✓ or ✗ reveal plays now, or null. */
  playing(): CheckPlaying | null {
    const voice = this.sound?.voice;
    if (!this.sound || !voice) return null;
    return { songId: this.sound.songId, kind: voice.kind, songSec: songSecAt(voice, Math.max(voice.at, this.graph.ctx.currentTime)), outAt: voice.outAt };
  }

  /** The grid of the revealed song playing (plan/beat.ts); null while its full song isn't decoded. */
  beat(now: number): BeatGrid | null {
    const { sound } = this;
    const analysis = sound?.voice && this.songs.get(sound.songId)?.analysis;
    if (!analysis) return null;
    return deckBeat(analysis, { startCtx: sound.voice!.at, offset: songSecAt(sound.voice!, sound.voice!.at) }, null, now);
  }

  /** The runtime's tick: the next pass is scheduled ahead of its jump, and a snippet waiting for its song hands over. */
  tick(): void {
    const sound = this.sound;
    const voice = sound?.voice;
    if (!sound || !voice) return;
    if (voice.kind === 'snippet' && sound.song) this.handover(sound, voice, sound.song);
    const current = sound.voice;
    if (current && this.graph.ctx.currentTime >= current.outAt - this.tuning.loopAheadSec) this.nextPass(sound, current);
  }

  /** A ✗'s broken tape in front of `out`, breaking at `breakAt`; none for a ✓ (null). */
  private tape(out: GainNode, breakAt: number | null): Pick<SongSound, 'input' | 'mix' | 'tape'> {
    const mix = this.graph.ctx.createGain();
    mix.connect(out);
    if (breakAt == null) return { input: mix, mix, tape: null };
    const fx = brokenTape(this.graph.ctx, mix, { ...this.tuning.brokenTape, breakAt });
    return { input: fx.input, mix, tape: { fx, breakAt } };
  }

  private playSong(out: GainNode, step: TimedStep, nextSongId: number | null, breakAt: number | null): void {
    const { songId, at } = step;
    const sound: SongSound = { songId, at, out, ...this.tape(out, breakAt), level: 0, pick: null, snippet: null, song: null, voice: null, prev: null, originSec: null, sources: new Set() };
    this.sound = sound;
    const decoded = this.attach(sound);
    if (nextSongId != null && nextSongId !== songId) {
      void decoded
        .catch(() => undefined)
        .then(() => (this.sound === sound ? this.songs.ensure(nextSongId) : undefined))
        .catch((error: unknown) => console.warn('check: prefetch', nextSongId, error));
    }
  }

  /** The snippet and the song for `sound`, each as it arrives (the first one starts it; the song takes over from the
   * snippet). What it has already is kept. */
  private attach(sound: SongSound): Promise<DecodedSong> {
    const { songId } = sound;
    const live = () => this.sound === sound;
    const index = this.snippets.loadIndex().then(() => {
      sound.pick = this.snippets.picks.get(songId) ?? null;
      sound.level = 10 ** (((this.snippets.gains.get(songId) ?? 0) + this.tuning.snippetDb) / 20);
    });
    void Promise.all([this.snippets.get(songId), index]).then(([buffer]) => {
      if (!buffer || !live() || sound.snippet) return;
      const loop = pickupLoop({ startSec: 0, endSec: buffer.duration - this.tuning.snippetTailSec, xfadeSec: this.tuning.pickupXfadeSec });
      sound.snippet = { buffer, loop };
      // The song got here first (it was decoded already): it plays, the snippet is not needed.
      if (!sound.voice) this.begin(sound, 'snippet');
    });
    const decoded = this.songs.ensure(songId);
    void Promise.all([decoded, index])
      .then(([song]) => {
        if (!live() || sound.song) return;
        sound.song = { buffer: song.buffer, loop: this.songLoop(sound, song) };
        if (!sound.voice) this.begin(sound, 'song');
        else if (sound.voice.kind === 'snippet') this.handover(sound, sound.voice, sound.song);
      })
      .catch((error: unknown) => console.warn('check: the full song is not available, its snippet loops', songId, error));
    return decoded;
  }

  /** The song's Repeat: from the snippet's pickup (else its best hook's) to its cut, then from its first sound. */
  private songLoop(sound: SongSound, { buffer, analysis }: DecodedSong): CheckLoop {
    const hook = analysis.hooks.find((h) => h.valid && h.id === sound.pick?.hookId) ?? bestHook(analysis);
    const startSec = sound.pick?.startSec ?? (hook ? Math.max(0, hook.downbeatSec - (hook.pickupSec || 0)) : 0);
    let bounds = this.bounds.get(buffer);
    if (!bounds) {
      bounds = soundBounds(bufferFrames(buffer), buffer.sampleRate, songReference(analysis, REPEAT), REPEAT);
      this.bounds.set(buffer, bounds);
    }
    return repeatLoop(startSec, repeatSeam(buffer.duration, bounds, REPEAT.xfadeSec));
  }

  /** The reveal's first pass: at `at` (or as soon as it can, as far in as the reveal is old), fading in over 10 ms. */
  private begin(sound: SongSound, kind: Voice['kind']): void {
    const { ctx } = this.graph;
    const material = kind === 'song' ? sound.song : sound.snippet;
    if (!material) return;
    const start = atFrame(Math.max(sound.at, ctx.currentTime + 0.01), ctx.sampleRate);
    const offsetSec = entryOffset(material.loop, start - sound.at, this.tuning.lateMinAheadSec);
    const voice = this.voice(sound, kind, start, offsetSec);
    voice.gain.gain.setValueAtTime(0, start);
    voice.gain.gain.linearRampToValueAtTime(sound.level, start + 0.01);
    voice.fullAt = this.after(start + 0.01);
    sound.voice = voice;
  }

  /** The snippet hands over to the song at the same song second, sample-aligned: a linear crossfade (both play the
   * same samples, so their gains add up to one). Too late in this pass (or no pickup known to align on): the next pass
   * is the song's. */
  private handover(sound: SongSound, snippet: Voice, song: NonNullable<SongSound['song']>): void {
    const { ctx } = this.graph;
    const t = this.tuning;
    if (!sound.pick || !sound.snippet) return;
    const at = handoverAt({ now: ctx.currentTime, voiceAt: snippet.fullAt, outAt: snippet.outAt - snippet.loop.xfadeSec, leadSec: t.handoverLeadSec, xfadeSec: t.handoverSec, sampleRate: ctx.sampleRate });
    if (at == null) return;
    sound.originSec ??= snippetStartSec(firstChannel(sound.snippet.buffer), bufferFrames(song.buffer), ctx.sampleRate, sound.pick.startSec);
    const offsetSec = songSecAt({ ...snippet, originSec: sound.originSec }, at);
    if (offsetSec + t.lateMinAheadSec > song.loop.outSec) return;
    const voice = this.voice(sound, 'song', at, offsetSec);
    voice.gain.gain.setValueAtTime(0, at);
    voice.gain.gain.linearRampToValueAtTime(sound.level, at + t.handoverSec);
    voice.fullAt = this.after(at + t.handoverSec);
    snippet.gain.gain.setValueAtTime(sound.level, at);
    snippet.gain.gain.linearRampToValueAtTime(0, at + t.handoverSec);
    snippet.source.stop(at + t.handoverSec + 0.01);
    sound.prev = snippet;
    sound.voice = voice;
  }

  /** The next pass at the seam: the song's when it is decoded (from its first sound, or from its pickup after the
   * snippet), else the snippet's again. It starts as the outgoing pass's last crossfade does, fading in over it, equal
   * power: never a silence between them. */
  private nextPass(sound: SongSound, voice: Voice): void {
    const kind = sound.song ? 'song' : 'snippet';
    const material = sound.song ?? sound.snippet;
    if (!material) return;
    const fromSec = kind === voice.kind ? material.loop.fromSec : material.loop.startSec;
    const jump = voice.outAt;
    const x = voice.loop.xfadeSec;
    const t0 = jump - x;
    const next = this.voice(sound, kind, t0, fromSec);
    const curves = equalPowerCurves(sound.level, 64);
    next.gain.gain.setValueAtTime(0, t0);
    next.gain.gain.setValueCurveAtTime(curves.in, t0, x);
    next.fullAt = this.after(jump);
    voice.gain.gain.setValueAtTime(sound.level, t0);
    voice.gain.gain.setValueCurveAtTime(curves.out, t0, x);
    voice.source.stop(jump + 0.01);
    sound.prev = voice;
    sound.voice = next;
  }

  /** A frame past `t`: the next automation on a gain never lands on the end of the one before. */
  private after(t: number): number {
    return atFrame(t, this.graph.ctx.sampleRate) + 2 / this.graph.ctx.sampleRate;
  }

  /** A pass of the snippet or the song from `offsetSec` (in its buffer) at `at`, into the reveal's gain. */
  private voice(sound: SongSound, kind: Voice['kind'], at: number, offsetSec: number): Voice {
    const { ctx } = this.graph;
    const material = kind === 'song' ? sound.song! : sound.snippet!;
    const source = ctx.createBufferSource();
    source.buffer = material.buffer;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    source.connect(gain).connect(sound.input);
    source.start(at, offsetSec);
    sound.sources.add(source);
    source.onended = () => {
      sound.sources.delete(source);
      source.disconnect();
      gain.disconnect();
    };
    const originSec = kind === 'song' ? 0 : (sound.pick?.startSec ?? 0);
    return { kind, source, gain, loop: material.loop, at, offsetSec, originSec, outAt: at + (material.loop.outSec - offsetSec), fullAt: at };
  }

  /** The reveal sounding now fades out from `at` over `fadeSec`. */
  private stopSounds(at: number, fadeSec: number): void {
    const out = this.out;
    const suspense = this.suspense;
    const sound = this.sound ?? suspense?.sunk?.song;
    this.out = null;
    this.sound = null;
    this.suspense = null;
    if (!out) return;
    // A long song fade on Pause or Cancel could let another scheduled thump through.
    if (suspense) fadeSec = Math.min(fadeSec, this.tuning.cutFadeSec);
    suspense?.sound.stop(at + fadeSec + 0.02);
    out.gain.cancelScheduledValues(at);
    out.gain.setValueAtTime(out.gain.value, at);
    out.gain.linearRampToValueAtTime(0, at + fadeSec);
    for (const s of sound?.sources ?? []) {
      try {
        s.stop(at + fadeSec + 0.02);
      } catch {}
    }
    sound?.tape?.fx.stop(at + fadeSec + 0.02);
    setTimeout(() => {
      out.disconnect();
      suspense?.sunk?.out.disconnect();
    }, (Math.max(0, at - this.graph.ctx.currentTime) + fadeSec) * 1000 + 400);
  }

  /**
   * Pausa (D128): the reveal's song fades out from `at` and is saved where it is (its pass, its loop, a ✗'s break), to
   * resume with the rest of the playback; a knock fades out with it. Preserve the deck's attenuation while it
   * fades and resumes. Pausa's own set bypasses both gains.
   */
  suspend({ at = this.graph.ctx.currentTime, fadeSec }: { at?: number; fadeSec: number }): void {
    const t = Math.max(at, this.graph.ctx.currentTime);
    const sound = this.sound;
    this.suspended = null;
    if (sound) {
      const playing = sound.voice ? passAt(sound.voice, sound.prev, t) : null;
      const { songId, level, pick, originSec, snippet, song } = sound;
      const breakInSec = sound.tape ? sound.tape.breakAt - t : null;
      this.suspended = { songId, breakInSec, level, pick, originSec, snippet, song, at: playing && { kind: playing.pass.kind, offsetSec: playing.offsetSec } };
    }
    this.graph.glide(this.graph.checkDuck.hold.gain, 0, this.tuning.duckFadeSec);
    this.stopSounds(t, fadeSec);
  }

  /** Pausa ends (D135): the saved song plays on from where it was at `at`, fading in over `fadeSec`; then as before
   * (its loop, and the song taking over from a snippet). Nothing when nothing was saved, or the Check ended meanwhile. */
  resume({ at, fadeSec }: { at: number; fadeSec: number }): void {
    const saved = this.suspended;
    this.suspended = null;
    if (!saved) return;
    const { ctx } = this.graph;
    const out = ctx.createGain();
    out.connect(this.graph.checkBus);
    this.out = out;
    const start = atFrame(Math.max(at, ctx.currentTime + 0.01), ctx.sampleRate);
    const { songId, level, pick, originSec, snippet, song } = saved;
    // A ✗ broken already comes back broken; one not broken yet breaks as much later as it had left.
    const breakAt = saved.breakInSec == null ? null : saved.breakInSec <= 0 ? -Infinity : start + saved.breakInSec;
    const sound: SongSound = { songId, at: start, out, ...this.tape(out, breakAt), level, pick, snippet, song, voice: null, prev: null, originSec, sources: new Set() };
    this.sound = sound;
    let was = saved.at;
    // The song decoded meanwhile (during Pausa): a snippet comes back as the song, at the same song second.
    const decoded = !sound.song ? this.songs.get(songId) : null;
    if (decoded) sound.song = { buffer: decoded.buffer, loop: this.songLoop(sound, decoded) };
    if (was?.kind === 'snippet' && sound.song && sound.snippet && pick) {
      sound.originSec ??= snippetStartSec(firstChannel(sound.snippet.buffer), bufferFrames(sound.song.buffer), ctx.sampleRate, pick.startSec);
      was = { kind: 'song', offsetSec: sound.originSec + was.offsetSec };
    }
    const material = was && (was.kind === 'song' ? sound.song : sound.snippet);
    if (was && material) {
      const pass = resumePass(material.loop, was.offsetSec, fadeSec);
      const voice = this.voice(sound, was.kind, start, pass.offsetSec);
      voice.gain.gain.setValueAtTime(0, start);
      voice.gain.gain.linearRampToValueAtTime(level, start + pass.fadeSec);
      voice.fullAt = this.after(start + pass.fadeSec);
      sound.voice = voice;
    }
    void this.attach(sound).catch(() => undefined);
  }

  /** Pausa ended with nothing saved coming back (Next, Panic, the end of the Game): the saved song is let go. */
  dropSuspended(): void {
    this.suspended = null;
  }

  /** Stop the Check's sounds and bring everything else back up; the Check's own decoded songs are let go, and so is a
   * song Pausa saved (the Check ended during Pausa: a discard, Panic). */
  cancel(keepRoundDown = false): void {
    this.suspended = null;
    this.duck(false, this.tuning.duckFadeSec, keepRoundDown);
    this.songs.retain([]);
    this.claimId = null;
  }
}

/** A snippet's first channel (3 s), copied out: never a getChannelData of a buffer a source plays (frames.ts). */
function firstChannel(buffer: AudioBuffer): Float32Array {
  return readFrames(buffer, 0, buffer.length).channels[0] ?? new Float32Array(0);
}
