// The home's empty states. «Afegeix els teus cartrons» (D290, 28 Nov; the user: «no banner, simply 2 floating buttons centred and
// a text», EmptyCards) on a phone that follows no card: on Cartrons always, and on Historial while the round has no
// song to list. Before anything has sounded both views would show it, so it shows once, under the switch, and stays
// put while the views slide (`shared`; the user, 4 Dec, B1: "Can we make that that content is fixed and changing tab
// doesnt move it?"). On Historial with cards and no song yet, the view teaches what it will hold (`teach`, HistoryEmpty;
// the user, 4 Dec, B3, in place of «Encara no ha sonat cap cançó»). A phone whose cards all sit out this round («No
// juguen en aquesta quina») is not empty. Pure.
import type { AraView } from './tabs.ts';

export type HomeEmpty = 'shared' | 'addCards' | 'teach';

/** What `view` shows in place of its content, or null when it has content. */
export function homeEmpty(view: AraView, cardCount: number, songCount: number): HomeEmpty | null {
  if (cardCount === 0 && songCount === 0) return 'shared';
  if (view === 'cartrons') return cardCount === 0 ? 'addCards' : null;
  return songCount === 0 ? 'teach' : null;
}
