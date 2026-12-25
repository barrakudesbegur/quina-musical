// The looping tracks of data/media/hold: the fail songs after a failed Check (D366: only then), the victory track
// of a Celebration, and a round's intro. Nothing else: a show that would go silent comes into Pausa instead (D366).
//
// The user's tracks go in data/media/hold/ (gitignored). tools/prep/hold.py decodes them to
// cache/hold/<name>.flac (served at /holdaudio/) and finds its loops (data/hold/<name>.json): game music plays the
// composer's loop; a track the user marked `"repeat": true` plays whole, a Repeat (Q10, the user's (a) of 3 Dec: the
// fail songs that aren't game music).
// Moods come from the folder: hold/ is fail music (category "error"), celebration/ is victory music, intro/ the
// rounds' intro. A mood with no track plays nothing (never another mood's). Each start picks one of the mood's tracks at
// random, never the one heard last (F72); the machine asks for that pick first where it decides the fanfare with it
// (F77: a track with its own fanfare at its start, `fanfare: false`, takes the app's fanfare's place). Each loop plays
// at its trim (`gainToTargetDb`; a Repeat's, the whole track's `whole`), which brings what the room hears first to the
// songs' loudness, at its mood's level: the fail songs as loud as the songs (HOLD.holdMusicLevelDb).
// A composer's loop starts and ends inside the track, on its checked seam; a Repeat is cut once its ending gets quiet and
// starts again at its first sound, over the Repeat's crossfade (plan/repeat.ts). Hold music is never a pool song, so
// players can't mistake it for one.
// The intros have a track each (@quina/protocol intro-music.ts, the index's `introMusic`): intro() plays the moment's own,
// and hands one intro's track over to the next's on a downbeat (INTRO.handover). They are many, so only the one playing
// and the next intro's stay decoded.
import { introMusicOf, NO_INTRO_MUSIC, pickIntroTrack, type IntroMoment, type IntroMusic } from '@quina/protocol';
import { isRecord } from './loader.ts';
import { bufferFrames, readFrames } from '../frames.ts';
import { HOLD, INTRO, REPEAT } from '../config.ts';
import { bakeRepeat, firstSoundSec, repeatSeam, soundBounds } from '../plan/repeat.ts';
import { secureRandom } from '../rng.ts';
import { loopGrid, type OutgoingMusic } from '../interval/plan.ts';
import type { AudioGraph } from './graph.ts';
import { quietFilter } from './quiet-filter.ts';
import { leaveWith, type Leaving } from './leave.ts';
import type { Handoff } from './interval.ts';

/** Moods come from the folder: hold/ is fail music ('error'), celebration/ is victory music. `intro`: a round's intro
 * track (D129), played by this player too: one looping bed at a time. */
export type HoldMusicMood = 'error' | 'celebration' | 'intro';

/**
 * One loop in data/hold/<name>.json (tools/prep/hold.py), the fields read here: whole bars ('bars') or the
 * composer's loop body ('body') between two samples of the decoded track. `preferred` marks the loop to play;
 * `afterIntro`, that it starts after the track's intro; `gainToTargetDb` trims what the room hears of it first (its
 * first half-minute as it plays here, the intro first when it plays with it) to the songs' loudness.
 */
interface HoldLoopMeta {
  startSample: number;
  endSample: number;
  kind?: 'body' | 'bars' | null;
  preferred?: boolean | null;
  afterIntro?: boolean | null;
  gainToTargetDb?: number | null;
  bpm?: number | null;
  /** Whole bars between the loop points, and their beats: the loop's grid (an Interval handover's downbeats).
   * Read only when they are whole numbers; a loop without them still plays. */
  bars?: unknown;
  beatsPerBar?: unknown;
}

const isCount = (x: unknown): x is number => typeof x === 'number' && Number.isInteger(x) && x >= 1;

function isHoldLoopMeta(l: unknown): l is HoldLoopMeta {
  if (!isRecord(l)) return false;
  const { startSample, endSample, kind, preferred, afterIntro, gainToTargetDb, bpm } = l;
  return typeof startSample === 'number' && Number.isInteger(startSample) && typeof endSample === 'number' && endSample > startSample &&
    (kind == null || kind === 'body' || kind === 'bars') && (preferred == null || typeof preferred === 'boolean') &&
    (afterIntro == null || typeof afterIntro === 'boolean') && (gainToTargetDb == null || typeof gainToTargetDb === 'number') &&
    (bpm == null || typeof bpm === 'number');
}

/**
 * A loop of a track. load() cuts `buffer` out of the decoded track: from the loop start (or from the top when
 * it keeps the intro, `withIntro`) to the loop end; it loops from `loopStartSec` to its end. A Repeat ('whole': the
 * whole track, from its first sample to its last) is cut at its seam instead, the seam's crossfade baked in.
 */
