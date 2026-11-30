// The music around the songs: a song washing out under Hold music or the Celebration's, the Celebration's loop,
// Panic's stop, the decoding ahead (prefetch) and the short sounds.
import type { Deck } from '../audio/deck.ts';
import { bestHook, hookLoop } from '../plan/hookloop.ts';
import { audibleEndSec } from '../plan/checksong.ts';
import { bufferFrames } from '../frames.ts';
import type { EffectOf } from '../show/show.ts';
import type { SoundName } from '@quina/protocol';
import { FLOW, HOLD, LOOP, isStingerName } from '../config.ts';
import { finishSpinCut } from './transitions.ts';
import { addTask, allSets, machine, stopSets, type EngineCore } from './core.ts';

// The (usually ducked) song washes out into reverb under Hold music: a crossfade. A newly picked track (F72; the
// machine's, `track`, F77) starts as soon as its loop is ready, at `at` at the earliest (after the fail fanfare), and
// comes up over `inSec` (HOLD.handoverInSec; at once for a track with its own fanfare, F77); only once it is scheduled
// does the song start fading (over `fadeSec`), so there is never a gap while a track loads.
export function songToHoldMusic(core: EngineCore, { at, fadeSec, mood, inSec = HOLD.handoverInSec, track }: EffectOf<'songToHoldMusic'>): void {
  const deck = core.rt.current;
  core.rt.current = null;
  const wash = () => washOut(core, deck, fadeSec, 'crossfade');
  core.holdMusic.replace({ at, levelDb: HOLD.holdMusicLevelDb, fadeSec: inSec, mood, ...(track != null ? { track } : {}) }).then(wash, (e) => {
    core.host.log.error('hold music', e);
    wash();
  });
}

// The playing (usually ducked) song washes out into reverb: other music takes over. The Hold duck moves into
// its own fader, so the music bus is back at full level for the next song (which would otherwise land ducked).
export function dropCurrentSong(core: EngineCore, fadeSec: number): void {
  const deck = core.rt.current;
  core.rt.current = null;
  washOut(core, deck, fadeSec, 'drop');
}

/**
 * `drop`: the song falls away fast (an exponential fade) while other music comes in over it (the Celebration's).
 * `crossfade`: it fades linearly under music that is already coming up (Hold music), so their sum never dips.
 */
function washOut(core: EngineCore, deck: Deck | null, fadeSec: number, shape: 'drop' | 'crossfade'): void {
  if (!deck) return;
  const { graph } = core;
  const now = core.ctx.currentTime;
  const duck = graph.holdDuck.gain.value;
  deck.cancelAutomation(now);
  deck.fader.gain.setValueAtTime(Math.max(0.0002, deck.fader.gain.value * duck), now);
  graph.holdDuck.gain.cancelScheduledValues(now);
  graph.holdDuck.gain.setValueAtTime(1, now);
  deck.reverbSend.gain.setValueAtTime(deck.reverbSend.gain.value, now);
  deck.reverbSend.gain.linearRampToValueAtTime(0.7, now + fadeSec * 0.4);
  deck.lpf.frequency.setValueAtTime(deck.lpf.frequency.value, now);
  deck.lpf.frequency.exponentialRampToValueAtTime(400, now + fadeSec);
  if (shape === 'drop') deck.fader.gain.exponentialRampToValueAtTime(0.0001, now + fadeSec);
  else deck.fader.gain.linearRampToValueAtTime(0, now + fadeSec);
  deck.stop(now + fadeSec + 0.05);
  addTask(core, now + fadeSec + 3, () => deck.dispose());
}

/** Where a decoded song's audio dies (Env.audibleEndSec), measured once per buffer, from its best hook's level. */
const audibleEnds = new WeakMap<AudioBuffer, number>();
export function songAudibleEnd(core: EngineCore, songId: number): number | null {
  const entry = core.loader.get(songId);
  if (!entry) return null;
  let end = audibleEnds.get(entry.buffer);
  if (end == null) {
    const hook = bestHook(entry.analysis);
    const refStartSec = hook ? Math.max(0, hook.downbeatSec - (hook.pickupSec || 0)) : 0;
    end = audibleEndSec(bufferFrames(entry.buffer), entry.buffer.sampleRate, { refStartSec, refSec: LOOP.tailRefSec, windowSec: LOOP.tailWindowSec, dropDb: LOOP.tailDropDb });
    audibleEnds.set(entry.buffer, end);
  }
  return end;
}

// The Celebration's music: the Winning song's hook looped in whole bars, the victory track, or Hold music.
// The song still playing (ducked under the Check) washes out. Without a usable Winning song, the victory track.
export async function celebrationMusic(core: EngineCore, { choice, songId, hookId, at, fadeSec, levelDb, track, skipIntro }: EffectOf<'celebrationMusic'>): Promise<void> {
  const { loader, holdMusic, winningLoop, host } = core;
  dropCurrentSong(core, Math.min(2, fadeSec + 0.5));
  stopSets(core, { at, fadeSec });
  if (choice === 'winningSong' && songId != null) {
    try {
      const entry = loader.get(songId) ?? (await loader.ensure(songId));
      const region = hookLoop(entry.analysis, hookId, { bars: FLOW.celebration.loopBars, minBars: FLOW.celebration.loopMinBars });
      if (region) {
        holdMusic.stop({ at, fadeSec });
        winningLoop.start(entry.buffer, region, { at, levelDb, fadeSec, beatsPerBar: entry.analysis.tempo.beatsPerBar });
        return;
      }
    } catch (error) {
      host.log.warn('celebration: the Winning song is not available', songId, error);
    }
  }
  winningLoop.stop({ at, fadeSec });
  // «Música de fons» (the chiptune) is gone (D366): the engine refuses it, so only the victory track comes here.
  if (choice === 'holdMusic') return host.log.warn('celebration: no background music since D366');
  const level = choice === 'victory' ? levelDb : FLOW.celebration.victoryDb;
  // The machine's pick (F77: it decided the fanfare with it); a victory track already playing plays on. One that comes
  // back (a cancelled Spin built out of it) starts past its intro, where a track with its own fanfare has it.
  await holdMusic.switchTo({ at, levelDb: level, fadeSec, mood: 'celebration', ...(track != null ? { track } : {}), ...(skipIntro ? { skipIntro } : {}) }).catch((e) => host.log.error('celebration music', e));
}

