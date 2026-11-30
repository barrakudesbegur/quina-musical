// «Ara sona» in one line (D196, D199), where the full panel has no room: over the claim pad, over the finalists' pad,
// over Cerca while its box has the focus, and on the Check board (the Consola-Comprovacio-Revisio board's line). It
// names what sounds now, the first that applies:
//   - a throw song playing over everything («Llançament», «Tempesta»);
//   - the playlist of the breaks, of Pausa or of the end (`intervalMusic`), once its track is known, with its cover (F23);
//   - the music played instead of the song: the hold music, or a failed Check's error music (the ring's `holdMusic`,
//     as NowPlaying names it);
//   - the round's song (`current`);
//   - a Celebration's own music once the song before it has gone (celebrationBed): its Winning song's loop, or the
//     victory track (named, with its cover, once the engine says which: F23), on the last card's plaque already when
//     «Celebrem!» started it (F77: one with its own fanfare, `check.victory`);
//   - nothing.
// In a Check, the music from before it keeps playing far down (D118, D191): `low`; not that victory track, which plays at
// its level from «Celebrem!» on. Pure.
import type { ShowScene, ShowState, ThrowSong, VictoryTrackInfo } from '@quina/protocol';

/** The music the ring says plays instead of the song (NowPlaying's `music`). */
export type InsteadMusic = 'hold' | 'error';

export type NowSound =
  /** A throw song, with its cover (F48: Flying Free's, or null when its file has none). */
  | { kind: 'throw'; song: ThrowSong; title: string; artist: string; cover: string | null }
  /** A music track: a set's (the Break's, Pausa's, the end's), or a Celebration's victory track. */
  | { kind: 'playlist'; title: string; artist: string; cover: string | null }
  | { kind: 'music'; music: InsteadMusic | 'victory' }
  | { kind: 'song'; songId: number; title: string; artist: string }
  | { kind: 'none' };

export interface NowLineView {
  sound: NowSound;
  /** Far down under the Check (D118, D191). */
  low: boolean;
}

export function nowLine(state: ShowState, scene: ShowScene, instead: InsteadMusic | null): NowLineView {
  return { sound: nowSound(state, instead), low: scene === 'check' && !state.check?.victory };
}

function nowSound(state: ShowState, instead: InsteadMusic | null): NowSound {
  const thrown = state.throwSong;
  if (thrown?.playing) return { kind: 'throw', song: thrown.song, title: thrown.title, artist: thrown.artist, cover: thrown.cover };
  const track = state.intervalMusic?.track;
  if (track) return { kind: 'playlist', title: track.title, artist: track.artist, cover: track.cover };
  if (instead) return { kind: 'music', music: instead };
  if (state.current) return { kind: 'song', songId: state.current.songId, title: state.current.title, artist: state.current.artist };
  return celebrationBed(state) ?? { kind: 'none' };
}

/**
 * A Celebration's own music, once the song before it has washed out: the engine then has no `current` song, and its
 * `celebration` says what plays instead (show.ts startCelebrationMusic): a Line's Winning song looping its hook (it
 * landed in this round, so the landings name it), or the victory track; or, on the last card's plaque before it, the
 * victory track «Celebrem!» already started (F77, `check.victory`: one with its own fanfare). Null outside a Celebration
 * and its plaque, while a song is still current, or for a Winning song the landings don't name. (A Celebration's «Ara
 * sona» said «No sona cap cançó» while its Winning song played on, on both hosts: the console read `current` alone; and
 * on the plaque while the Mario Kart track played.)
 */
export function celebrationBed(state: ShowState): Extract<NowSound, { kind: 'song' } | { kind: 'music' } | { kind: 'playlist' }> | null {
  if (state.current) return null;
  const plaque = state.check?.victory;
  if (plaque) return victorySound(plaque.track);
  const c = state.celebration;
  if (!c) return null;
  if (c.music === 'victory') return victorySound(c.track);
  const won = c.music === 'winningSong' ? state.landings.find((l) => l.songId === c.winningSongId && !l.undone) : null;
  return won ? { kind: 'song', songId: won.songId, title: won.title, artist: won.artist } : null;
}

/** The victory track by its name and cover once the engine has started it, as the Break's tracks are; until then
 *  «Música de celebració». */
function victorySound(track: VictoryTrackInfo | null | undefined): Extract<NowSound, { kind: 'music' } | { kind: 'playlist' }> {
  return track ? { kind: 'playlist', title: track.title, artist: track.artist ?? '', cover: track.cover } : { kind: 'music', music: 'victory' };
}

/**
 * Which full «Ara sona» panels open the column (App.svelte, D196): IntervalMusic while a playlist plays (`intervalMusic`),
 * NowPlaying in play and a Celebration, and at the doors only while no playlist plays, so the doors never show two
 * «Ara sona» (one of them «No sona cap cançó»). In play before the first Spin both show: NowPlaying holds the ring. A
 * round's Shuffle and the wait for its first song (a round's start once no longer introduced) look like that play
 * screen (the user's F60), NowPlaying included.
 */
export function nowPanels(state: ShowState, scene: ShowScene): { music: boolean; song: boolean } {
  const music = state.intervalMusic != null;
  const shuffled = scene === 'roundStart' && state.intro == null;
  return { music, song: scene === 'play' || scene === 'celebration' || shuffled || (scene === 'before' && !music) };
}

/** The throw song NowPlaying names (D138): one playing with no song, no music instead and no playlist under it (at the
 *  doors; IntervalMusic names one over a playlist). */
export function soloThrow(state: ShowState, instead: InsteadMusic | 'pause' | null): ShowState['throwSong'] {
  const thrown = state.throwSong;
  return thrown?.playing && !state.current && !instead && state.intervalMusic == null ? thrown : null;
}
