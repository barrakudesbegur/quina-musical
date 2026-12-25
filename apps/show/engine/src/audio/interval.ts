// A music set on the audio graph (D129): the breaks' between rounds and the end's after the Game, on their sliders
// into graph.intervalBus (under the music, so the Hold duck, a Check and a build's high-pass treat it like the
// songs), and Pausa's on its own slider. Each set is a folder of tools/prep/interval.py's output. It plays the
// Game's shuffled order (interval/plan.ts) and carries out every handover the
// plan describes:
//   - from the music playing when it starts (the victory track, Hold music, the Winning song: a Handoff),
//     which echoes out on its own downbeat while the first track comes in on that downbeat, so the end of a round
//     flows into the Interval without a gap; from silence, the first track fades in;
//   - between tracks, ~8–12 s before the outgoing one's sound ends, on a downbeat;
//   - on a skip, on the playing track's next downbeat; back to the track before (5 Dec 2026), the same.
// A run is the set's time in one scene (a Break, the doors, the end: the machine's `run`): the tracks it played there are
// the ones «back» goes to, through the set stopping and starting again in that run (picked again in its Break, Pausa).
// Across runs the Game's order goes on (the user, 7 Dec 2026: "the same song doesnt play again until all other played,
// among all breaks"): each run starts at the place the machine gives it, one past the furthest track of the set that came
// in this Game (each report's `place`, which the machine journals, so a restarted engine goes on from there too).
// A voice's chain: source → trim → hpf → lpf → fader → level → intervalBus, and fader → send → echo (delay ⟲
// hpf · feedback) → return → level. A bed handed over keeps its own bus. Only the playing track and the next one
// stay decoded.
import { INTERVAL } from '../config.ts';
import { checkIntervalTrack, intervalCoverUrl, intervalSlugs, type IntervalTrack } from '../interval/tracks.ts';
import {
  gameSeed,
  musicPlaylist,
  naturalHandoverSec,
  planHandover,
  trackAt,
  trackGrid,
  type Automation,
  type AutomationTarget,
  type EntryStyle,
  type Handover,
  type HandoverKind,
  type OutgoingMusic,
} from '../interval/plan.ts';
import type { AudioGraph } from './graph.ts';
import type { Leaving } from './leave.ts';
import { quietFilter } from './quiet-filter.ts';
import type { MusicSet } from '@quina/protocol';

/**
 * Music handed over to the playlist (HoldMusic.handoff, WinningLoop.handoff): it has left its player and is
 * unplugged; the playlist routes it on at once (nothing drops out) and echoes it out on one of its downbeats.
 */
export interface Handoff {
  title: string;
  /** Its downbeats on the audio clock, or null: the playlist then takes over as soon as it is ready. */
  grid: OutgoingMusic | null;
  /** Its output, after its own level. */
  output: AudioNode;
  /** Where it played: it goes on there, and its echo returns there. */
  bus: AudioNode;
  /** Stop its source at `at` and free its nodes. */
  release(at: number): void;
}

/** What the show state shows of the track playing (IntervalTrackInfo without its time). */
export interface IntervalTrackNow {
  title: string;
  artist: string;
  index: number;
  count: number;
  cover: string | null;
  /** This run played a track before it: `back()` goes there. */
  previous: boolean;
  /** Its place in the Game's order of the set (trackAt's cursor): the machine journals how far the order has got. */
  place: number;
}

/** One piece of music the player controls: a track, or a bed handed over. */
interface Voice {
  track: IntervalTrack | null;
  /** The track's place in the Game's order (cursor), or −1 for a bed. */
  cursor: number;
  title: string;
  source: AudioBufferSourceNode | null;
  startAt: number;
  offsetSec: number;
  /** When its sound ends (a track), or null (a bed loops). */
  endsAt: number | null;
  grid: OutgoingMusic | null;
  hpf: BiquadFilterNode;
  lpf: BiquadFilterNode | null;
  fader: GainNode;
  send: GainNode;
  delay: DelayNode;
  echoHpf: BiquadFilterNode;
  feedback: GainNode;
  ret: GainNode;
  nodes: AudioNode[];
  /** A bed's own release (its source belongs to the player it came from). */
  release: ((at: number) => void) | null;
}

