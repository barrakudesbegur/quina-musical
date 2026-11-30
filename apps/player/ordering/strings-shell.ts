// The ordering words the app needs before ordering itself loads (D401; strings.ts's `O` has every word, these
// included): the corners, the Info drawer, the ready pill, Ajustos's table row, the table link's toast, and the button
// presets in actions.ts the corner's look comes with. Kept apart so the player's first download carries these, and the
// rest of `O` comes with ordering's own chunk (live.ts). A screen imports `O` from strings.ts, never this.
import { S } from '../strings.ts';

/** The words for an order's state in the corner's accessible name (`cornerBarOrder`). */
export type CornerOrderWord = 'ready' | 'onItsWay' | 'placed' | 'toPay';

const CORNER_STATES = { ready: 'llesta', onItsWay: 'de camí', placed: 'rebuda', toPay: 'per pagar' } as const satisfies Record<CornerOrderWord, string>;

export const SHELL_O = {
  /** The left corner's label; the Info drawer's title. */
  cornerInfo: 'Info',
  /** The right corner's label; the bar drawer's title. */
  cornerBar: 'Barra',
  /** The corners' `<nav>` (replaces «Premis i horari»). */
  cornersLabel: 'Info i barra',
  /** The corner's name with items in the cart. */
  cornerBarCart: (c: number) => `Barra: ${String(c)} a la cistella`,
  /** The corner's name with an open order. */
  cornerBarOrder: (n: number | null, state: CornerOrderWord) =>
    n === null ? `Barra: comanda ${CORNER_STATES[state]}` : `Barra: comanda ${String(n)}, ${CORNER_STATES[state]}`,
  cornerStates: CORNER_STATES,
  /** The Info drawer's tabs (the app's own names for the two views). */
  infoTabs: { premis: S.prizesTitle, horari: S.scheduleTitle },
  infoTabsLabel: 'Què vols veure',
  reorder: 'Repeteix',
  reorderAgain: 'Torna a demanar',
  chip18: '+18',
  soldOut: 'Esgotat',
  choose: 'Tria',
  retry: 'Torna-ho a provar',
  seeMenu: 'Veure el menú',
  orderLaterSub: 'Pagues en rebre-ho',
  orderTitlePending: 'La teva comanda',
  cancelYes: 'Sí, cancel·la-la',
  cancelNo: 'No, la vull',
  addTheCard: 'Afegeix el cartró',
  addTheCardSub: 'Escaneja’l o escriu-ne el número',
  readyPill: (n: number) => `La ${String(n)} és llesta!`,
  onTheWayPill: (n: number) => `La ${String(n)} és de camí`,
  pillSubPickup: 'Passa a la barra',
  pillSubDelivery: 'Te la portaran',
  pillLabel: (n: number) => `Comanda ${String(n)} llesta. Obre-la`,
  tableRow: 'La teva taula',
  tableNone: 'Cap',
  tableUnknown: 'No trobem aquesta taula.',
  tableSaved: 'Taula desada',
} as const;