interface TrackLoop {
  startSample: number;
  endSample: number;
  gainDb: number;
  bpm: number | null | undefined;
  kind: 'body' | 'bars' | 'whole';
  withIntro: boolean;
  bars: number | null;
  beatsPerBar: number;
  buffer?: AudioBuffer;
  loopStartSec?: number;
  /** Where `buffer`'s first sound is: a handover onto a downbeat starts it there (0 for a loop that starts at its loop). */
  soundSec?: number;
}

/** One of the user's tracks; `loading` is its decode in flight. */
interface FileTrack {
  title: string;
  name: string;
  /** What the screens name it by (F23, the victory track): its tags' title and artist (tools/prep/hold.py), and its cover
   *  on the relay, or null. */
  label: HoldTrackLabel;
  mood: HoldMusicMood;
  /** It plays after the app's fanfare (F77): false when it has its own at its start (data/hold/<name>.json `fanfare`,
   *  from the user's data/media/<folder>/<name>.json; tools/prep/hold.py), so the app's doesn't play and it starts in its
   *  place. */
  fanfare: boolean;
  preferred: 0 | 1;
  loops: TrackLoop[];
  next: number;
  loading?: Promise<FileTrack> | null;
}

export type HoldTrack = FileTrack;

/** A track as the screens name it (the state's Celebration `track`). */
export interface HoldTrackLabel {
  title: string | null;
  artist: string | null;
  cover: string | null;
}

/** The loop playing now, of `mood`, a loop of `track`. */
interface HoldVoice {
  track: HoldTrack;
  source: AudioBufferSourceNode;
  gain: GainNode;
  lpf: BiquadFilterNode;
  title: string;
  trackGain: number;
  levelDb: number;
  mood: HoldMusicMood;
  /** The loop's downbeats on the audio clock (null without whole bars): the Interval hands over on one. */
  grid: OutgoingMusic | null;
  /** Where it is in its buffer at a time (Pausa saves it, D128): it started at `startAt` from `offsetSec`. */
  startAt: number;
  offsetSec: number;
  bars: number | null;
  beatsPerBar: number;
}

/** The voice an intro's handover sends away (handOver): it plays on until `at`, and its echo rings after it. */
interface LeavingVoice {
  voice: HoldVoice;
  at: number;
  /** Everything of it ends now, over `fadeSec` (a stop in the middle of the handover). */
  fade(t: number, fadeSec: number): void;
}

/** A voice Pausa took off (D128): it comes back from where it was. */
export interface SuspendedHold {
  track: HoldTrack;
  buffer: AudioBuffer;
  posSec: number;
  loopStartSec: number;
  loopEndSec: number;
  title: string;
  trackGain: number;
  levelDb: number;
  mood: HoldMusicMood;
  bars: number | null;
  beatsPerBar: number;
}

/** Where a looping source is in its buffer `elapsed` seconds after it started at `offsetSec`. */
export function loopPosition(offsetSec: number, elapsed: number, loopStartSec: number, loopEndSec: number): number {
  const pos = offsetSec + Math.max(0, elapsed);
  const span = loopEndSec - loopStartSec;
  if (pos < loopEndSec || span <= 0) return pos;
  return loopStartSec + ((pos - loopEndSec) % span);
}

export interface HoldMusicStart {
  /** A test may have moved on during a decode. */
  signal?: AbortSignal;
  at?: number;
  levelDb?: number;
  fadeSec?: number;
  mood: HoldMusicMood;
  /** This one of the mood's tracks, by name: the machine's pick (F77: it decided the fanfare with it, Env.holdPick).
   *  Absent, or when it doesn't load: a pick. */
  track?: string;
  /** Start at its loop, past the intro a composer's loop plays first (a track with its own fanfare has it there, F77):
   *  the victory track coming back after a cancelled Spin. A loop with no intro starts as usual. */
  skipIntro?: boolean;
}

// The other prepared tracks stay in the library. On the night, failure music
// always uses this one, even across consecutive failed claims.
export const CHECK_FAIL_TRACK = 'directed-by-robert-b-weide';