interface Pending {
  handover: Handover;
  incoming: Voice;
  outgoing: Voice | null;
}

const dbToGain = (db: number) => 10 ** (db / 20);

/** The track Pausa took off (D128): it comes back from `posSec`, in the run it played in (what «back» goes to). */
export interface SuspendedInterval {
  track: IntervalTrack;
  cursor: number;
  buffer: AudioBuffer;
  posSec: number;
  /** Its run (the machine's `run`, or null for one started without), and the run's first track's place in the order. */
  run: number | null;
  firstCursor: number;
}

export class IntervalPlayer {
  readonly graph: AudioGraph;
  readonly ctx: BaseAudioContext;
  readonly level: GainNode;
  /** Called on a handover's downbeat: the track that now plays, and that downbeat (audio clock). */
  onTrack: ((track: IntervalTrackNow, at: number) => void) | null = null;
  tracks: IntervalTrack[] = [];
  private ready: Promise<void> | null = null;
  private readonly buffers = new Map<string, Promise<AudioBuffer>>();
  private readonly decoded = new Map<string, AudioBuffer>();
  private readonly liveFailures = new Set<string>();
  private audition: { failed: Set<string> } | null = null;
  private get failed() { return this.audition?.failed ?? this.liveFailures; }
  private gameId = '';
  private seed = 0;
  /** Tracks started in this Game (the next one is trackAt(cursor)). */
  private cursor = 0;
  /** The run playing (the machine's `run`; null: one started without), and the place of its first track in the order:
   *  the tracks from there to the one playing are what it played, so far as «back» goes. */
  private run: number | null = null;
  private firstCursor: number | null = null;
  private active = false;
  /** The local track interrupted by Background music. A regular stop (including Panic) forgets it. */
  private interrupted: SuspendedInterval | null = null;
  /** Bumped by stop(): an asynchronous start that finds it changed gives up. */
  private generation = 0;
  private current: Voice | null = null;
  private pending: Pending | null = null;
  private skipWanted = false;
  private backWanted = false;
  private styleTurn = 0;
  private readonly dying: { voice: Voice; at: number }[] = [];

  private readonly folder: string;

  /** `out`: the set's slider (graph.vol.breaks, .end, .pausa, or the doors'). */
  constructor(graph: AudioGraph, { set, out }: { set: MusicSet; out: AudioNode }) {
    this.graph = graph;
    this.ctx = graph.ctx;
    this.folder = musicPlaylist(set);
    this.level = this.ctx.createGain();
    this.level.gain.value = dbToGain(INTERVAL.volumeDb);
    this.level.connect(out);
  }

  /** Read the set's index.json and every track's JSON (tools/prep/interval.py); a track that fails its check is left out. */
  prepare(): Promise<void> {
    this.ready ??= (async () => {
      const folder = encodeURIComponent(this.folder);
      try {
        const index: unknown = await (await fetch(`/data/interval/${folder}/index.json`, { cache: 'no-store' })).json();
        for (const slug of intervalSlugs(index)) {
          try {
            const json: unknown = await (await fetch(`/data/interval/${folder}/${slug}.json`, { cache: 'no-store' })).json();
            this.tracks.push(checkIntervalTrack(json, this.ctx.sampleRate));
          } catch (error) {
            console.warn('interval track', slug, error);
          }
        }
      } catch (error) {
        console.warn('interval playlist', error);
      }
    })();
    return this.ready;
  }

  /** Something plays, or is about to (the first track is loading, a bed plays meanwhile). */
  get playing(): boolean {
    if (!this.active) return false;
    if (this.pending) return true;
    const cur = this.current;
    return cur == null || cur.endsAt == null || this.ctx.currentTime < cur.endsAt;
  }

  get title(): string | null {
    return this.active ? (this.current?.track ? this.current.title : null) : null;
  }

