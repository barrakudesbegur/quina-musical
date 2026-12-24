import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { ShowDown } from '../ipc.ts';
import { FADER_MAX_PERCENT, volumeDb, type SpotifyRouteStatus } from '@quina/protocol';
import { IntervalPlayer } from '../../engine/src/audio/interval.ts';
import { INTERVAL, MIX } from '../../engine/src/config.ts';
import type { EngineCore } from '../../engine/src/runtime/core.ts';
import type { Effect } from '../../engine/src/show/show.ts';
import { SpotifyApi, song } from './api.ts';
import { ConnectRoute, type ReceiverState } from './connect.ts';
import { spotifyDefaults, spotifyMax, type Phase, type Song, type SpotifyView } from './types.ts';

// A receiver that was ready and is lost comes back by itself, a longer wait after each failure in a row. The waits start
// over only once it has stayed ready for a while, so a connection that comes and goes can't open Chrome all the time.
const recoverAfterMs = [5_000, 15_000, 30_000, 60_000];
const steadyMs = 60_000;
const message = (e: unknown) => e instanceof Error && !/fetch|aborted|timeout/i.test(e.message) ? e.message : 'Spotify no respon.';
export function jamLink(value: string) {
  if (!value) return '';
  let url: URL;
  try { url = new URL(value); } catch { throw Error('Copia la invitació de la Jam a Spotify.'); }
  if (value.length > 1024 || url.protocol !== 'https:' || url.username || url.password || url.port ||
      url.pathname.length < 2 || (url.hostname === 'open.spotify.com' && !/^\/(socialsession|jam)\//.test(url.pathname)) ||
      !['spotify.link','open.spotify.com','spotify.app.link','spoti.fi'].includes(url.hostname)) throw Error('Copia la invitació de la Jam a Spotify.');
  return url.href;
}

// Only a presenter may select Spotify. While it stays selected, Spotify can
// resume the same recording after a confirmed pause on the same Mac. A new
// scene or revision invalidates every pending return, including a local throw.
export class SpotifyController {
  private core: EngineCore;
  private binary: string;
  private api: SpotifyApi;
  private route: ConnectRoute;
  private receiverPaused = false;
  private get device() { return this.route.device; }
  private phase: Phase = 'local';
  private scope = '';
  private revision: string = randomUUID();
  private startedFrom: string | null = null;
  private operation = new AbortController();
  private selected = '';
  private testing = false;
  private testEnds = 0;
  private track: Song | null = null;
  private queue: Song[] = [];
  private problem = '';
  private queueProblem = '';
  private jam = '';
  private volume: number = spotifyDefaults.volume;
  private backgroundVolume?: number;
  private background = true;
  private fallback?: IntervalPlayer;
  private bed?: IntervalPlayer;
  private lastLevel = -1;
  private lastRead = 0;
  private lastQueue = 0;
  private lastVerified = 0;
  private snapshot = 0;
  private reading = 0;
  private queuePending = 0;
  private context = '';
  private contextUri = '';
  private changingUntil = 0;
  private skipPending = false;
  private steppingBack = false;
  private nextRead = 0;
  private queueRetry = 0;
  private pendingThrowReturn = false;
  private resume: { track: string; confirmedAt: number; checkedAt: number } | null = null;
  private playRequested = false;
  private speaker: () => string | null;
  private sink: string | null = null;
  private automatic = false;
  private readyAt = 0;
  private failures = 0;
  private recovery: { sink: string; at: number; checking?: boolean } | null = null;
  private returned = false;

  constructor(core: EngineCore, binary: string, speaker: () => string | null, api = new SpotifyApi(), route = new ConnectRoute(() => api.session)) {
    this.core = core;
    this.binary = binary;
    this.api = api;
    this.route = route;
    route.onState = state => this.receiverState(state);
    this.speaker = speaker;
  }

  private advance(phase: Phase) {
    this.operation.abort();
    this.operation = new AbortController();
    this.resume = null;
    this.startedFrom = phase === 'starting' ? this.revision : null;
    this.phase = phase;
    this.invalidateReads();
    this.revision = randomUUID();
    this.lastLevel = -1;
    return this.operation.signal;
  }

  private get show() { return this.core.show; }
  private get throwing() { return !!this.show?.throwSong?.playing && !this.show.pause; }
  private scene() {
    const s = this.show;
    if (!s || s.soundTest) return '';
    // Silence underneath a show Pause belongs to the saved scene.
    if (s.pause) return 'pause/' + s.pause.sinceMs + '/' + s.pause.music;
    if (s.silenceAsked) return '';
    return s.bed === 'interval' && ['before','after','interval'].includes(s.scene)
      ? [s.scene, s.sceneSinceMs, s.bedSet].join('/') : '';
  }
  private localLevel() {
    const s = this.show!;
    if (s.pause?.music === 'breaks') return INTERVAL.volumeDb;
    return s.pause ? INTERVAL.volumeDb + s.parlemDb() : s.setLevelDb();
  }
  private localPlayer() {
    const s = this.show!;
    if (s.pause?.music === 'silent') return undefined;
    if (s.pause?.music === 'breaks') return this.core.pauseBreaks;
    if (s.pause || s.bedSet === 'pausa') return this.core.sets.pausa.playing === false ? undefined : this.core.sets.pausa;
    return s.scene === 'before' ? this.core.doorsPlayer : this.core.sets[s.bedSet];
  }
  private localBed(muted: boolean, sec: number) {
    if (muted) this.bed = this.localPlayer();
    if (this.bed && this.show && this.bed.playing !== false) this.bed.setVolume(muted ? -100 : this.localLevel(), sec);
    if (!muted) this.bed = undefined;
  }
  private fill(on: boolean, fadeSec = 0.4) {
    if (!on) { this.fallback?.stop({ fadeSec }); return; }
    const s = this.show!;
    // Only the music filling a Spotify pause uses this trim. The regular
    // Pausa and master channels still apply downstream in the show graph.
    // By default use the same Background fader as the rest of the show.
    const levelDb = volumeDb(this.backgroundVolume ?? 100);
    if (this.localPlayer() === this.core.sets.pausa) {
      this.bed = this.core.sets.pausa;
      this.bed.setVolume(levelDb, fadeSec);
      return;
    }
    if (!this.fallback) {
      this.fallback = new IntervalPlayer(this.core.graph, { set: 'pausa', out: this.core.graph.vol.pausa });
      void this.fallback.prepare().catch(() => this.local('No es pot carregar Pausa.'));
    }
    if (this.fallback.playing) this.fallback.setVolume(levelDb, fadeSec);
    else this.fallback.start({ gameId: s.gameId, levelDb, place: s.musicPlace('pausa') });
  }

  private adjust(ms: number) {
    if (this.phase !== 'live') return;
    const s = this.show!;
    // A local Background music selection only changes what comes back when leaving Spotify.
    const channel = s.pause ? 'pausa' : s.scene === 'before' ? 'doors' : s.scene === 'after' ? 'end' : 'breaks';
    const levelDb = s.pause ? INTERVAL.volumeDb + s.parlemDb() : s.setLevelDb('breaks');
    const db = MIX.headroomDb + levelDb + volumeDb(s.volumes[channel]) + volumeDb(s.volumes.master);
    const level = Math.min(this.testing ? 0.15 : 1, this.volume / 100 * 10 ** (db / 20));
    if (level !== this.lastLevel) this.route.level(level, ms);
    this.lastLevel = level;
  }

  // SDK events make titles responsive. They cannot change sources, grant
  // gain, or trigger Play. Device and audio verification still happens in
  // play()/read(), including the existing confirmed-pause exception.
  private receiverState(state: ReceiverState | null) {
    if (!this.route.ready || !this.api.connected) return;
    this.receiverPaused = state?.paused === true;
    if (state?.item) this.returned = false;
    if (!state?.item || state.paused) {
      if (this.phase === 'live' && !this.skipPending) this.nextRead = Date.now();
      return;
    }
    const current = song(state.item);
    if (!current) return;
    const changed = current.id !== this.track?.id;
    if (changed && this.phase === 'paused') this.resume = null;
    const upcoming = (state.next ?? []).map(song).filter((value): value is Song => !!value);
    if (!changed && (this.skipPending || this.changingUntil > Date.now())) return;
    if (!changed && !upcoming.some((item, index) => item.id !== this.queue[index]?.id)) return;
    this.updateTrack({ item: state.item, context: state.context, progress_ms: state.position }, upcoming[0]?.id);
    if (upcoming.length) {
      if (upcoming.some((item, index) => item.id !== this.queue[index]?.id)) this.queue = upcoming;
      this.queueProblem = '';
    }
    this.lastRead = Date.now();
    this.queueRetry = this.lastRead + 550;
    this.lastQueue = this.lastRead;
  }

  private send(action: string, signal?: AbortSignal) {
    return this.route.command(action, signal);
  }
  private stopRemote(ms: number, signal: AbortSignal) {
    const pause = () => {
      if (!signal.aborted && this.api.connected && this.selected) void this.send('pause', signal).catch(() => {});
    };
    if (ms) setTimeout(pause, ms).unref();
    else pause();
  }
  local(problem = '', ms = 500) {
    const wasPlaying = this.playRequested;
    this.playRequested = false;
    this.testing = false;
    const signal = this.advance('local');
    this.problem = problem;
    this.pendingThrowReturn = false;
    this.route.level(0, ms);
    this.fill(false, ms / 1000);
    this.localBed(false, ms / 1000);
    if (wasPlaying) this.stopRemote(ms, signal);
  }
  private pause(guest = false) {
    const signal = this.advance('paused');
    const now = this.lastRead = Date.now();
    // A console pause can take time to reach Spotify. Its old 'playing' state
    // must not open the gate again before we have actually observed a pause.
    if (this.track) this.resume = { track: this.track.id, confirmedAt: guest ? now : 0, checkedAt: now };
    this.route.level(0, 420);
    if (!guest) this.stopRemote(420, signal);
    this.localBed(true, 0.4);
    this.fill(this.background);
  }

  private followPause(state: any) {
    const resume = this.resume;
    if (!resume) return;
    const now = Date.now();
    if (now - resume.checkedAt > 9000 || state?.device?.id !== this.device || state.device.is_restricted ||
        song(state.item)?.id !== resume.track || !this.route.ready || !this.api.connected || this.speaker() !== this.sink) {
      this.resume = null;
      return;
    }
    resume.checkedAt = now;
    if (state.is_playing === false) {
      resume.confirmedAt = now;
    } else if (state.is_playing === true && resume.confirmedAt && this.route.signalAt > resume.confirmedAt &&
               now - this.route.signalAt < 800) {
      // Observe the actual audio. Never send Play on behalf of a guest.
      this.live(state, 650);
    }
  }

  // Invoked synchronously by the show's effects, never awaiting Apple or Spotify.
  effect(e: Effect) {
    if (e.type === 'stopAll' || e.type === 'reloadFresh') { this.local('', 0); return; }
    if (e.type === 'pausaMusic' && !e.on && this.show?.pause?.music === 'silent' && this.scope === this.scene()) this.local('', 300);
    this.sync();
    if ((e.type === 'setLevel' || e.type === 'intervalMusic') && this.bed) {
      if (this.phase === 'paused' && this.background && this.bed === this.core.sets.pausa) this.fill(true);
      else this.localBed(true, 0.01);
    }
  }
  sync() {
    const scene = this.scene();
    if (this.scope !== scene) {
      this.scope = scene;
      // The engine owns the new scene's gain and the previous scene's fade-out.
      this.bed = undefined;
      this.local('', 450);
    }
    if (this.phase === 'local') return;
    if (!scene || !this.route.ready || !this.api.connected) return this.local('S’ha recuperat la música local.', 0);
    if (this.testing && (this.throwing || this.show?.scene !== 'before' || this.show.pause)) return this.local('', 0);
    if (this.throwing && this.phase !== 'throw') {
      this.pendingThrowReturn = this.phase === 'live';
      if (!this.pendingThrowReturn) return this.local();
      const signal = this.advance('throw');
      this.route.level(0, 350);
      this.stopRemote(350, signal);
    } else if (!this.throwing && this.phase === 'throw' && this.pendingThrowReturn) {
      this.pendingThrowReturn = false;
      // Do not play a stray piece of Descans between the throw and Spotify.
      void this.play().catch(e => this.local(message(e)));
    }
    this.adjust(320);
  }

  private checkTarget(state: any, device: string) {
    if (this.speaker() !== this.sink) throw Error('Ha canviat la sortida. Torna a preparar Spotify.');
    if (!this.route.ready || this.device !== device || state?.device?.id !== device) {
      throw Error('A Spotify, tria «Quina Musical» a Dispositius.');
    }
    if (state.device.is_restricted) throw Error('Spotify no permet controlar aquest dispositiu.');
  }

  private async play() {
    if (this.throwing) throw Error('Espera que acabi el llançament per triar Spotify.');
    if (!this.scope) throw Error('Entra en pausa per triar Spotify durant la quina.');
    if (!this.selected || !this.route.ready || !this.api.connected) throw Error('Prepara Spotify a So de l’app del Mac.');
    const returning = this.phase === 'throw';
    const device = this.device;
    const signal = this.advance('starting');
    if (returning) setTimeout(() => {
      if (!signal.aborted) this.local('Spotify triga massa. Sona la música local.', 200);
    }, 3200).unref();
    this.problem = '';
    this.returned = false;
    try {
      const current = await this.api.request('', signal);
      if (signal.aborted) return;
      this.sync();
      if (signal.aborted) return;
      this.checkTarget(current, device);
      if (!current.is_playing && !current.item) throw Error('Tria una cançó a Spotify abans de canviar de font.');
      if (current.device.volume_percent === 0) throw Error('El volum del dispositiu a Spotify és a zero. Apuja’l i torna-ho a provar.');
      const start = Date.now();
      this.playRequested = true;
      // A quick return from local music can still read "playing" just after
      // the SDK paused. Check the receiver itself before deciding to resume.
      if (!current.is_playing || this.receiverPaused || start - this.route.signalAt > 450) {
        await this.send('play', signal);
      }
      if (signal.aborted) return;
      // Audio can precede Spotify's account-wide playback state by seconds.
      // Wait with the local bed up. Retry only reads, never Play or transfer.
      const fresh = () => this.route.signalAt > start && Date.now() - this.route.signalAt < 1400;
      const timeout = AbortSignal.timeout(9500);
      const check = AbortSignal.any([signal, timeout]);
      for (let i = 0; i < 24; i++) {
        await delay(200, undefined, { signal: check });
        if (fresh()) break;
      }
      let state = current;
      for (const ms of [0, 350, 650, 1050, 1500]) {
        if (ms) await delay(ms, undefined, { signal: check });
        if (signal.aborted) return;
        state = await this.api.request('', check);
        if (signal.aborted) return;
        this.sync();
        if (signal.aborted) return;
        // A transient empty response during resume is not a device change.
        if (state) this.checkTarget(state, device);
        if (state?.is_playing && fresh()) return this.live(state, 1400);
        if (state?.is_playing && this.route.signalAt <= start) break;
      }
      this.checkTarget(state, device);
      if (!state.is_playing) throw Error('Spotify continua en pausa. Torna a triar Spotify per reprendre la cançó.');
      throw Error('No arriba so de Spotify. Comprova el volum del dispositiu a Spotify.');
    } catch (e) { if (!signal.aborted) this.local(message(e)); }
  }

  private live(state: any, fadeMs: number) {
    this.advance('live');
    this.updateTrack(state);
    this.lastRead = this.lastVerified = Date.now();
    if (this.testing) this.testEnds = Date.now() + 6000;
    this.fill(false);
    this.localBed(true, fadeMs / 1000);
    this.adjust(fadeMs);
    void this.refreshQueue();
  }

  private invalidateReads() {
    this.snapshot++;
    this.reading = this.queuePending = this.changingUntil = this.nextRead = this.queueRetry = 0;
    this.skipPending = this.steppingBack = false;
  }

  // The playback context belongs to the player. A guest request can come from
  // anywhere, so never attribute individual queue entries to this playlist.
  private source(state: any) {
    const uri = String(state?.context?.uri ?? '');
    if (uri === this.contextUri) return;
    this.contextUri = uri;
    const [, kind, id] = uri.split(':');
    this.context = kind === 'playlist' ? 'Llista de Spotify' :
      kind === 'album' ? 'Àlbum · ' + (state.item?.album?.name ?? 'Spotify') :
      kind === 'artist' ? 'Artista · ' + (state.item?.artists?.find((a: any) => a.id === id)?.name ?? 'Spotify') : '';
    if (kind === 'playlist' && id) void this.api.playlistName(id).then(name => {
      if (name && uri === this.contextUri) this.context = 'Llista · ' + name;
    }).catch(() => {}); // Private and unavailable playlists still have a valid queue.
  }
  private updateTrack(state: any, firstUpcoming?: string) {
    this.source(state);
    const current = song(state?.item);
    const remaining = Number(state?.item?.duration_ms) - Number(state?.progress_ms);
    if (current?.id !== this.track?.id) {
      // The SDK can send just one next track, then the full window later.
      // Keep requests in place across Previous, even if the API is still behind.
      const back = (this.steppingBack && (this.skipPending || this.changingUntil > Date.now())) ||
        (firstUpcoming === this.track?.id && !!firstUpcoming && current?.id !== this.queue[0]?.id);
      if (current && this.track && back) this.queue = [this.track, ...this.queue];
      else this.queue = current && this.queue[0]?.id === current.id ? this.queue.slice(1) : [];
      this.invalidateReads();
      this.lastQueue = 0;
    }
    this.nextRead = remaining > 0 ? Date.now() + remaining + 80 : 0;
    this.track = current;
  }
  private async read() {
    const snapshot = this.snapshot;
    this.reading = snapshot + 1;
    this.lastRead = Date.now();
    this.nextRead = 0;
    try {
      const state = await this.api.request('', this.operation.signal);
      if (snapshot !== this.snapshot) return;
      this.sync();
      if (snapshot !== this.snapshot) return;
      if (this.phase === 'paused') {
        if (state?.device?.id !== this.device || state.device.is_restricted) return this.local('El dispositiu de Spotify ha canviat.', 0);
        this.followPause(state);
        if (snapshot !== this.snapshot) return;
      }
      if (this.phase === 'live') {
        if (state?.device?.id !== this.device) return this.local('El dispositiu de Spotify ha canviat.', 0);
        if (!state.is_playing) {
          if (this.testing || state.is_playing !== false || state.device.is_restricted) return this.local();
          const sameRecording = song(state.item)?.id === this.track?.id;
          this.updateTrack(state);
          this.pause(true);
          if (!sameRecording) this.resume = null;
          return;
        }
        this.lastVerified = Date.now();
      }
      this.updateTrack(state);
      if (!this.lastQueue && !this.queuePending) void this.refreshQueue();
    } catch (e) {
      if (snapshot !== this.snapshot) return;
      this.resume = null;
      if (!this.api.connected) this.local(message(e), 0);
    }
    finally { if (this.reading === snapshot + 1) this.reading = 0; }
  }

  private async refreshQueue() {
    const snapshot = this.snapshot;
    this.queuePending = snapshot + 1;
    this.lastQueue = Date.now();
    this.queueRetry = 0;
    try {
      const data = await this.api.request('/queue');
      if (snapshot !== this.snapshot || !this.api.connected) return;
      const current = song(data?.currently_playing);
      if (!current && this.track) {
        this.queueProblem = 'Cua no disponible.';
        return;
      }
      const upcoming: Song[] = (data?.queue ?? []).map(song).filter(Boolean);
      // A skip may be acknowledged before Spotify's read endpoints catch up.
      if (this.changingUntil > Date.now() && (!current || current.id === this.track?.id)) return;
      if (current && current.id !== this.track?.id) {
        // A periodic queue read can still describe the previous track. Never
        // pair that list with a newer playback state or roll its title back.
        if (this.track && !this.changingUntil) {
          this.nextRead = Date.now() + 350;
          this.queueRetry = Date.now() + 900;
          return;
        }
        const returning = this.steppingBack && this.track ? [this.track, ...this.queue] : null;
        this.invalidateReads();
        this.track = current;
        // A short acknowledgement can arrive before either SDK window.
        // Carry over the matching suffix for one read, then trust the full queue.
        if (returning && upcoming.length < returning.length &&
            upcoming.every((song, i) => song.id === returning[i]?.id)) {
          upcoming.push(...returning.slice(upcoming.length));
          this.queueRetry = Date.now() + 550;
        }
        this.context = this.contextUri = '';
        this.nextRead = Date.now() + 1450;
      }
      this.changingUntil = 0;
      this.queue = upcoming;
      this.queueProblem = data ? '' : 'Cua no disponible.';
    } catch {
      if (snapshot !== this.snapshot) return;
      this.queueProblem = 'Cua no disponible.';
      this.changingUntil = 0;
    } finally { if (this.queuePending === snapshot + 1) this.queuePending = 0; }
  }

  private async skip(cmd: 'next' | 'previous') {
    if (this.skipPending || this.changingUntil > Date.now()) return;
    this.invalidateReads();
    this.skipPending = true;
    this.steppingBack = cmd === 'previous';
    const prior = this.snapshot;
    const signal = this.operation.signal;
    try {
      await this.send(cmd, signal);
      if (signal.aborted || prior !== this.snapshot) return;
      this.changingUntil = Date.now() + 1800;
      this.lastRead = Date.now();
      // Return the confirmed track and its queue with the button response.
      await this.refreshQueue();
    } finally {
      if (prior === this.snapshot) {
        this.skipPending = false;
        if (!this.changingUntil) this.steppingBack = false;
      }
    }
  }

  private prepare(sink: string) {
    this.sink = sink;
    this.receiverPaused = false;
    this.readyAt = 0;
    this.route.open(this.binary, sink, (msg, manual) => this.lost(msg, manual));
  }

  // `manual`: trying again can't help until somebody changes something at the Mac.
  private lost(msg: string, manual = false) {
    console.warn('Spotify receiver lost:', msg);
    const sink = this.sink;
    this.sink = null;
    if (manual || !this.automatic || sink === null || (!this.readyAt && !this.recovery)) {
      this.recovery = null;
      this.local(msg, 0);
      return;
    }
    this.local('', 0);
    this.recoverLater(sink);
  }
  private recoverLater(sink: string) {
    const wait = recoverAfterMs[Math.min(this.failures++, recoverAfterMs.length - 1)]!;
    this.recovery = { sink, at: Date.now() + wait };
  }

  // Only the silent preparation, and only where it's allowed by hand. Playback waits for a presenter.
  private recover(now: number) {
    if (this.route.ready) {
      this.readyAt ||= now;
      if (now - this.readyAt >= steadyMs) this.failures = 0;
      if (this.recovery) {
        console.log('Spotify receiver ready again');
        this.recovery = null;
        this.returned = true;
      }
      return;
    }
    const due = this.recovery;
    if (!due || due.checking || now < due.at || !this.automatic || !this.status().canPrepare) return;
    due.checking = true;
    // One read first, so Chrome stays closed while the network is away. An expired session waits for the Mac's next one.
    void this.api.request('').then(() => {
      due.checking = false;
      if (due === this.recovery && this.automatic && this.status().canPrepare) this.prepare(due.sink);
    }, () => { if (due === this.recovery) this.recoverLater(due.sink); });
  }

  // One text for all the attempts, so the consoles show it once.
  private get lostNotice() {
    return this.recovery && this.automatic ? 'S’ha perdut el receptor de Spotify. Quina el tornarà a preparar tota sola.' : '';
  }

  tick() {
    this.sync();
    if (this.testing && Date.now() >= this.testEnds) this.local('', 200);
    const sink = this.sink ?? this.recovery?.sink ?? null;
    if (sink !== null && this.speaker() !== sink) {
      this.local('Ha canviat la sortida. Torna a preparar Spotify.', 0);
      this.route.close();
      this.sink = this.recovery = null;
    }
    if (this.fallback?.playing) this.fallback.tick();
    if (!this.api.connected && this.sink !== null) {
      this.route.close();
      this.sink = null;
    }
    const now = Date.now();
    this.recover(now);
    if (!this.api.connected) return;
    if (this.phase === 'paused' && this.resume) {
      const { confirmedAt, checkedAt } = this.resume;
      if (now - checkedAt > 9000) this.resume = null;
      // The tap keeps metering while muted. Query quickly on new sound, and
      // occasionally during silence to catch a device change or network loss.
      const interval = !confirmedAt ? 750 : this.route.signalAt > confirmedAt ? 320 : 3600;
      if (this.resume && !this.reading && now-this.lastRead >= interval) void this.read();
      return;
    }
    if (this.phase === 'live' && (now-this.route.signalAt > 1600 || now-this.lastVerified > 12500)) {
      this.local('S’ha perdut Spotify. Sona la música local.', 100);
    }
    if (this.phase !== 'live' || this.skipPending) return;
    if (this.changingUntil > now) {
      if (!this.queuePending && now-this.lastQueue >= 250) void this.refreshQueue();
      return;
    }
    const sinceRead = now - this.lastRead;
    const verify = now - this.lastVerified > 6500 && sinceRead > 1000;
    const quiet = now - this.route.signalAt > 550 && sinceRead > 600;
    if (!this.reading && (sinceRead > 5000 || verify || quiet || (this.nextRead && now >= this.nextRead))) void this.read();
    if (!this.queuePending && (now - this.lastQueue > 10000 || (this.queueRetry && now >= this.queueRetry))) void this.refreshQueue();
  }

  shutdown() {
    this.recovery = null;
    this.local('', 0);
    this.route.close();
  }

  status(): SpotifyRouteStatus {
    const local = this.phase === 'local';
    return { invitation: this.jam || undefined, revision: this.revision, local, device: this.selected, output: this.route.label,
      testing: this.testing, preparing: this.sink !== null && !this.route.ready,
      canPrepare: local && !!this.scope && !this.throwing && this.api.connected && this.sink === null && this.speaker() !== null,
      canTest: !!this.scope && local && !this.throwing && this.show?.scene === 'before' && !this.show.pause &&
        this.api.connected && this.route.ready, problem: this.problem || this.api.problem || this.lostNotice };
  }

  // Private supervisor socket only. Restoring a session grants no audio route or playback.
  configure(c: Extract<ShowDown, {type: 'spotify'}>['command']) {
    if (c.action === 'session') {
      if (!this.api.connected) this.resume = null;
      this.automatic = c.automatic === true;
      this.api.useSession(c.secret);
      return;
    }
    this.sync();
    if (c.action === 'invite' && this.api.connected && c.revision === this.revision && typeof c.invitation === 'string') {
      this.jam = jamLink(c.invitation);
      return;
    }
    if (c.action === 'stop' && this.testing) return this.local('', 200);
    if (c.revision !== this.revision || this.phase !== 'local') throw Error('Torna a la música local a la consola.');
    if (c.action === 'disconnect') {
      this.local('', 0);
      this.api.disconnect();
      this.route.close();
      this.selected = this.jam = this.context = this.contextUri = '';
      this.track = null;
      this.queue = [];
      this.sink = this.recovery = null;
      this.returned = false;
    } else if (c.action === 'prepare' && c.device === 'connect' && this.api.connected) {
      if (!this.scope || this.throwing) throw Error('Prepara el so a l’entrada, en una pausa o durant el descans.');
      const sink = this.speaker();
      if (sink === null) throw Error('Selecciona una sortida de so a Quina.');
      this.selected = c.device;
      this.problem = '';
      // By hand while a recovery waits: it goes on if this attempt fails too.
      if (this.recovery) this.recovery.sink = sink;
      this.prepare(sink);
      this.advance('local');
    } else if (c.action === 'test' && this.status().canTest) {
      this.testing = true;
      this.testEnds = Date.now() + 12000;
      void this.play().catch(e => this.local(message(e)));
    } else throw Error('Aquesta acció no està disponible.');
  }

  async action(cmd: string, value: unknown, revision: string) {
    this.sync();
    if (cmd === 'state') return;
    if (this.testing) throw Error('Prova de so en curs al Mac.');
    // Allow cancelling the pending switch before its new revision reaches the tablet.
    if (revision !== this.revision && !(cmd === 'local' && this.phase === 'starting' && revision === this.startedFrom))
      throw Error('Ha canviat el show. Torna-ho a provar.');
    if (cmd === 'local') { this.local(); return; }
    if (cmd === 'queue') {
      if (this.phase !== 'paused' && this.phase !== 'live') return;
      if (this.phase === 'live' || this.skipPending || this.changingUntil > Date.now()) return;
      // Playback on another device must never be treated as the show's queue.
      if (!this.reading && Date.now()-this.lastRead > 2000) await this.read();
      if (this.phase === 'paused' && this.resume && !this.queuePending && Date.now()-this.lastQueue > 3000) void this.refreshQueue();
    } else if (cmd === 'background' && typeof value === 'boolean') {
      this.background = value;
      if (this.phase === 'paused') { this.localBed(true, 0.3); this.fill(value); }
    } else if ((cmd === 'volume' || cmd === 'backgroundVolume') && typeof value === 'number' && value >= 0 && value <= spotifyMax[cmd]) {
      this[cmd] = Math.min(value, FADER_MAX_PERCENT);
      if (cmd === 'volume') this.adjust(250);
      else if (this.phase === 'paused' && this.background) this.fill(true, 0.25);
    } else if (cmd === 'play' && (this.phase === 'local' || this.phase === 'paused')) await this.play();
    else if (cmd === 'pause' && this.phase === 'live') this.pause();
    else if ((cmd === 'next' || cmd === 'previous') && this.phase === 'live') {
      await this.skip(cmd);
    } else throw Error('Aquesta acció no està disponible.');
  }

  view(): SpotifyView {
    const changing = this.skipPending || this.changingUntil > Date.now();
    const shared = !this.testing && this.route.ready && this.api.connected && (this.phase === 'live' || this.phase === 'paused');
    return { connected: this.api.connected, testing: this.testing, eligible: !!this.scope, revision: this.revision, phase: this.phase,
      ready: this.api.connected && this.route.ready,
      problem: this.problem || this.api.problem || this.lostNotice || (this.returned && this.route.ready
        ? 'Spotify torna a estar a punt. A l’app de Spotify, tria «Quina Musical» a Dispositius. Després tria Spotify a la consola.' : ''),
      queueProblem: shared ? this.queueProblem : '', track: shared ? this.track : null,
      context: shared ? this.context : '', changing,
      ...(changing ? { direction: this.steppingBack ? 'previous' : 'next' } : {}),
      queue: shared ? this.queue : [], volume: this.volume, background: this.background,
      backgroundVolume: this.backgroundVolume ?? spotifyDefaults.backgroundVolume };
  }

  async serve(req: IncomingMessage, res: ServerResponse) {
    res.setHeader('content-type','application/json');
    res.setHeader('cache-control','no-store');
    try {
      let raw = '';
      for await (const chunk of req) {
        raw += chunk;
        if (raw.length > 4096) throw Error('Petició massa llarga.');
      }
      const { cmd, value, revision } = JSON.parse(raw);
      await this.action(cmd, value, revision);
      res.end(JSON.stringify(this.view()));
    } catch (e) { res.end(JSON.stringify({ ...this.view(), problem: message(e) })); }
  }
}