export class HoldMusic {
  graph: AudioGraph;
  ctx: BaseAudioContext;
  tracks: HoldTrack[];
  voice: HoldVoice | null;
  starting: Promise<void> | null;
  /**
   * Per mood, the track heard last: the next pick of that mood is another one when it has one (F72). A voice counts once
   * it has come in, as it leaves (heard()): one stopped before then (an Enrere or a Spin before the fail fanfare's end,
   * a pick Pausa dropped) was never heard, and the track heard before it is still the one not to repeat.
   */
  last: Map<HoldMusicMood, HoldTrack>;
  /** Uniform in [0, 1): secure on the night, seeded in tests. */
  readonly random: () => number;
  /** A track the room now hears (nameWhenHeard): its mood and how the screens name it. Once as it comes in (not at a
   *  loop's repeat), and again as Pausa brings it back. */
  onTrack: ((mood: HoldMusicMood, label: HoldTrackLabel) => void) | null = null;
  /** Which track each intro names (the prepared index's `introMusic`). */
  introMusic: IntroMusic = NO_INTRO_MUSIC;
  /** The track each intro got, so an intro gone back to, or whose music comes back, plays the same one. */
  private readonly introPicks = new Map<IntroMoment, string>();
  private leaving: LeavingVoice | null = null;

  private readonly failureTrack: string | null;

  constructor(graph: AudioGraph, random: () => number = secureRandom, failureTrack: string | null = null) {
    this.failureTrack = failureTrack;
    this.graph = graph;
    this.ctx = graph.ctx;
    this.tracks = []; // the user's tracks
    this.voice = null; // the loop playing now
    this.starting = null; // a start() still loading its track
    this.last = new Map();
    this.random = random;
  }

  // The user's tracks (data/media/hold, analysed by tools/prep/hold.py: the composer's loop, or a Repeat of the whole track).
  async prepare(): Promise<void> {
    try {
      // data/hold/index.json (tools/prep/hold.py) lists the analysed tracks by `name`.
      const index: unknown = await (await fetch('/data/hold/index.json', { cache: 'no-store' })).json();
      if (!isRecord(index)) throw new Error('data/hold/index.json: not an object');
      this.introMusic = introMusicOf(index);
      const files: unknown[] = Array.isArray(index.files) ? index.files : [];
      for (const file of files) {
        const name = isRecord(file) ? file.name : undefined;
        if (typeof name !== 'string') continue;
        // data/hold/<name>.json: `sampleRate` of the decoded track, `category` (its folder's mood) and `loops`.
        // One unreadable track must not cost the others, so each file is read on its own.
        let meta: unknown;
        try {
          meta = await (await fetch(`/data/hold/${encodeURIComponent(name)}.json`, { cache: 'no-store' })).json();
        } catch (error) {
          console.warn('hold music', name, error);
          continue;
        }
        if (!isRecord(meta)) continue;
        const loops = (Array.isArray(meta.loops) ? meta.loops : []).filter(isHoldLoopMeta);
        // A track marked `repeat` plays whole, a Repeat (Q10), at the whole track's loudness trim (`whole`).
        const repeat = meta.repeat === true && isRecord(meta.whole) && typeof meta.whole.gainToTargetDb === 'number' && isCount(meta.frames)
          ? { gainDb: meta.whole.gainToTargetDb, frames: meta.frames } : null;
        if ((!loops.length && !repeat) || meta.sampleRate !== this.ctx.sampleRate) continue;
        const { category } = meta;
        // The throw song (D138) isn't a loop: audio/throw.ts plays it. Only the three moods play here (D366).
        if (category !== 'error' && category !== 'celebration' && category !== 'intro') continue;
        if (category === 'error' && this.failureTrack !== null && name !== this.failureTrack) continue;
        // The composer's loop body (analysis `preferred`) plays first; bar loops are fallbacks.
        const ordered = [...loops].sort((a, b) => Number(Boolean(b.preferred)) - Number(Boolean(a.preferred)));
        const text = (x: unknown) => (typeof x === 'string' && x.trim() ? x.trim() : null);
        this.tracks.push({
          title: name,
          name,
          label: { title: text(meta.title), artist: text(meta.artist), cover: meta.cover === true ? `/holdcovers/${encodeURIComponent(name)}.jpg` : null },
          mood: category,
          fanfare: meta.fanfare !== false,
          preferred: repeat || ordered[0]?.preferred ? 1 : 0,
          loops: repeat
            ? [{ startSample: 0, endSample: repeat.frames, gainDb: repeat.gainDb, bpm: null, kind: 'whole', withIntro: true, bars: null, beatsPerBar: 4 }]
            : ordered.map((l) => ({ startSample: l.startSample, endSample: l.endSample, gainDb: l.gainToTargetDb ?? 0, bpm: l.bpm,
              kind: l.kind ?? 'bars', withIntro: Boolean(l.kind === 'body' && l.preferred && l.afterIntro !== false),
              bars: isCount(l.bars) ? l.bars : null, beatsPerBar: isCount(l.beatsPerBar) ? l.beatsPerBar : 4 })),
          next: 0,
        });
      }
    } catch (error) {
      console.warn('hold music index', error);
    }
    // Decode the tracks now, so a Hold never waits for a 7-minute file. Of the intros', the night's first two: a dozen
    // tracks at once would hold more than the rest of the show.
    for (const track of this.tracks) if (track.mood !== 'intro') this.load(track).catch((error) => console.warn('hold music', track.title, error));
    this.keepIntros('welcome');
  }

