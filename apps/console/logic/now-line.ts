// «Ara sona» in one line (D196, D199), where the full panel has no room: over the claim pad, over the finalists' pad,
// over Cerca while its box has the focus, and on the Check board (the Consola-Comprovacio-Revisio board's line). It
// names what sounds now, the first that applies:
//   - a throw song playing over everything («Llançament», «Tempesta»);
//   - the playlist of the breaks, of Pausa or of the end (`intervalMusic`), once its track is known, with its cover (F23);
//   - in a Check, the Hold music that plays with it (F77, `check.music`): the victory track (its plaque's, or the
//     Celebration's a late Claim interrupted) or a fail song (the last card's on its fail cue, or an earlier fail's),
//     named with its cover once the engine says which, else by its mood;
//   - the music played instead of the song (the ring's `holdMusic`, as NowPlaying names it): the fail song by its name
//     and cover once the room hears it (F77, `holdMusicTrack`), else «Música d'error» (or «Música d'espera»);
//   - the round's song (`current`);
//   - a Celebration's own music once the song before it has gone (celebrationBed): its Winning song, or the
//     victory track (named, with its cover, once the engine says which: F23); also with no Celebration on, as the
//     engine's `celebrationMusicPlaying` says (a cancelled Spin brings it back, D367);
//   - an intro's track, named once the room hears it, from the intro through its Shuffle to the first Spin;
//   - nothing.
// In a Check, the music from before it keeps playing far down (D118, D191): `low`; the Hold music with it is low only as
// the engine says (`check.music.low`: a track the cue started plays at its level, and nothing is ducked before the first
// reveal). Never in Pausa: its own set plays then, at its own level (the 0.1.9 verify).
// At its right, an indicator (the questions page's Q3, the user's (b)): the play status, as the big panel's ring shows
// it, small and with no text (`lineStatus`). Pure.
import type { HoldTrackInfo, ShowScene, ShowState, ThrowSong } from '@quina/protocol';
import type { Catalog } from '../../../packages/ui/data/catalog.ts';
import type { RingState } from './now-ring.ts';

/** The music the ring says plays instead of the song (NowPlaying's `music`). */
export type InsteadMusic = 'hold' | 'error';

export type NowSound =
  /** A throw song, with its cover (F48: Flying Free's, or null when its file has none). */
  | { kind: 'throw'; song: ThrowSong; title: string; artist: string; cover: string | null }
  /** A music track: a set's (the Break's, Pausa's, the end's), or a Hold music track (a victory track, a fail song). */
  | { kind: 'playlist'; title: string; artist: string; cover: string | null }
  | { kind: 'music'; music: InsteadMusic | 'victory' }
  | { kind: 'song'; songId: number; title: string; artist: string }
  | { kind: 'none' };

export interface NowLineView {
  sound: NowSound;
  /** Far down under the Check (D118, D191). */
  low: boolean;
}

export function nowLine(state: ShowState, scene: ShowScene, instead: InsteadMusic | null, catalog?: Catalog | null): NowLineView {
  return { sound: nowSound(state, instead, catalog), low: scene === 'check' && !state.pause && (state.check?.music?.low ?? true) };
}

/**
 * The line's indicator (Q3, the user's note: "an indicator on the right, like the play status on the normal playing
 * now, but for this version and state. no text needed"): the ring's state, as NowPlaying's ring shows it (the claim
 * pad's Aguanta, a Check, its Pausa, auto-advance counting down while Cerca has the focus), and in a Check `low` while
 * the music from before it plays far down, which the line said as «baixa, d'abans de la comprovació». Null while the
 * ring would only wait, its centre a dash (`waiting`: nothing to say).
 */
export type LineStatus = RingState | 'low';

export function lineStatus(view: NowLineView, ring: RingState): LineStatus | null {
  if (view.low) return 'low';
  return ring === 'waiting' ? null : ring;
}

function nowSound(state: ShowState, instead: InsteadMusic | null, catalog?: Catalog | null): NowSound {
  const thrown = state.throwSong;
  if (thrown?.playing) return { kind: 'throw', song: thrown.song, title: thrown.title, artist: thrown.artist, cover: thrown.cover };
  const track = state.intervalMusic?.track;
  if (track) return { kind: 'playlist', title: track.title, artist: track.artist, cover: track.cover };
  const withCheck = state.check?.music;
  if (withCheck) return holdTrackSound(withCheck.mood === 'celebration' ? 'victory' : 'error', withCheck.track);
  if (instead) return holdTrackSound(instead, holdMusicNamed(state, instead));
  if (state.current) return { kind: 'song', songId: state.current.songId, title: state.current.title, artist: state.current.artist };
  return musicBed(state, catalog) ?? { kind: 'none' };
}

