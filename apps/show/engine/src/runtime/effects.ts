// The machine's effects, carried out on the engine's audio objects (runtime/core.ts). What only a page shows (the
// flash of a rejected command, the status line, the pause overlay, a fresh reload) is the host's: it hears every
// effect after this (Engine.onEffect).
import { makeEvent, AUTO_SOUNDS_DEFAULT, MUSIC_SETS } from '@quina/protocol';
import { SYNTHS } from '../audio/synth/fx.ts';
import type { Effect } from '../show/show.ts';
import { HOLD, LOOP, THROW } from '../config.ts';
import { cancelTransition, landed, replaySong, startSuspense, startTransition, suspenseBar, suspenseHover } from './transitions.ts';
import { celebrationMusic, dropCurrentSong, playSfx, prefetch, songToHoldMusic, stopAll } from './music.ts';
import { pausePlayback, resumePlayback } from './pause.ts';
import { soundTest } from './sound-test.ts';
import { addTask, cardsFor, machine, playerOf, stopSets, type EngineCore } from './core.ts';

export function apply(core: EngineCore, effect: Effect): void {
  const { ctx, graph, rt, holdMusic, winningLoop, sets, doorsPlayer, throwPlayer, voicePlayer, drumRoll, checkPlayer, host } = core;
  const now = ctx.currentTime;
  switch (effect.type) {
    case 'emit':
      core.bus.emit(effect.message);
      if (effect.message.type === 'state') rt.lastState = effect.message;
      return;
    case 'reject':
      return;
    case 'prefetch':
      return prefetch(core, effect.ids, effect.keep ?? []);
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
      // A repeat of the phrase loop (Aguanta, Suspense): the playing song jumps back to the phrase's start.
      if (rt.current?.songId === effect.songId) rt.current.cue(effect.at, effect.offset, effect.fadeSec ?? LOOP.fadeSec);
      return;
    case 'holdMusic': {
      const start = { at: effect.at, levelDb: effect.levelDb, fadeSec: effect.fadeSec, mood: effect.mood };
      if (!effect.switch) return void holdMusic.start(start).catch((e) => host.log.error('hold music', e));
      // Other music gives way: the Celebration's loop, a set, or Hold music of another mood.
      winningLoop.stop({ at: effect.at, fadeSec: effect.fadeSec });
      stopSets(core, { at: effect.at, fadeSec: effect.fadeSec });
      return void holdMusic.switchTo(start).catch((e) => host.log.error('hold music', e));
    }
    case 'songToHoldMusic':
      return songToHoldMusic(core, effect.fadeSec, effect.mood);
    case 'rewind':
      rt.current?.rewindOut(now + 0.02, HOLD.rewindSec);
      rt.current = null;
      SYNTHS.downlifter(ctx, graph.synthBus, { t0: now + 0.02, t1: now + HOLD.rewindSec + 0.2, peakDb: -15 });
      return;
    case 'drumBack':
      core.drum.turnBack({ audible: host.clock.audible(), cards: cardsFor(core, effect.ids), targetId: effect.insertId, select: effect.selectId != null });
      core.drumChanged();
      return;
    case 'drumReset': {
      core.drum.spin = null;
      // A restored Game's last landing stays under the pointer; otherwise any card may be.
      // The engine's order (drumOrder from the round's public drumSeed, D237), so the phones lay out the same drum.
      const cards = cardsFor(core, effect.ids);
      core.drum.setCards(cards, Math.max(0, cards.findIndex((card) => card.id === effect.selectId)));
      core.drumChanged();
      return;
    }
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
    case 'suspenseHover':
      return suspenseHover(core, effect);
    case 'prepareBlend':
      core.blends.retain([effect.aSongId]);
      return void core.blends.prepare(effect);
    case 'checkReveal':
      return checkPlayer.reveal(effect.claimId, effect.step, effect.nextSongId);
    case 'checkDuck':
      return checkPlayer.duck(effect.on);
    case 'checkTalk':
      return graph.glide(graph.checkBus.gain, effect.db, effect.seconds);
    case 'cancelCheck':
      return checkPlayer.cancel();
    case 'celebrationMusic':
      return void celebrationMusic(core, effect);
    case 'intervalMusic': {
      dropCurrentSong(core, effect.fadeSec);
      // The music playing (the victory track, Hold music, the Winning song's loop, the intro) hands over on its downbeat.
      const from = holdMusic.handoff() ?? winningLoop.handoff();
      winningLoop.stop({ at: effect.at, fadeSec: effect.fadeSec });
      holdMusic.stop({ at: effect.at, fadeSec: effect.fadeSec });
      void holdMusic.starting?.then(() => holdMusic.stop({ fadeSec: effect.fadeSec })); // one still loading gives way too
      // Another set (the breaks' as the end's begins, or Pausa's as a break switches back, D228) fades out under it.
      for (const set of MUSIC_SETS) if (set !== effect.set || effect.doors) sets[set].stop({ at: effect.at, fadeSec: effect.fadeSec });
      if (!effect.doors) doorsPlayer.stop({ at: effect.at, fadeSec: effect.fadeSec });
      return (effect.doors ? doorsPlayer : sets[effect.set]).start({ levelDb: effect.levelDb, gameId: machine(core).gameId, from });
    }
    case 'intervalSkip':
      if (!playerOf(core, effect.set).skip()) host.log.info(`${effect.set}: nothing to skip yet`);
      return;
    case 'introMusic':
      // A round's intro track (D129) on the Hold music player; whatever plays gives way.
      dropCurrentSong(core, effect.fadeSec);
      winningLoop.stop({ at: effect.at, fadeSec: effect.fadeSec });
      stopSets(core, { at: effect.at, fadeSec: effect.fadeSec });
      return void holdMusic.switchTo({ at: effect.at, levelDb: effect.levelDb, fadeSec: effect.fadeSec, mood: 'intro' }).catch((e) => host.log.error('intro music', e));
    case 'throwSong':
      if (effect.action === 'play' && effect.track) return void throwPlayer.play(effect.at, effect.offsetSec, effect.track);
      return throwPlayer.stop(effect.at, effect.fadeSec ?? THROW.fadeSec);
    case 'voice': {
      if (effect.action === 'stop' || !effect.cue || !effect.lead) return voicePlayer.stop();
      const cue = effect.cue;
      // When it has played out the machine hears so (what it led into follows); a missing file is a silent cue.
      return void voicePlayer.play(cue, effect.lead, effect.at).then(({ start, end }) => {
        core.run(machine(core).voiceStarted(cue, start, end - start));
        addTask(core, end, () => voicePlayer.finish(cue) && core.run(machine(core).voiceEnded(cue)));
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
      return graph.setVolumes(effect.volumes, core.soundTestStop ? AUTO_SOUNDS_DEFAULT : effect.autoSounds);
    case 'bedDuck':
      return graph.glide(graph.bedDuck.gain, effect.db, effect.seconds);
    case 'pausePlayback':
      return pausePlayback(core, effect.at, effect.fadeSec);
    case 'resumePlayback':
      return resumePlayback(core, effect);
    case 'pausaMusic':
      if (effect.on) return sets.pausa.start({ levelDb: effect.levelDb, gameId: machine(core).gameId });
      return sets.pausa.stop({ at: effect.at, fadeSec: effect.fadeSec });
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