  get playing(): boolean {
    return Boolean(this.voice || this.starting);
  }

  get title(): string | null {
    return this.voice?.title ?? null;
  }

  // Decode a track once and keep only its loops (a 7-minute file would hold 165 MB as one buffer).
  load(track: HoldTrack): Promise<HoldTrack> {
    if (track.loops.every((l) => l.buffer)) return Promise.resolve(track);
    track.loading ??= this.decodeLoops(track).catch((error: unknown) => {
      track.loading = null;
      throw error;
    });
    return track.loading;
  }

  async decodeLoops(track: FileTrack): Promise<FileTrack> {
    const data = await (await fetch(`/holdaudio/${encodeURIComponent(track.name)}.flac`)).arrayBuffer();
    const full = await this.ctx.decodeAudioData(data);
    for (const loop of track.loops) {
      if (loop.kind === 'whole') {
        // A Repeat: from its first sound to where its ending gets quiet, both measured against the whole track (it has
        // no hook), the seam's crossfade baked in; it plays from its first sound, and loops back to it.
        const sr = full.sampleRate;
        const seam = repeatSeam(full.duration, soundBounds(bufferFrames(full), sr, { startSec: 0, sec: full.duration }, REPEAT), REPEAT.xfadeSec);
        const first = Math.round(seam.fromSec * sr);
        const cut = Math.round(seam.cutSec * sr);
        const baked = bakeRepeat(readFrames(full, first, cut).channels, sr, first / sr, seam);
        const buffer = this.ctx.createBuffer(full.numberOfChannels, cut - first, sr);
        baked.channels.forEach((data, c) => buffer.copyToChannel(data, c));
        loop.buffer = buffer;
        loop.loopStartSec = baked.loopStartSec;
        continue;
      }
      // A composer's loop keeps the track's intro: it plays once, then the body loops (like the game).
      const from = loop.withIntro ? 0 : loop.startSample;
      const buffer = this.ctx.createBuffer(full.numberOfChannels, loop.endSample - from, full.sampleRate);
      readFrames(full, from, loop.endSample).channels.forEach((data, c) => buffer.copyToChannel(data, c));
      loop.buffer = buffer;
      loop.loopStartSec = (loop.startSample - from) / full.sampleRate;
      loop.soundSec = loop.withIntro
        ? Math.min(loop.loopStartSec, firstSoundSec(bufferFrames(full), full.sampleRate, { startSec: 0, sec: full.duration }, { windowSec: REPEAT.startWindowSec, dropDb: REPEAT.startDropDb }))
        : 0;
    }
    return track;
  }

  // ------------------------------------------------------------------------------------------ the intros
  /** The track of an intro: the one it got before, else its own or a pick (pickIntroTrack). */
  private introTrack(moment: IntroMoment, last: string | null): HoldTrack | null {
    const tracks = this.tracks.filter((t) => t.mood === 'intro');
    const name = this.introPicks.get(moment) ?? pickIntroTrack(this.introMusic, moment, tracks.map((t) => t.name), { last, random: this.random });
    if (name === null) return null;
    this.introPicks.set(moment, name);
    return tracks.find((t) => t.name === name) ?? null;
  }

  /** Decoded from now on: the track of `moment` and the next intro's, which starts decoding; the others let theirs go (a
   *  voice playing keeps its own). */
  private keepIntros(moment: IntroMoment): void {
    const now = this.introTrack(moment, this.heardLast('intro')?.name ?? null);
    const next = this.introTrack(moment === 'welcome' ? 1 : moment + 1, now?.name ?? null);
    for (const track of this.tracks) {
      if (track.mood !== 'intro') continue;
      if (track === now || track === next) this.load(track).catch((error) => console.warn('hold music', track.title, error));
      else {
        for (const loop of track.loops) loop.buffer = undefined;
        track.loading = null;
      }
    }
  }

  /**
   * The music of an intro (`moment`): its track comes in as any other's, or, over another intro's (the Welcome's giving
   * way to round 1's, and back), on a downbeat of the one playing (handOver). An intro whose track plays already plays on.
   */
  async intro({ moment, ...options }: Omit<HoldMusicStart, 'mood' | 'track' | 'skipIntro'> & { moment: IntroMoment }): Promise<void> {
    if (!this.tracks.length) await this.prepare();
    while (this.starting) await this.starting.catch(() => {});
    const track = this.introTrack(moment, this.heardLast('intro')?.name ?? null);
    this.keepIntros(moment);
    const from = this.voice;
    if (from?.mood !== 'intro' || !track || from.track === track) return this.switchTo({ ...options, mood: 'intro', ...(track ? { track: track.name } : {}) });
    this.starting = this.load(track)
      .then(() => {
        // Something else took over while it decoded: that stands.
        if (this.voice === from) this.handOver(from, track, options.levelDb ?? INTRO.levelDb);
      })
      .finally(() => (this.starting = null));
    return this.starting;
  }