export function stopAll(core: EngineCore, fadeSec: number): void {
  const { rt, ctx, graph, holdMusic } = core;
  finishSpinCut(core);
  const now = ctx.currentTime;
  graph.glide(graph.master.gain, -80, fadeSec);
  const decks = [rt.current, rt.incoming, rt.outgoing];
  rt.current = rt.incoming = rt.outgoing = null;
  core.checkPlayer.cancel();
  core.winningLoop.stop({ fadeSec });
  core.throwPlayer.stop(now, fadeSec);
  core.voicePlayer.stop();
  core.drumRoll.stopNow();
  if (core.paused?.deck) decks.push(core.paused.deck);
  core.paused = null;
  // The music beds fade out with the master now, not killed when it's down: what starts right after (a round's intro
  // after newRound or Panic, the end's set) is a new voice the release below must not take with it (2.4: newRound
  // killed the intro track, and the watchdog brought the chiptune).
  holdMusic.stop({ fadeSec });
  void holdMusic.starting?.then(() => holdMusic.stop({ fadeSec })); // one still loading gives way too
  for (const player of allSets(core)) player.stop({ fadeSec });
  setTimeout(() => {
    for (const deck of decks) deck?.dispose();
    graph.resetTransient();
    graph.holdDuck.gain.cancelScheduledValues(ctx.currentTime);
    graph.holdDuck.gain.setValueAtTime(1, ctx.currentTime);
    graph.glide(graph.master.gain, 0, 0.05);
  }, fadeSec * 1000 + 30);
}

/**
 * Keep these songs decoded and drop the rest. `decodeAt` (a landing's): a song not decoded yet, with its Signatures,
 * pre-verbs and stems, starts at that context time instead of now, if the latest prefetch still wants it then
 * (ENGINE.decodeAfterLandingSec). What is already decoded or decoding goes on as before.
 */
export function prefetch(core: EngineCore, ids: readonly number[], decodedOnly: readonly number[] = [], decodeAt: number | null = null): void {
  const { rt, loader, stems, signatures, preverbs, ctx } = core;
  const keep = [...ids, ...decodedOnly, rt.current?.songId, rt.incoming?.songId, rt.outgoing?.songId];
  loader.retain(keep);
  stems.retain(keep);
  signatures.retain(keep);
  preverbs.retain(keep);
  const wanted = new Set(keep.filter((id) => id != null));
  rt.wanted = wanted;
  const later = decodeAt != null && decodeAt > ctx.currentTime ? ids.filter((id) => !loader.entries.has(id)) : [];
  if (later.length) addTask(core, decodeAt!, () => rt.wanted === wanted && decodeSongs(core, later));
  decodeSongs(core, ids.filter((id) => !later.includes(id)));
  // The song before the current one, which Back plays again (D345): decoded, its Signatures for its own exit.
  for (const id of decodedOnly) {
    signatures.ensure(id);
    loader.ensure(id).then(() => core.run(machine(core).decoded(id)), (error: unknown) => core.host.log.warn('decode', id, error));
  }
}

/** Decode these songs, with their Signatures and, for the songs still to land, their pre-verbs and stems. */
function decodeSongs(core: EngineCore, ids: readonly number[]): void {
  const { rt, loader, stems, signatures, preverbs, host } = core;
  for (const id of ids) {
    signatures.ensure(id); // the playing song keeps its own for an echo exit
    loader
      .ensure(id)
      .then((entry) => {
        // Stems for the songs still to land (a Tease uses them); a missing stem never blocks the landing.
        if (id !== rt.current?.songId) {
          preverbs.ensure(id, entry.analysis, entry.buffer);
          // D12 from B's voice: a second pre-verb per hook from its vocal stem, once the stems are decoded.
          void stems.ensure(id, entry.analysis).then(() => preverbs.ensureVocals(id, entry.analysis, (hookId) => stems.forHook(id, hookId)));
        }
        core.run(machine(core).decoded(id));
      })
      .catch((error: unknown) => {
        host.log.warn('decode', id, error);
        // The reason goes to this console only: a rejection is broadcast and flashed, and it must not name the
        // next song (its id is in the error).
        core.run(machine(core).decodeFailed(id, 'the next song could not be loaded'));
      });
  }
}

export async function playSfx(core: EngineCore, name: SoundName, at = core.ctx.currentTime + 0.01, out: AudioNode = core.graph.vol.padFx): Promise<void> {
  const { graph, ctx } = core;
  if (!graph.samples.has(name)) await graph.loadSamples([name], isStingerName(name) ? '/stingers/' : '/fx/');
  graph.playSample(name, Math.max(at, ctx.currentTime + 0.01), -4, out);
}