  // ---------------------------------------------------------------------------------------------- control
  /**
   * Start the playlist. `from`: the music playing now, handed over (it goes on until the first track comes in on
   * its downbeat); without it the first track fades in. `run`: the run it plays in; the same run again goes on from the
   * tracks it played, from the track it left (none: a run of its own). Another run starts at `place` in the Game's order:
   * one past the furthest track of the set that came in this Game, as the machine keeps it. Already playing: only the
   * level changes. An audition plays short excerpts without reporting progress to the Game.
   */
  start({ levelDb = INTERVAL.volumeDb, gameId = '', from = null, run = null, place, audition = false }: {
    levelDb?: number; gameId?: string; from?: Handoff | null; run?: number | null; place: number; audition?: boolean;
  }): void {
    if (this.active) {
      this.setVolume(levelDb);
      if (from) this.releaseBed(from, INTERVAL.fadeInSec);
      return;
    }
    const saved = this.interrupted;
    this.interrupted = null;
    if (saved && !from && run !== null && saved.run === run && gameId === this.gameId) {
      return this.resume(saved, { levelDb, fadeSec: INTERVAL.fadeInSec, place });
    }
    this.active = true;
    this.skipWanted = false;
    this.backWanted = false;
    const generation = ++this.generation;
    const sameRun = !this.useGame(gameId) && run !== null && run === this.run;
    if (!sameRun) {
      this.firstCursor = null;
      this.cursor = Math.max(0, Math.floor(place));
    }
    this.run = run;
    this.audition = audition ? { failed: new Set() } : null;
    const now = this.ctx.currentTime;
    this.level.gain.cancelScheduledValues(now);
    this.level.gain.setValueAtTime(dbToGain(levelDb), now);
    this.current = from ? this.bedVoice(from) : null;
    void this.startFirst(generation);
  }

  /** Move on to the next track on the playing track's next downbeat. False when there is nothing to skip. */
  skip(): boolean {
    if (!this.active || this.pending || !this.current?.track) return false;
    this.skipWanted = true;
    this.backWanted = false;
    this.tick();
    return true;
  }

  /**
   * Back to the track this run played before the playing one, as a skip does (its next downbeat, its transition), once
   * that track is decoded again; the order goes on from the one it left. False when there is none (its first track).
   */
  back(): boolean {
    const cur = this.current;
    if (!this.active || this.pending || !cur?.track || this.previousCursor(cur.cursor) === null) return false;
    this.backWanted = true;
    this.skipWanted = false;
    this.tick();
    return true;
  }

  setVolume(db: number, seconds: number = INTERVAL.volumeGlideSec): void {
    const now = this.ctx.currentTime;
    const p = this.level.gain;
    p.cancelScheduledValues(now);
    p.setValueAtTime(p.value, now);
    p.linearRampToValueAtTime(dbToGain(db), now + Math.max(0.01, seconds));
  }

  /**
   * Leave: everything fades out from `at` while its low-pass closes, so a build or other music comes out of it. A track
   * whose handover was planned but hasn't come in by then never played: the order goes on from it.
   */
  stop({ at = this.ctx.currentTime, fadeSec = 1.2 }: { at?: number; fadeSec?: number } = {}): void {
    this.interrupted = null;
    if (!this.active) return;
    this.active = false;
    this.generation++;
    this.skipWanted = false;
    this.backWanted = false;
    const t = Math.max(at, this.ctx.currentTime);
    const p = this.pending;
    if (p && p.handover.at > t) this.cursor = this.current?.track ? this.current.cursor + 1 : p.incoming.cursor;
    const voices = [this.current, this.pending?.incoming, this.pending?.outgoing].filter((v): v is Voice => v != null);
    this.current = null;
    this.pending = null;
    for (const voice of new Set(voices)) this.fadeOut(voice, t, fadeSec);
    if (this.audition) {
      // The live order may need the same track. Never reuse an outstanding audition request.
      this.audition = null;
      this.buffers.clear();
      this.decoded.clear();
    } else this.keepDecoded();
  }

  /** A quick start presses over it (audio/leave.ts): the record is stopped by hand, or cut under the start's hit. */
  leave({ move, at, sec }: Leaving): void {
    const source = this.current?.source;
    if (source && (move === 'stop' || move === 'rewind')) {
      source.playbackRate.setValueAtTime(source.playbackRate.value, at);
      source.playbackRate.linearRampToValueAtTime(0.05, at + sec);
    }
    this.stop({ at, fadeSec: sec });
  }

  /** A second request (for example from the watchdog) preserves the original interruption. */
  interrupt(options: { at: number; fadeSec: number }): void {
    if (this.active) this.interrupted = this.suspend(options);
  }