  /** The intro's track the room hears at `t`: until a handover's downbeat, the one on its way out. */
  introVoice(t: number): HoldVoice | null {
    if (this.leaving && t < this.leaving.at) return this.leaving.voice;
    return this.voice?.mood === 'intro' ? this.voice : null;
  }

  /** `from` gives way to `track` on its next downbeat: INTRO.handover. */
  private handOver(from: HoldVoice, track: HoldTrack, levelDb: number): void {
    const { ctx } = this;
    const { leadSec, waitSec, cutSec, tailSec, feedback, tailHpfHz, fallbackBeatSec } = INTRO.handover;
    this.endLeaving(ctx.currentTime, 0.1);
    const soonest = Math.max(ctx.currentTime, from.startAt) + leadSec;
    const downbeat = from.grid?.downbeatAfter(soonest) ?? null;
    const at = downbeat !== null && downbeat <= soonest + waitSec - leadSec ? downbeat : soonest;
    this.voice = null;
    this.heard(from, at);
    // Its last beat into the echo, dry off on the one, the echo thinning out as it fades.
    const beatSec = from.grid?.beatSec ?? fallbackBeatSec;
    const send = ctx.createGain();
    const delay = ctx.createDelay(2);
    const hpf = ctx.createBiquadFilter();
    const loop = ctx.createGain();
    const tail = ctx.createGain();
    hpf.type = 'highpass';
    delay.delayTime.value = beatSec;
    loop.gain.value = feedback;
    const sendAt = Math.max(ctx.currentTime, at - beatSec);
    send.gain.value = 0;
    send.gain.setValueAtTime(0, sendAt);
    send.gain.linearRampToValueAtTime(1, sendAt + 0.01);
    hpf.frequency.setValueAtTime(tailHpfHz.from, at);
    hpf.frequency.exponentialRampToValueAtTime(tailHpfHz.to, at + tailSec);
    tail.gain.setValueAtTime(1, at + tailSec * 0.3);
    tail.gain.linearRampToValueAtTime(0, at + tailSec);
    from.gain.connect(send).connect(delay).connect(hpf).connect(tail).connect(this.out(from.mood));
    hpf.connect(loop).connect(delay);
    from.gain.gain.cancelAndHoldAtTime(at); // it may still be coming in
    from.gain.gain.linearRampToValueAtTime(0, at + cutSec);
    from.source.stop(at + cutSec + 0.02);
    let freed: ReturnType<typeof setTimeout>;
    const freeAt = (end: number) => {
      clearTimeout(freed);
      freed = setTimeout(() => {
        for (const filter of [from.lpf, hpf]) quietFilter(filter, ctx.currentTime);
        for (const node of [from.source, from.lpf, from.gain, send, delay, hpf, loop, tail]) node.disconnect();
        if (this.leaving?.voice === from) this.leaving = null;
      }, Math.max(0, end - ctx.currentTime) * 1000 + 300);
    };
    this.leaving = {
      voice: from,
      at,
      fade: (t, fadeSec) => {
        for (const { gain } of [from.gain, tail]) {
          gain.cancelAndHoldAtTime(t);
          gain.linearRampToValueAtTime(0, t + fadeSec);
        }
        freeAt(t + fadeSec);
      },
    };
    freeAt(at + tailSec);
    this.play(track, { at, levelDb, fadeSec: 0.01, mood: 'intro', fromSound: true });
  }

  /** A stop in the middle of a handover takes the voice on its way out too. */
  private endLeaving(t: number, fadeSec: number): void {
    this.leaving?.fade(t, fadeSec);
    this.leaving = null;
  }

  /**
   * One of the mood's tracks at random, never the one of that mood heard last when it has another (F72: «a random one
   * should play», so the same fail music doesn't come back twice in a row), nor one in `skip` (it failed to load for
   * this start). Null when none is left: a mood with no track has nothing to play (never another mood's
   * tracks, D366).
   */
  pick(mood: HoldMusicMood, skip: ReadonlySet<HoldTrack> = new Set()): HoldTrack | null {
    const fitting = this.tracks.filter((t) => t.mood === mood && !skip.has(t));
    const last = this.heardLast(mood);
    const others = fitting.filter((t) => t !== last);
    const from = others.length ? others : fitting;
    if (!from.length) return null;
    return from[Math.floor(this.random() * from.length)];
  }

