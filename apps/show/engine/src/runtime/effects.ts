// The machine's effects, carried out on the engine's audio objects (runtime/core.ts). The drum's part of an effect
// comes right after it (runtime/drum.ts). What only a page shows (the flash of a rejected command, the status line,
// the pause overlay, a fresh reload) is the host's: it hears every effect after this (Engine.onEffect).
import { makeEvent, AUTO_SOUNDS_DEFAULT } from '@quina/protocol';
import { SYNTHS } from '../audio/synth/fx.ts';
import type { Effect } from '../show/show.ts';
import { HOLD, THROW } from '../config.ts';
import { cancelTransition, landed, replaySong, startSuspense, startTransition, suspenseBar } from './transitions.ts';
import { celebrationMusic, dropCurrentSong, playSfx, prefetch, prepareHooks, songToHoldMusic, stopAll } from './music.ts';
import { pausePlayback, resumePlayback } from './pause.ts';
import { soundTest } from './sound-test.ts';
import { addTask, allSets, machine, playerOf, stopSets, type EngineCore } from './core.ts';

export function apply(core: EngineCore, effect: Effect): void {
  const { ctx, graph, rt, holdMusic, winningLoop, sets, doorsPlayer, throwPlayer, chimePlayer, drumRoll, checkPlayer, host } = core;
  const now = ctx.currentTime;
  switch (effect.type) {
    case 'emit':
      core.bus.emit(effect.message);
      if (effect.message.type === 'state') rt.lastState = effect.message;
      return;
    case 'reject':
      return;
    case 'prefetch':
      return prefetch(core, effect.ids, effect.keep ?? [], effect.decodeAt ?? null, effect.trio);
    case 'prepareHook':
      return prepareHooks(core, effect.songId);
    case 'startTransition':
      return startTransition(core, effect);
    case 'landed':
      return landed(core, effect.plan);
    case 'cancelTransition':
      return cancelTransition(core, effect);
    case 'duck':
      return graph.glide(graph.holdDuck.gain, effect.db, effect.seconds, effect.at);
    case 'replaySong':
      return replaySong(core, effect);
    case 'cue':
      // The Repeat's seam (a song left playing, or A under a Suspense): the playing song starts again at its first sound.
      if (rt.current?.songId === effect.songId) rt.current.cue(effect.at, effect.offset, effect.fadeSec, { equalPower: true });
      return;
    case 'holdMusic': {
      // A new pick each time (F72): what plays gives way at once (the Celebration's loop, a set, the Hold music
      // playing, of any mood), and the pick comes in at `at`.
      const outSec = effect.outSec ?? effect.fadeSec;
      if (effect.switch) {
        winningLoop.stop({ fadeSec: outSec });
        stopSets(core, { fadeSec: outSec });
      }
      const start = { at: effect.at, levelDb: effect.levelDb, fadeSec: effect.fadeSec, mood: effect.mood, ...(effect.track != null ? { track: effect.track } : {}) };
      return void holdMusic.replace(start, outSec).catch((e) => host.log.error('hold music', e));
    }
    case 'songToHoldMusic':
      return songToHoldMusic(core, effect);
    case 'rewind':
      rt.current?.rewindOut(now + 0.02, HOLD.rewindSec);
      rt.current = null;
      SYNTHS.downlifter(ctx, graph.synthBus, { t0: now + 0.02, t1: now + HOLD.rewindSec + 0.2, peakDb: -15 });
      return;
    case 'drumBack':
    case 'drumReset':
    case 'suspenseHover':
      return; // the drum's alone (runtime/drum.ts)
    case 'shuffleSound':
      return effect.at === null ? core.shuffleSound.stop(0.15) : core.shuffleSound.start(Math.max(effect.at, now), effect.quick);
    case 'stopAll':
      return stopAll(core, effect.fadeSec);
    case 'sfx':
      return void playSfx(core, effect.name, effect.at, graph.vol[effect.volume]);
    case 'journal':
      core.journal.append(effect.entry);
      return;
    case 'journalRequest':
      core.bus.emit(makeEvent({ type: 'journal.entries', reqId: effect.reqId, gameId: core.journal.gameId, entries: core.journal.entries.filter((e) => e.seq >= effect.fromSeq) }));
      return;
    case 'startSuspense':
      return startSuspense(core, effect);
    case 'suspenseBar':
      if (core.spinCut) return void core.spinCut.bars.push(effect);
      return suspenseBar(core, effect);
    case 'prepareBlend':
      core.blends.retain([effect.aSongId]);
      return void core.blends.prepare(effect);
    case 'checkReveal':
      return checkPlayer.reveal(effect.claimId, effect.step, effect.nextSongId);
    case 'checkDuck':
      return checkPlayer.duck(effect.on, effect.fadeSec, effect.keepRoundDown, effect.at);
    case 'checkTalk':
      return checkPlayer.talk(effect.db, effect.seconds, effect.at);
    case 'cancelCheck':
      return checkPlayer.cancel(effect.keepRoundDown);
    case 'celebrationMusic':
      return void celebrationMusic(core, effect);
    case 'intervalMusic': {
      dropCurrentSong(core, effect.fadeSec);
      // The music playing (the victory track, Hold music, the Winning song, the intro) hands over on its downbeat.
      const from = holdMusic.handoff() ?? winningLoop.handoff();
      winningLoop.stop({ at: effect.at, fadeSec: effect.fadeSec });
      holdMusic.stop({ at: effect.at, fadeSec: effect.fadeSec });
      void holdMusic.starting?.then(() => holdMusic.stop({ fadeSec: effect.fadeSec })); // one still loading gives way too
      // Background music temporarily takes the regular player's place. A scene change stops the old players.
      const target = effect.doors ? doorsPlayer : sets[effect.set];
      for (const player of allSets(core)) {
        if (player === target) continue;
        if (effect.set === 'pausa') player.interrupt(effect);
        else player.stop(effect);
      }
      return target.start({ levelDb: effect.levelDb, gameId: machine(core).gameId, from, run: effect.run, place: effect.place });
    }
    case 'intervalSkip':
      if (!playerOf(core, effect.set).skip()) host.log.info(`${effect.set}: nothing to skip yet`);
      return;
    case 'intervalBack':
      if (!playerOf(core, effect.set).back()) host.log.info(`${effect.set}: nothing to go back to yet`);
      return;
    case 'setLevel':
      // Parlem at the doors, in the Break and on the end screen (F32, Q13): the playing set's level glides under the
      // presenters' voices and back. The set plays on from track to track meanwhile: only the round's songs Repeat.
      return playerOf(core, effect.set).setVolume(effect.db, effect.seconds);
    case 'introMusic':
      // An intro's track (D129) on the Hold music player; whatever plays gives way, another intro's on its downbeat.
      dropCurrentSong(core, effect.fadeSec);
      winningLoop.stop({ at: effect.at, fadeSec: effect.fadeSec });
      stopSets(core, { at: effect.at, fadeSec: effect.fadeSec });
      return void holdMusic.intro({ at: effect.at, levelDb: effect.levelDb, fadeSec: effect.fadeSec, moment: effect.moment }).catch((e) => host.log.error('intro music', e));
    case 'throwSong':
      if (effect.action === 'play' && effect.track) return void throwPlayer.play(effect.at, effect.offsetSec, effect.track, effect.fadeSec ?? THROW.fadeSec);
      return throwPlayer.stop(effect.at, effect.fadeSec ?? THROW.fadeSec);
    case 'musicOff':
      // D644: the night's last Celebration's music, under the storm that carries on into the end screen, stops for good
      // (as `intervalMusic` stops it, with no set after it); the throw song and its duck stay as they are.
      dropCurrentSong(core, effect.fadeSec);
      winningLoop.stop({ at: effect.at, fadeSec: effect.fadeSec });
      holdMusic.stop({ at: effect.at, fadeSec: effect.fadeSec });
      void holdMusic.starting?.then(() => holdMusic.stop({ fadeSec: effect.fadeSec })); // one still loading gives way too
      stopSets(core, { at: effect.at, fadeSec: effect.fadeSec });
      doorsPlayer.stop({ at: effect.at, fadeSec: effect.fadeSec });
      return;
    case 'chime': {
      if (effect.action === 'stop') return chimePlayer.stop(effect.fadeSec, effect.at);
      const id = effect.id;
      // The machine hears when it starts and when it has rung out (at once for a missing file).
      return void chimePlayer.ring(effect.at).then(({ start, end }) => {
        core.run(machine(core).chimeStarted(id, start, end - start));
        addTask(core, end, () => core.run(machine(core).chimeEnded(id)));
      });
    }
    case 'padHold':
      if (effect.action === 'start' && effect.grid) return drumRoll.start(effect.at, effect.grid, effect.intensity);
      if (effect.action === 'intensity') return drumRoll.setIntensity(effect.intensity);
      return drumRoll.release(effect.at, effect.land === true);
    case 'volumes':
      core.lastVolumes = effect.volumes;
      core.lastAutoSounds = effect.autoSounds;
      // During a sound test the switched-off sounds stay audible: the test plays its kind whatever its switch says.
      if (core.soundCheck?.parlem) graph.glide(core.soundCheck.parlem, machine(core).parlemDb(), 0.04);
      return graph.setVolumes(effect.volumes, core.soundCheck ? AUTO_SOUNDS_DEFAULT : effect.autoSounds);
    case 'bedDuck':
      return graph.glide(graph.bedDuck.gain, effect.db, effect.seconds);
    case 'pausePlayback':
      return pausePlayback(core, effect.at, effect.fadeSec);
    case 'resumePlayback':
      return resumePlayback(core, effect);
    case 'pausaMusic': {
      const player = effect.set === 'breaks' ? core.pauseBreaks : sets.pausa;
      if (effect.on) return player.start({ levelDb: effect.levelDb, gameId: machine(core).gameId, place: effect.place, run: effect.run });
      if (machine(core).pause) return player.interrupt(effect);
      return player.stop(effect);
    }
    case 'pauseOverlay':
      return; // the page's ("Tornem de seguida"; with the stage mounted it shows it itself)
    case 'soundTest':
      return soundTest(core, effect);
    case 'log':
      if (effect.level === 'warn') host.log.warn(effect.message);
      else host.log.info(effect.message);
      return;
    case 'reloadFresh':
      return; // the host's: testReset starts a new Game (the page reloads with fresh=1)
    default: {
      const unhandled: never = effect; // every effect is handled above; an unknown one is only logged
      host.log.warn('unknown effect', unhandled);
    }
  }
}