  /**
   * Pausa (D128): the playing track fades out from `at` and stops; what comes back is where it was then (a handover
   * under way is dropped, the incoming track if it had come in). Null when no track plays.
   */
  suspend({ at = this.ctx.currentTime, fadeSec = 1.2 }: { at?: number; fadeSec?: number } = {}): SuspendedInterval | null {
    if (!this.active) return null;
    const t = Math.max(at, this.ctx.currentTime);
    const p = this.pending;
    const voice = p && p.handover.at <= t ? p.incoming : this.current;
    const buffer = voice?.track ? this.decoded.get(voice.track.slug) : undefined;
    const saved =
      voice?.track && buffer
        ? { track: voice.track, cursor: voice.cursor, buffer, posSec: voice.offsetSec + Math.max(0, t - voice.startAt), run: this.run, firstCursor: this.firstCursor ?? voice.cursor }
        : null;
    this.stop({ at: t, fadeSec });
    if (saved) this.cursor = saved.cursor + 1;
    return saved;
  }

  /** After Pausa: the saved track plays on from where it was, fading in from `at` (D135); handovers go on from it. */
  resume(saved: SuspendedInterval, { at = this.ctx.currentTime, fadeSec = 1.5, levelDb = INTERVAL.volumeDb, place = 0 }: { at?: number; fadeSec?: number; levelDb?: number; place?: number } = {}): void {
    if (this.active) this.stop({ fadeSec: 0.3 });
    this.active = true;
    this.skipWanted = false;
    this.backWanted = false;
    this.generation++;
    this.run = saved.run;
    this.firstCursor = saved.firstCursor;
    const when = Math.max(at, this.ctx.currentTime + 0.02);
    this.level.gain.cancelScheduledValues(when);
    this.level.gain.setValueAtTime(dbToGain(levelDb), when);
    this.decoded.set(saved.track.slug, saved.buffer);
    this.buffers.set(saved.track.slug, Promise.resolve(saved.buffer));
    const voice = this.trackVoice(saved.track, saved.cursor, saved.buffer, when, saved.posSec);
    voice.fader.gain.setValueAtTime(0, when);
    voice.fader.gain.linearRampToValueAtTime(1, when + Math.max(0.05, fadeSec));
    this.current = voice;
    // A Pause may have played more of the shared playlist on its own channel.
    this.cursor = Math.max(saved.cursor + 1, place);
    // Finish delivering the command's loading snapshot before publishing the resumed track.
    // A second command (including Panic) may already have stopped this voice.
    queueMicrotask(() => {
      if (this.current === voice) this.announce(voice, when);
    });
    this.keepDecoded();
  }

  /** Panic: silence at once. */
  kill(): void {
    this.stop({ fadeSec: 0.03 });
    for (const { voice } of this.dying.splice(0)) this.free(voice, this.ctx.currentTime);
  }

  /** Called every few tens of milliseconds: handovers come due, get planned, and old voices are freed. */
  tick(): void {
    const now = this.ctx.currentTime;
    for (let i = this.dying.length - 1; i >= 0; i--) {
      if (now >= this.dying[i].at) this.free(this.dying.splice(i, 1)[0].voice, now);
    }
    if (!this.active) return;
    const p = this.pending;
    if (p) {
      if (now < p.handover.at) return;
      this.pending = null;
      this.current = p.incoming;
      if (p.outgoing) this.retire(p.outgoing, p.handover.releaseAt);
      // Auditions never name a track or advance the Game's playlist cursor.
      if (!this.audition) this.announce(p.incoming, p.handover.at);
      this.keepDecoded();
      return;
    }
    const cur = this.current;
    if (!cur?.track) return;
    if (this.backWanted) return this.goBack(now, cur, cur.track);
    const next = this.nextTrack();
    if (!next) return;
    const buffer = this.decoded.get(next.track.slug);
    if (!buffer) {
      void this.load(next.track).catch(() => {});
      return;
    }
    if (this.audition) {
      // Continue the current recording if the next one is slow to decode.
      const remaining = cur.track.edges.endSec - cur.offsetSec;
      const at = cur.startAt + Math.min(INTERVAL.auditionSec, remaining * 0.75);
      if (now >= at - INTERVAL.skipLeadSec) this.commit('audition', now, next.track, next.cursor, buffer, cur, at);
      return;
    }
    if (this.skipWanted) {
      this.skipWanted = false;
      return this.commit('skip', now, next.track, next.cursor, buffer, cur);
    }
    const naturalAt = cur.startAt + (naturalHandoverSec(cur.track) - cur.offsetSec);
    if (now < naturalAt - INTERVAL.overlapSec.max - INTERVAL.armLeadSec) return;
    // Late (the next track was slow to load): the next downbeat, like a skip.
    if (naturalAt < now + INTERVAL.skipLeadSec) this.commit('skip', now, next.track, next.cursor, buffer, cur);
    else this.commit('natural', now, next.track, next.cursor, buffer, cur, naturalAt);
  }