  // Start a loop of a track that fits the mood at `at`, fading in to `levelDb`. Loops rotate per track.
  start(options: HoldMusicStart): Promise<void> {
    if (this.voice) return Promise.resolve(this.setLevel(options.levelDb ?? HOLD.holdMusicLevelDb, 0.5));
    if (this.starting) return this.starting;
    this.starting = this.startNow(options).finally(() => (this.starting = null));
    return this.starting;
  }

  /**
   * A newly picked track of `mood` (each failed Check's fail song, F72), even over one of that mood: the loop playing,
   * whatever its mood, fades out at once over `outSec`, while the pick (never the track heard last) comes in at `at`.
   */
  async replace(options: HoldMusicStart, outSec = options.fadeSec ?? 1.2): Promise<void> {
    if (this.starting) await this.starting.catch(() => {});
    this.stop({ fadeSec: outSec });
    return this.start(options);
  }

  /**
   * Hold music of `mood`: the loop playing goes on (at the new level) if it is of that mood; otherwise it
   * fades out while one of that mood fades in. The Celebration and the Interval use it to change moods.
   */
  async switchTo(options: HoldMusicStart): Promise<void> {
    const { mood } = options;
    if (this.starting) await this.starting.catch(() => {});
    if (options.signal?.aborted) return;
    if (this.voice?.mood === mood) return this.setLevel(options.levelDb ?? HOLD.holdMusicLevelDb, Math.max(0.3, options.fadeSec ?? 0.6));
    if (this.voice) this.stop({ at: options.at, fadeSec: options.fadeSec ?? 1.2 });
    return this.start(options);
  }

  async startNow({ signal, at = this.ctx.currentTime, levelDb = HOLD.holdMusicLevelDb, fadeSec = 1.5, mood, track: named, skipIntro = false }: HoldMusicStart): Promise<void> {
    if (!this.tracks.length) await this.prepare();
    const asked = mood;
    const wanted = named == null ? undefined : this.tracks.find((t) => t.name === named && t.mood === mood);
    if (named != null && !wanted) console.warn(`hold music: no ${mood} track ${named}`);
    // A track that fails to load sits this start out (another of the mood plays) and is tried again at a later one:
    // load() forgets a failed decode.
    const failed = new Set<HoldTrack>();
    let track: HoldTrack | null = null;
    while (!track) {
      const picked = wanted && !failed.has(wanted) ? wanted : this.pick(mood, failed);
      if (!picked) return console.warn(`hold music: no ${mood} track${failed.size ? ' loads' : ''}`);
      try {
        track = await this.load(picked);
      } catch (error) {
        console.warn('hold music', picked.title, error);
        failed.add(picked);
      }
    }
    if (signal?.aborted) return;
    if (this.voice) return this.setLevel(levelDb, 0.5); // started meanwhile
    this.play(track, { at, levelDb, fadeSec, mood: asked, skipIntro });
  }

  /** Start a decoded track's loop at `at`, from its top (or its loop, `skipIntro`; or its first sound, `fromSound`). */
  private play(track: HoldTrack, { at, levelDb, fadeSec, mood: asked, skipIntro = false, fromSound = false }: { at: number; levelDb: number; fadeSec: number; mood: HoldMusicMood; skipIntro?: boolean; fromSound?: boolean }): void {
    // Always the preferred loop when there is one (the composer's, or the whole track's Repeat); otherwise the bar loops take turns.
    const index = track.preferred ? 0 : track.next % track.loops.length;
    const loop = track.loops[index];
    track.next++;
    const { buffer } = loop;
    if (!buffer) throw new Error(`hold music ${track.title}: loop not decoded`); // never: load() decodes every loop
    const { ctx } = this;
    const when = Math.max(at, ctx.currentTime + 0.02);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    // Loop points inside the track (tools/prep/hold.py's, or the Repeat's seam): never a restart from the very start or end.
    source.loop = true;
    source.loopStart = loop.loopStartSec ?? 0;
    source.loopEnd = buffer.duration;
    const lpf = ctx.createBiquadFilter();
    lpf.type = 'lowpass';
    lpf.frequency.value = 22000;
    const gain = ctx.createGain();
    const trackGain = 10 ** (loop.gainDb / 20);
    // Silent until `when` (a fail song waits for its fanfare's end, F72): a stop() or setLevel() before then glides from
    // 0, never from the gain's default of 1.
    gain.gain.value = 0;
    gain.gain.setValueAtTime(0, when);
    gain.gain.linearRampToValueAtTime(trackGain * 10 ** (levelDb / 20), when + fadeSec);
    source.connect(lpf).connect(gain).connect(this.out(asked));
    // Past the intro (skipIntro): from the loop's start, where the source loops from anyway.
    const offsetSec = skipIntro ? source.loopStart : fromSound ? (loop.soundSec ?? 0) : 0;
    source.start(when, offsetSec);
    const grid = loop.bars ? loopGrid({ startAt: when, offsetSec, loopStartSec: source.loopStart, loopEndSec: source.loopEnd, bars: loop.bars, beatsPerBar: loop.beatsPerBar }) : null;
    this.voice = {
      track, source, gain, lpf, title: `${track.title}${track.loops.length > 1 ? ` · loop ${index + 1}` : ''}`, trackGain, levelDb, mood: asked, grid,
      startAt: when, offsetSec, bars: loop.bars, beatsPerBar: loop.beatsPerBar,
    };
    // One line per track started, so the log says which one played.
    const intro = skipIntro && offsetSec > 0 ? ', past its intro' : track.fanfare ? '' : ' (its own fanfare)';
    console.info(`hold music: ${asked} ${this.voice.title}${intro}, in at ${when.toFixed(2)} s over ${fadeSec} s`);
    this.nameWhenHeard(this.voice);
  }

