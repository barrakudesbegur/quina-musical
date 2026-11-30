// Which buttons the thumb cluster shows, and where (the Consola-Joc and Consola-Llancament-Tempesta boards). Pure.
//   - play, a round's start, a Celebration: «Enrere» and «Comprovar» on top, Parlem and Aguanta, Següent at the bottom.
//     At a round's start, once the round is introduced, «Barreja» takes Següent's place (the user's F2, 29 Nov: the
//     main action, A's default) until the Shuffle is drawn; then Següent, for the first song. After a Bingo (or the
//     last card standing) «Passa al descans» takes it (F22), except after the night's last round (below);
//     In the night's last round «Tempesta» (the corn-seed storm, D155) joins the top row, between «Enrere» and
//     «Comprovar» on the play screen and between «Enrere» and «Revisió manual» in its Check (CheckPanel). Not in the last
//     round's Celebration (U138: today's behaviour);
//   - a break (D195): «Introducció» («següent quina», F47) is the big button. «Llançament» is a slim line along the top, where «Enrere»
//     and «Comprovar» were: neither can act in a break (the engine takes no claim and no Enrere there), so they go;
//   - the end (D194, D199): «Tempesta» alone in the big place, under Parlem and Aguanta; no «Enrere» or «Comprovar»;
//   - the night's last round's Celebration of its Quina (D364; a Bingo, or the last card standing): «Acabar la nit» in
//     Següent's place, a long press so a stray tap can't end the night (the Wii's A does nothing there:
//     logic/default-action.ts). A Line's Celebration keeps Següent (back to the round), in every round;
//   - before the night (D304): «Començar la nit» is the big button, a tap only (the Wii's A does nothing there:
//     logic/default-action.ts). «Llançament» is the slim line along the top, as in a break: «Enrere» and «Comprovar»
//     can't act before the night either (nothing has played).
import type { ShowScene, ThrowSong, WinKind } from '@quina/protocol';

export interface ClusterLayout {
  /** «Enrere» and «Comprovar» in the top row. */
  backAndClaim: boolean;
  /** A throw song's slim line along the top, in their place (a break), or null. */
  line: ThrowSong | null;
  /** «Tempesta» in the top row, between «Enrere» and «Comprovar» (the night's last round), or null. */
  top: ThrowSong | null;
  /** The big bottom place: Següent, «Barreja» (a round introduced, F2), «Passa al descans» (a Bingo's Celebration,
   *  F22), «Introducció» (a break), «Començar la nit» (the doors), «Acabar la nit» (the last round's Celebration,
   *  D364), or a throw song's button. */
  big: 'next' | 'shuffle' | 'interval' | 'roundIntro' | 'nightStart' | 'nightEnd' | ThrowSong;
}

/** `celebration`: the Celebration's kind, in that scene (`flow.celebration.kind`); `introduced`: in a round's start, the
 *  round is introduced and not shuffled yet (`flow.intro`, the scene rules' SceneContext.introduced). */
export function clusterLayout(scene: ShowScene, lastRound: boolean, celebration: WinKind | null = null, introduced = false): ClusterLayout {
  switch (scene) {
    case 'before':
      return { backAndClaim: false, line: 'throw', top: null, big: 'nightStart' };
    case 'interval':
      return { backAndClaim: false, line: 'throw', top: null, big: 'roundIntro' };
    case 'after':
      return { backAndClaim: false, line: null, top: null, big: 'storm' };
    case 'play':
    case 'check':
      return { backAndClaim: true, line: null, top: lastRound ? 'storm' : null, big: 'next' };
    case 'celebration':
      return { backAndClaim: true, line: null, top: null, big: celebration === null || celebration === 'line' ? 'next' : lastRound ? 'nightEnd' : 'interval' };
    case 'roundStart':
      return { backAndClaim: true, line: null, top: null, big: introduced ? 'shuffle' : 'next' };
  }
}

/** The throw songs a layout shows (each is on screen once at most). */
export function shownThrowSongs(layout: ClusterLayout): ThrowSong[] {
  return [layout.line, layout.top, layout.big].filter((b): b is ThrowSong => b === 'throw' || b === 'storm');
}
