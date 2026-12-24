// Which buttons the thumb cluster shows, and where (the Consola-Joc and Consola-Llancament-Tempesta boards). Pure.
//   - play, a Check, a Celebration, and a round's Shuffle and after it until its first song (the user's F60, 30 Nov: the
//     Shuffle looks like the play screen after it): «Enrere» and «Comprovar» on top, Parlem and Aguanta, Següent at the
//     bottom. After a Bingo (or the last card standing) «Passa al descans» takes Següent's place (F22), except after the
//     night's last round (below). In the night's last round «Tempesta» (the corn-seed storm, D155) joins the top row,
//     between «Enrere» and «Comprovar» on the play screen and in its Celebration (D642), and between «Enrere» and
//     «Revisió manual» in its Check (CheckPanel);
//   - a round's intro, once it's introduced and before its Shuffle (F56, F59): «Enrere» (held, back to the doors or
//     the previous break) and, where «Comprovar» was, Pausa held
//     (no Parlem there); the Efectes pads where Parlem and Aguanta were; «Barreja» as the big button (F2: the main
//     action, A's default). Nothing disabled shows: no Comprovar, no Aguanta, no Enrere after a test jump;
//     The night's first intro opens with the Welcome: the same, with «Premis de la Quina 1» as the big button, which goes
//     on to that round's prizes; Enrere goes back to the doors, and from the prizes to the Welcome;
//   - a break (D195, F55): Parlem and «Llançament» side by side along the top, as short as each other; the Efectes pads
//     where Parlem and Aguanta were (no Aguanta: the Break refuses it, D399); «Introducció» is the big button. «Enrere» and
//     «Comprovar» can't act there (the engine takes no claim and no Enrere in a break);
//   - the doors (D304): «Guió de la nit» a slim line along the top, Parlem and Aguanta, «Començar la nit» the big button, a
//     tap only (the Wii's A does nothing there: logic/default-action.ts); «Enrere» and «Comprovar» can't act before the
//     night (nothing has played);
//   - the end (D194, D199): «Tempesta» alone in the big place, under Parlem and Aguanta; no «Enrere» or «Comprovar»;
//   - the night's last round's Celebration of its Quina (D364; a Bingo, or the last card standing): «Acabar la nit» in
//     Següent's place, a long press so a stray tap can't end the night (the Wii's A does nothing there:
//     logic/default-action.ts). A Line's Celebration keeps Següent (back to the round), in every round.
import type { ShowScene, ThrowSong, WinKind } from '@quina/protocol';

/** The cluster's arrangement (console.css's `data-layout`):
 *  - play: [Enrere][Comprovar] / [Parlem][Aguanta] / big;
 *  - intro: [Enrere][Pausa held] / Efectes / big (F59);
 *  - break: [Parlem][«Llançament»], short / Efectes / big (F55);
 *  - doors: «Guió de la nit» / [Parlem][Aguanta] / big;
 *  - end: [Parlem][Aguanta] / big. */
export type ClusterShape = 'play' | 'intro' | 'break' | 'doors' | 'end';

export interface ClusterLayout {
  shape: ClusterShape;
  /** «Enrere» at the top left: in play, and at an intro with a return destination. */
  back: boolean;
  /** The opening script or the break’s song beside Parlem. */
  line: 'script' | 'throw' | null;
  /** «Tempesta» in the top row, between «Enrere» and «Comprovar» (the night's last round: D155, D642), or null. */
  top: ThrowSong | null;
  /** The big bottom place: Següent, «Premis de la Quina 1» (the Welcome), «Barreja» (a round introduced, F2), «Passa al descans» (a Bingo's Celebration,
   *  F22), «Introducció» (a break), «Començar la nit» (the doors), «Acabar la nit» (the last round's Celebration,
   *  D364), or a throw song's button. */
  big: 'next' | 'toPrizes' | 'shuffle' | 'interval' | 'roundIntro' | 'nightStart' | 'nightEnd' | ThrowSong;
}

/** «Comprovar» shows (play). */
export const showsClaim = (layout: ClusterLayout): boolean => layout.shape === 'play';
/** Parlem shows (everywhere but a round's intro, F59). */
export const showsTalk = (layout: ClusterLayout): boolean => layout.shape !== 'intro';
/** Aguanta shows (play, the doors, the end: not where it can never act, F55, F59). */
export const showsStay = (layout: ClusterLayout): boolean => layout.shape === 'play' || layout.shape === 'doors' || layout.shape === 'end';
/** The Efectes pads in the middle (a break, a round's intro: F55, F59). */
export const showsEffects = (layout: ClusterLayout): boolean => layout.shape === 'break' || layout.shape === 'intro';

/** `celebration`: the Celebration's kind, in that scene (`flow.celebration.kind`); `introduced`: in a round's start, the
 *  round is introduced and not shuffled yet (`flow.intro`, the scene rules' SceneContext.introduced); `canReturn`: the
 *  intro can go back to the opening or the previous break; `welcome`: it is the night's first, still at its Welcome. */
export function clusterLayout(scene: ShowScene, lastRound: boolean, celebration: WinKind | null = null, introduced = false, canReturn = false, welcome = false): ClusterLayout {
  switch (scene) {
    case 'before':
      return { shape: 'doors', back: false, line: 'script', top: null, big: 'nightStart' };
    case 'interval':
      return { shape: 'break', back: false, line: 'throw', top: null, big: 'roundIntro' };
    case 'after':
      return { shape: 'end', back: false, line: null, top: null, big: 'storm' };
    case 'play':
    case 'check':
      return { shape: 'play', back: true, line: null, top: lastRound ? 'storm' : null, big: 'next' };
    case 'celebration':
      return { shape: 'play', back: true, line: null, top: lastRound ? 'storm' : null, big: celebration === null || celebration === 'line' ? 'next' : lastRound ? 'nightEnd' : 'interval' };
    case 'roundStart':
      return introduced ? { shape: 'intro', back: canReturn, line: null, top: null, big: welcome ? 'toPrizes' : 'shuffle' } : { shape: 'play', back: true, line: null, top: null, big: 'next' };
  }
}

/** The throw songs a layout shows (each is on screen once at most). */
export function shownThrowSongs(layout: ClusterLayout): ThrowSong[] {
  return [layout.line, layout.top, layout.big].filter((b): b is ThrowSong => b === 'throw' || b === 'storm');
}