  /**
   * The screens name a track once the room hears it (`onTrack`, F77): as it comes in at its `startAt`, not as it is
   * scheduled (a fail song after the Failure fanfare comes in seconds later), and only if it still plays then: one
   * stopped or replaced before it comes in is never named.
   */
  nameWhenHeard(voice: HoldVoice): void {
    const name = () => {
      if (this.voice === voice) this.onTrack?.(voice.mood, voice.track.label);
    };
    const waitMs = (voice.startAt - this.ctx.currentTime) * 1000;
    if (waitMs > 0) setTimeout(name, waitMs);
    else name();
  }

  /** A mood's slider (D139): the fail's, the win's (the victory track), the intros'. */
  out(mood: HoldMusicMood): AudioNode {
    const vol = this.graph.vol;
    return mood === 'error' ? vol.fail : mood === 'celebration' ? vol.win : vol.intros;
  }

  /** Pausa (D128): the voice fades out from `at` and stops; what comes back is where it was then. Null when none plays. */
  suspend({ at = this.ctx.currentTime, fadeSec = 1.2 }: { at?: number; fadeSec?: number } = {}): SuspendedHold | null {
    this.endLeaving(Math.max(at, this.ctx.currentTime), fadeSec);
    const voice = this.voice;
    const buffer = voice?.source.buffer;
    if (!voice || !buffer) return null;
    const t = Math.max(at, this.ctx.currentTime);
    const posSec = loopPosition(voice.offsetSec, t - voice.startAt, voice.source.loopStart, voice.source.loopEnd);
    const saved: SuspendedHold = {
      track: voice.track, buffer, posSec, loopStartSec: voice.source.loopStart, loopEndSec: voice.source.loopEnd, title: voice.title, trackGain: voice.trackGain,
      levelDb: voice.levelDb, mood: voice.mood, bars: voice.bars, beatsPerBar: voice.beatsPerBar,
    };
    this.stop({ at: t, fadeSec });
    return saved;
  }

  /** After Pausa: the voice it saved plays on from where it was, fading in from `at` (D135). */
  resume(saved: SuspendedHold, { at = this.ctx.currentTime, fadeSec = 1.5 }: { at?: number; fadeSec?: number } = {}): void {
    if (this.voice) this.stop({ fadeSec: 0.3 });
    const { ctx } = this;
    const when = Math.max(at, ctx.currentTime + 0.02);
    const source = ctx.createBufferSource();
    source.buffer = saved.buffer;
    source.loop = true;
    source.loopStart = saved.loopStartSec;
    source.loopEnd = saved.loopEndSec;
    const lpf = ctx.createBiquadFilter();
    lpf.type = 'lowpass';
    lpf.frequency.value = 22000;
    const gain = ctx.createGain();
    // Silent until `when`, as a new pick is: a replace() or stop() before then glides from 0, never from 1.
    gain.gain.value = 0;
    gain.gain.setValueAtTime(0, when);
    gain.gain.linearRampToValueAtTime(saved.trackGain * 10 ** (saved.levelDb / 20), when + Math.max(0.05, fadeSec));
    source.connect(lpf).connect(gain).connect(this.out(saved.mood));
    source.start(when, saved.posSec);
    const grid = saved.bars ? loopGrid({ startAt: when, offsetSec: saved.posSec, loopStartSec: saved.loopStartSec, loopEndSec: saved.loopEndSec, bars: saved.bars, beatsPerBar: saved.beatsPerBar }) : null;
    this.voice = { track: saved.track, source, gain, lpf, title: saved.title, trackGain: saved.trackGain, levelDb: saved.levelDb, mood: saved.mood, grid, startAt: when, offsetSec: saved.posSec, bars: saved.bars, beatsPerBar: saved.beatsPerBar };
    // Named again as it comes back (a Pausa before it came in dropped its name).
    this.nameWhenHeard(this.voice);
  }