  // ---------------------------------------------------------------------------------------------- the order
  /** The Game's order (its seed); true when the Game changed (or the first time). */
  private useGame(gameId: string): boolean {
    if (gameId === this.gameId && this.seed) return false;
    this.gameId = gameId;
    this.seed = gameSeed(gameId || String(Date.now()));
    this.cursor = 0;
    this.firstCursor = null;
    this.run = null;
    return true;
  }

  private trackOf(cursor: number): IntervalTrack {
    return this.tracks[trackAt(this.tracks.length, this.seed, cursor)];
  }

  /** The next track of the order that can play (a track whose audio failed to load is passed over). */
  private nextTrack(): { track: IntervalTrack; cursor: number } | null {
    const count = this.tracks.length;
    for (let k = 0; k < count; k++) {
      const cursor = this.cursor + k;
      const track = this.trackOf(cursor);
      if (!this.failed.has(track.slug)) {
        this.cursor = cursor; // the failed ones count as played
        return { track, cursor };
      }
    }
    return null;
  }

  private async startFirst(generation: number): Promise<void> {
    await this.prepare();
    for (let attempt = 0; attempt <= this.tracks.length; attempt++) {
      if (generation !== this.generation) return;
      const next = this.nextTrack();
      if (!next) break;
      try {
        const buffer = await this.load(next.track);
        if (generation !== this.generation) return;
        return this.commit(this.audition ? 'audition' : 'start', this.ctx.currentTime, next.track, next.cursor, buffer, this.current);
      } catch (error) {
        console.warn('interval track', next.track.slug, error);
      }
    }
    // No playable track: the music handed over goes on as it is (the watchdog covers silence).
    if (generation !== this.generation) return;
    if (!this.current) this.stop();
    console.warn('interval: no playable track');
  }

  /** The place of the track this run played before the one at `cursor` (one whose audio failed is passed over), or null. */
  private previousCursor(cursor: number): number | null {
    if (this.firstCursor === null) return null;
    for (let back = cursor - 1; back >= this.firstCursor; back--) if (!this.failed.has(this.trackOf(back).slug)) return back;
    return null;
  }

  /** `back()` under way: the previous track hands over once it is decoded (it was let go: only two stay decoded). */
  private goBack(now: number, cur: Voice, playing: IntervalTrack): void {
    const cursor = this.previousCursor(cur.cursor);
    if (cursor === null) {
      // Its audio failed to load and nothing before it is left: the track plays on.
      this.backWanted = false;
      console.warn('interval: nothing to go back to before', playing.slug);
      return;
    }
    const track = this.trackOf(cursor);
    const buffer = this.decoded.get(track.slug);
    if (!buffer) return void this.load(track).catch(() => {});
    this.backWanted = false;
    this.commit('skip', now, track, cursor, buffer, cur);
  }

  // ---------------------------------------------------------------------------------------------- a handover
  private commit(kind: HandoverKind, now: number, track: IntervalTrack, cursor: number, buffer: AudioBuffer, outgoing: Voice | null, at?: number): void {
    const style: EntryStyle = kind !== 'audition' && this.styleTurn++ % 2 ? 'filter' : 'swell';
    const handover = planHandover({ kind, now, out: outgoing ? outgoing.grid ?? NO_GRID : null, incoming: track, style, at });
    const incoming = this.trackVoice(track, cursor, buffer, handover.incoming.startAt, handover.incoming.offsetSec);
    this.automate(handover.automation, incoming, outgoing);
    this.firstCursor ??= cursor;
    this.cursor = cursor + 1;
    this.pending = { handover, incoming, outgoing };
    // The one after it starts decoding now; it is needed in a couple of minutes, or at the next skip.
    const after = this.nextTrack();
    if (after) void this.load(after.track).catch(() => {});
  }