/** What plays with no song and no Hold music: a Celebration's own music (celebrationBed), else an intro's track. */
export function musicBed(state: ShowState, catalog?: Catalog | null): ReturnType<typeof celebrationBed> {
  const intro = state.introTrack;
  return celebrationBed(state, catalog) ?? (intro && !state.current ? { kind: 'playlist', title: intro.title, artist: intro.artist ?? '', cover: intro.cover } : null);
}

/**
 * A Celebration's own music, once the song before it has washed out: the engine then has no `current` song, and its
 * `celebration` says what plays instead (show.ts startCelebrationMusic): a Line's Winning song, from its hook to its end, then Repeated (it
 * landed in this round, so the landings name it), or the victory track. With no Celebration on, `celebrationMusicPlaying`
 * says so when that music still plays: a cancelled Spin or Back brings it back (D367), and the console said «No sona cap
 * cançó» over the victory track (the 0.1.8 verify). Null when neither says so, while a song is still current, or for a
 * Winning song the landings don't name. (A Celebration's «Ara sona» said «No sona cap cançó» while its Winning song
 * played on, on both hosts: the console read `current` alone.)
 */
export function celebrationBed(state: ShowState, catalog?: Catalog | null): Extract<NowSound, { kind: 'song' } | { kind: 'music' } | { kind: 'playlist' }> | null {
  const c = state.celebration ?? state.celebrationMusicPlaying;
  if (!c || state.current) return null;
  if (c.music === 'victory') return holdTrackSound('victory', c.track);
  const id = c.music === 'lastReveal' ? c.lastRevealId ?? c.winningSongId : c.winningSongId;
  const won = state.landings.find((l) => l.songId === id && !l.undone);
  const song = won ?? (id != null ? catalog?.songs.get(id) : null);
  return song && id != null ? { kind: 'song', songId: id, title: song.title, artist: song.artist } : null;
}

/**
 * The fail song that plays instead of the song, by its name once the room hears it (F77, the engine's `holdMusicTrack`):
 * what NowPlaying and NowLine name for the ring's Hold music. Null in Pausa (its own set plays) and while it is unnamed.
 */
export function holdMusicNamed(state: ShowState, instead: InsteadMusic | 'pause' | null): HoldTrackInfo | null {
  return instead && instead !== 'pause' ? (state.holdMusicTrack ?? null) : null;
}

/** A Hold music track (the victory track, a fail song) by its name and cover once the engine has said which, as the
 *  Break's tracks are; until then, or with no title in its file, by its mood: «Música de celebració», «Música d'error». */
function holdTrackSound(music: InsteadMusic | 'victory', track: HoldTrackInfo | null | undefined): Extract<NowSound, { kind: 'music' } | { kind: 'playlist' }> {
  return track ? { kind: 'playlist', title: track.title, artist: track.artist ?? '', cover: track.cover } : { kind: 'music', music };
}

/**
 * Which full «Ara sona» panels open the column (App.svelte, D196): IntervalMusic while a playlist plays (`intervalMusic`),
 * NowPlaying in play and a Celebration, and at the doors only while no playlist plays, so the doors never show two
 * «Ara sona» (one of them «No sona cap cançó»). In play before the first Spin both show: NowPlaying holds the ring. A
 * round's Shuffle and the wait for its first song (a round's start once no longer introduced) look like that play
 * screen (the user's F60), NowPlaying included.
 */
export function nowPanels(state: ShowState, scene: ShowScene): { music: boolean; song: boolean } {
  const music = state.intervalMusic != null || state.musicStopped === true;
  const shuffled = scene === 'roundStart' && state.intro == null;
  return { music, song: scene === 'play' || scene === 'celebration' || shuffled || (scene === 'before' && !music) };
}

/** The throw song NowPlaying names (D138): one playing with no song, no music instead and no playlist under it (at the
 *  doors; IntervalMusic names one over a playlist). */
export function soloThrow(state: ShowState, instead: InsteadMusic | 'pause' | null): ShowState['throwSong'] {
  const thrown = state.throwSong;
  return thrown?.playing && !state.current && !instead && state.intervalMusic == null ? thrown : null;
}