  /**
   * Hand the loop playing over to the Interval playlist (audio/interval.ts): it leaves this player, unplugged from
   * the Hold bus, and the playlist routes it on and echoes it out on one of its downbeats. Null when nothing plays.
   */
  handoff(): Handoff | null {
    const voice = this.voice;
    if (!voice) return null;
    this.endLeaving(this.ctx.currentTime, 0.3);
    this.voice = null;
    this.heard(voice, Infinity); // it plays on in the Interval
    voice.gain.disconnect();
    return {
      title: voice.title,
      grid: voice.grid,
      output: voice.gain,
      bus: this.out(voice.mood),
      release: (at) => {
        try {
          voice.source.stop(Math.max(at, this.ctx.currentTime));
        } catch {}
        setTimeout(() => {
          quietFilter(voice.lpf, this.ctx.currentTime);
          for (const node of [voice.source, voice.lpf, voice.gain]) node.disconnect();
        }, Math.max(0, at - this.ctx.currentTime) * 1000 + 300);
      },
    };
  }

  setLevel(levelDb: number, seconds = 0.6): void {
    if (!this.voice) return;
    const { gain, trackGain } = this.voice;
    const now = this.ctx.currentTime;
    gain.gain.cancelScheduledValues(now);
    gain.gain.setValueAtTime(gain.gain.value, now);
    gain.gain.linearRampToValueAtTime(trackGain * 10 ** (levelDb / 20), now + seconds);
    this.voice.levelDb = levelDb;
  }

  /**
   * The track of `mood` heard last: the voice playing, once it has come in (the machine picks the next fail song while
   * the one before still plays, F77), else the last one that left (F72).
   */
  heardLast(mood: HoldMusicMood): HoldTrack | undefined {
    const voice = this.voice;
    return voice?.mood === mood && this.ctx.currentTime > voice.startAt ? voice.track : this.last.get(mood);
  }

  /** A voice leaves at `t`: its track is the one heard last of its mood if it had come in by then (F72). */
  heard(voice: HoldVoice, t: number): void {
    if (t > voice.startAt) this.last.set(voice.mood, voice.track);
  }

  /** A quick start presses over it (audio/leave.ts): it goes at once, with a move. */
  leave(leaving: Leaving): void {
    const voice = this.voice;
    if (!voice || leaving.at <= voice.startAt) return this.stop({ at: leaving.at, fadeSec: leaving.sec }); // not heard yet
    this.voice = null;
    this.heard(voice, leaving.at);
    const posSec = loopPosition(voice.offsetSec, leaving.at - voice.startAt, voice.source.loopStart, voice.source.loopEnd);
    leaveWith(this.ctx, { source: voice.source, gain: voice.gain.gain, input: voice.lpf, posSec }, leaving);
    this.disposeAfter(voice, leaving.at + leaving.sec);
  }

  // Leave: the low-pass closes while it fades, so the next song's build comes out of it.
  stop({ at = this.ctx.currentTime, fadeSec = 1.2 }: { at?: number; fadeSec?: number } = {}): void {
    this.endLeaving(Math.max(at, this.ctx.currentTime), fadeSec);
    const voice = this.voice;
    if (!voice) return;
    this.voice = null;
    const t = Math.max(at, this.ctx.currentTime);
    this.heard(voice, t);
    voice.gain.gain.cancelScheduledValues(t);
    voice.gain.gain.setValueAtTime(voice.gain.gain.value, t);
    voice.gain.gain.linearRampToValueAtTime(0, t + fadeSec);
    voice.lpf.frequency.setValueAtTime(voice.lpf.frequency.value, t);
    voice.lpf.frequency.exponentialRampToValueAtTime(250, t + fadeSec);
    voice.source.stop(t + fadeSec + 0.05);
    this.disposeAfter(voice, t + fadeSec);
  }

  private disposeAfter(voice: HoldVoice, at: number): void {
    setTimeout(() => {
      quietFilter(voice.lpf, this.ctx.currentTime);
      for (const node of [voice.source, voice.lpf, voice.gain]) node.disconnect();
    }, (at - this.ctx.currentTime) * 1000 + 300);
  }

  kill(): void {
    this.endLeaving(this.ctx.currentTime, 0.02);
    if (!this.voice) return;
    this.heard(this.voice, this.ctx.currentTime);
    try {
      this.voice.source.stop();
    } catch {}
    quietFilter(this.voice.lpf, this.ctx.currentTime);
    this.voice.gain.disconnect();
    this.voice = null;
  }
}