  private automate(automation: readonly Automation[], incoming: Voice, outgoing: Voice | null): void {
    const params = new Map<AutomationTarget, AudioParam | null>([
      ['in.gain', incoming.fader.gain],
      ['in.hpf', incoming.hpf.frequency],
      ['in.lpf', incoming.lpf?.frequency ?? null],
      ['out.gain', outgoing?.fader.gain ?? null],
      ['out.hpf', outgoing?.hpf.frequency ?? null],
      ['echo.send', outgoing?.send.gain ?? null],
      ['echo.time', outgoing?.delay.delayTime ?? null],
      ['echo.feedback', outgoing?.feedback.gain ?? null],
      ['echo.hpf', outgoing?.echoHpf.frequency ?? null],
      ['echo.return', outgoing?.ret.gain ?? null],
    ]);
    const started = new Set<AutomationTarget>();
    for (const a of automation) {
      const param = params.get(a.target);
      if (!param) continue;
      if (!started.has(a.target)) {
        // A voice that hands over again (it came in through earlier automation) starts this one afresh.
        started.add(a.target);
        param.cancelScheduledValues(a.at);
      }
      if (a.curve === 'set') param.setValueAtTime(a.value, a.at);
      else if (a.curve === 'linear') param.linearRampToValueAtTime(a.value, a.at);
      else param.exponentialRampToValueAtTime(Math.max(1e-4, a.value), a.at);
    }
  }

  private announce(voice: Voice, at: number): void {
    const { track } = voice;
    if (!track || !this.onTrack) return;
    const count = this.tracks.length;
    const previous = this.previousCursor(voice.cursor) !== null;
    this.onTrack({ title: track.title, artist: track.artist, index: (voice.cursor % count) + 1, count, cover: intervalCoverUrl(this.folder, track), previous, place: voice.cursor }, at);
  }

  // ---------------------------------------------------------------------------------------------- voices
  private chain(voice: Omit<Voice, 'hpf' | 'lpf' | 'fader' | 'send' | 'delay' | 'echoHpf' | 'feedback' | 'ret' | 'nodes'>, input: AudioNode, dest: AudioNode, withLpf: boolean): Voice {
    const { ctx } = this;
    const hpf = ctx.createBiquadFilter();
    hpf.type = 'highpass';
    hpf.frequency.value = 20;
    const lpf = withLpf ? ctx.createBiquadFilter() : null;
    if (lpf) {
      lpf.type = 'lowpass';
      lpf.frequency.value = INTERVAL.filterOpenHz;
    }
    const fader = ctx.createGain();
    const send = ctx.createGain();
    send.gain.value = 0;
    const delay = ctx.createDelay(3);
    delay.delayTime.value = INTERVAL.fallbackBeatSec;
    const echoHpf = ctx.createBiquadFilter();
    echoHpf.type = 'highpass';
    echoHpf.frequency.value = INTERVAL.echoHpfHz.from;
    const feedback = ctx.createGain();
    feedback.gain.value = INTERVAL.echoFeedback;
    const ret = ctx.createGain();
    input.connect(hpf);
    (lpf ? hpf.connect(lpf) : hpf).connect(fader).connect(dest);
    fader.connect(send).connect(delay).connect(echoHpf).connect(ret).connect(dest);
    echoHpf.connect(feedback).connect(delay);
    return { ...voice, hpf, lpf, fader, send, delay, echoHpf, feedback, ret, nodes: [input, hpf, ...(lpf ? [lpf] : []), fader, send, delay, echoHpf, feedback, ret] };
  }

  private trackVoice(track: IntervalTrack, cursor: number, buffer: AudioBuffer, startAt: number, offsetSec: number): Voice {
    const { ctx } = this;
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const trim = ctx.createGain();
    trim.gain.value = dbToGain(track.gainToTargetDb);
    source.connect(trim);
    const when = Math.max(startAt, ctx.currentTime);
    source.start(when, offsetSec + (when - startAt));
    const voice = this.chain(
      { track, cursor, title: track.title, source, startAt, offsetSec, endsAt: startAt + (buffer.duration - offsetSec), grid: trackGrid(track, startAt, offsetSec), release: null },
      trim, this.level, true,
    );
    voice.nodes.unshift(source);
    return voice;
  }

