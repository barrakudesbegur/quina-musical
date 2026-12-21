// Pausa (D128): the song deck, every bed and a Check's revealed song fade out where they are and wait; effects ring
// out (U113). When it ends they play on from where they were, fading in (D135), or are dropped.
import type { EffectOf } from '../show/show.ts';
import { addTask, machine, type EngineCore, type Paused } from './core.ts';

export function pausePlayback(core: EngineCore, at: number, fadeSec: number): void {
  const { rt, checkPlayer, sets } = core;
  const deck = rt.current;
  rt.current = null;
  deck?.suspend(at, fadeSec);
  // A Check's revealed song is saved with the rest (its own state stays in checkPlayer, so a Check that ends during
  // Pausa drops it).
  checkPlayer.suspend({ at, fadeSec });
  const saved: Paused = {
    deck,
    hold: core.holdMusic.suspend({ at, fadeSec }),
    loop: core.winningLoop.suspend({ at, fadeSec }),
    sets: {},
    doors: core.doorsPlayer.suspend({ at, fadeSec }),
    throwAt: core.throwPlayer.suspend(at, fadeSec),
  };
  for (const set of ['breaks', 'end'] as const) {
    const s = sets[set].suspend({ at, fadeSec });
    if (s) saved.sets[set] = s;
  }
  core.paused = saved;
}

// Pausa ends: what it saved plays on from where it was, fading in (D135); the song from where the machine says. Or,
// when Next ended it (or Panic, the end), it's dropped.
export function resumePlayback(core: EngineCore, { at, fadeSec, song, discard, setsLevelDb }: EffectOf<'resumePlayback'>): void {
  const { checkPlayer, sets } = core;
  const saved = core.paused;
  core.paused = null;
  if (!saved || discard) checkPlayer.dropSuspended();
  if (!saved) return;
  if (discard) {
    if (saved.deck) addTask(core, at + 1, () => saved.deck?.dispose());
    return;
  }
  if (saved.deck && song && saved.deck.songId === song.songId) {
    saved.deck.resume(at, song.offset, song.rate, fadeSec);
    core.rt.current = saved.deck;
  } else if (saved.deck) addTask(core, at + 1, () => saved.deck?.dispose());
  if (saved.hold) core.holdMusic.resume(saved.hold, { at, fadeSec });
  checkPlayer.resume({ at, fadeSec });
  if (saved.loop) core.winningLoop.resume(saved.loop, { at, fadeSec });
  for (const set of ['breaks', 'end'] as const) {
    const s = saved.sets[set];
    if (s) sets[set].resume(s, { at, fadeSec, levelDb: setsLevelDb, place: machine(core).musicPlace('breaks') });
  }
  // The doors' music too, at the sets' level (under Parlem when it's on there, Q13).
  if (saved.doors) core.doorsPlayer.resume(saved.doors, { at, fadeSec, levelDb: setsLevelDb, place: machine(core).musicPlace('breaks') });
  if (saved.throwAt) void core.throwPlayer.play(at, saved.throwAt.posSec, saved.throwAt.track, fadeSec);
}
