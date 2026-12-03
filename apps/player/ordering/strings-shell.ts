// The ordering words the app needs before ordering itself loads (D401; strings.ts's `O` has every word, these
// included): the corners, the Info drawer, the ready pill, Ajustos's table row, the table link's toast, and the button
// presets in actions.ts the corner's look comes with. Kept apart so the player's first download carries these, and the
// rest of `O` comes with ordering's own chunk (live.ts). A screen imports `O` from strings.ts, never this.
import { S } from '../strings.ts';

/**
 * The words for an order's state in the corner's accessible name (`cornerBarOrder`); `partReady` and `partOnItsWay`
 * for an order that comes in parts (comandes ADR 0010): only a part is ready, or on its way.
 */
export type CornerOrderWord = 'ready' | 'onItsWay' | 'placed' | 'toPay' | 'partReady' | 'partOnItsWay';

const CORNER_STATES = {
  ready: 'llesta',
  onItsWay: 'de camí',
  placed: 'rebuda',
  toPay: 'per pagar',
  partReady: 'una part llesta',
  partOnItsWay: 'una part de camí',
} as const satisfies Record<CornerOrderWord, string>;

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
  /** A word joiner after the hyphen: «escriu-ne» never breaks at it (it did, on the button at 360 px). */
  addTheCardSub: 'Escaneja’l o escriu-\u2060ne el número',
  readyPill: (n: number) => `La ${String(n)} és llesta!`,
  onTheWayPill: (n: number) => `La ${String(n)} és de camí`,
  pillSubPickup: 'Passa a la barra',
  pillSubDelivery: 'Te la portaran',
  pillLabel: (n: number) => `Comanda ${String(n)} llesta. Obre-la`,
  // ---- Orders in parts (comandes ADR 0010; UX.md § 4.7.1): the words the pill and the Order page share ------------
  /** Where a part is, as a label before its names («Llest: Birra»): colon forms, so nothing agrees in gender. */
  stageWithYou: 'Ja tens',
  stageOnItsWay: 'De camí',
  stageReady: 'Llest',
  stagePickup: 'Passa a recollir',
  stageMaking: 'Es prepara',
  /** «Llest: Birra», «Ja tens: Birra i Bikini». */
  partOf: (stage: string, names: string) => `${stage}: ${names}`,
  /** Two names; more than two, the first and how many more («Birra i 2 més»). */
  namesTwo: (a: string, b: string) => `${a} i ${b}`,
  namesMore: (a: string, c: number) => `${a} i ${String(c)} més`,
  /**
   * The pill's second line for a delivery's part: that it's brought, as the whole order's «Te la portaran» says (never
   * read as «walk to the bar»), then what still comes: «T’ho portaran · Bikini, després», «Arriba ara · Bikini, després».
   */
  pillPartSub: (brought: string, later: string | null) => (later === null ? brought : `${brought} · ${later}, després`),
  pillPartBrought: 'T’ho portaran',
  pillPartArrives: 'Arriba ara',
  /** The same for a pickup part: the walk matters more than what comes later. */
  pillPartSubPickup: (n: number) => `La ${String(n)} · Passa a la barra`,
  /** The pill's name for a part: «Comanda 23, una part llesta: Birra. Obre-la». */
  pillPartLabel: (n: number, state: string, names: string) => `Comanda ${String(n)}, ${state}: ${names}. Obre-la`,
  tableRow: 'La teva taula',
  tableNone: 'Cap',
  tableUnknown: 'No trobem aquesta taula.',
  tableSaved: 'Taula desada',
} as const;