  /** The music handed over, routed on at once: through the player's chain to its own bus, unchanged until the handover. */
  private bedVoice(bed: Handoff): Voice {
    return this.chain(
      { track: null, cursor: -1, title: bed.title, source: null, startAt: this.ctx.currentTime, offsetSec: 0, endsAt: null, grid: bed.grid, release: (at) => bed.release(at) },
      bed.output, bed.bus, false,
    );
  }

  /** A bed that arrives while the playlist already plays: it fades out on its own bus. */
  private releaseBed(bed: Handoff, fadeSec: number): void {
    const voice = this.bedVoice(bed);
    this.fadeOut(voice, this.ctx.currentTime, fadeSec);
  }

  private fadeOut(voice: Voice, t: number, fadeSec: number): void {
    // A track that has not come in yet never sounds.
    if (voice.source && voice.startAt >= t) return this.retire(voice, Math.max(this.ctx.currentTime, t));
    for (const p of [voice.fader.gain, voice.ret.gain, voice.send.gain]) p.cancelAndHoldAtTime(t);
    voice.fader.gain.linearRampToValueAtTime(0, t + fadeSec);
    voice.ret.gain.linearRampToValueAtTime(0, t + fadeSec);
    if (voice.lpf) {
      voice.lpf.frequency.cancelAndHoldAtTime(t);
      voice.lpf.frequency.exponentialRampToValueAtTime(250, t + fadeSec);
    }
    this.retire(voice, t + fadeSec + 0.05);
  }

  /** It is silent from `at`: stop it then, free its nodes a moment later. */
  private retire(voice: Voice, at: number): void {
    if (voice.source) {
      try {
        voice.source.stop(Math.max(at, this.ctx.currentTime));
      } catch {}
    }
    voice.release?.(at);
    voice.release = null;
    this.dying.push({ voice, at: at + 0.3 });
  }

  private free(voice: Voice, now: number): void {
    if (voice.source) {
      try {
        voice.source.stop(now);
      } catch {}
    }
    voice.release?.(now);
    for (const filter of [voice.hpf, voice.lpf, voice.echoHpf]) if (filter) quietFilter(filter, now);
    for (const node of voice.nodes) node.disconnect();
  }

  // ---------------------------------------------------------------------------------------------- audio
  private load(track: IntervalTrack): Promise<AudioBuffer> {
    let promise = this.buffers.get(track.slug);
    if (!promise) {
      const failed = this.failed;
      promise = (async () => {
        const response = await fetch(`/intervalaudio/${encodeURIComponent(this.folder)}/${encodeURIComponent(track.slug)}.flac`);
        if (!response.ok) throw new Error(`interval audio ${track.slug}: HTTP ${response.status}`);
        const buffer = await this.ctx.decodeAudioData(await response.arrayBuffer());
        if (this.buffers.get(track.slug) === promise) this.decoded.set(track.slug, buffer);
        return buffer;
      })();
      promise.catch((error: unknown) => {
        if (this.buffers.get(track.slug) !== promise) return;
        console.warn('interval audio', track.slug, error);
        this.buffers.delete(track.slug);
        failed.add(track.slug);
      });
      this.buffers.set(track.slug, promise);
    }
    return promise;
  }

  /** Keep only the playing track (if any) and the next one decoded (a 3-minute track is ~70 MB as float32). */
  private keepDecoded(): void {
    const keep = new Set([this.current?.track?.slug, this.tracks.length ? this.nextTrack()?.track.slug : null].filter((s) => s != null));
    for (const slug of [...this.buffers.keys()]) {
      if (keep.has(slug)) continue;
      this.buffers.delete(slug);
      this.decoded.delete(slug);
    }
  }
}

/** A bed without a grid: the handover takes the first free moment, with the fallback beat for its echo. */
const NO_GRID: OutgoingMusic = { downbeatAfter: () => null, beatSec: null, beatsPerBar: 4 };
