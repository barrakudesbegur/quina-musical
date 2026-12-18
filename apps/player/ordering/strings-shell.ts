// The ordering words the app needs before ordering itself loads (D401; strings.ts's `O` has every word, these
// included): the corners, the Info drawer, the live order pill and the drawers' banner, Ajustos's table row, the table
// link's toast, and the button presets in actions.ts the corner's look comes with. Kept apart so the player's first
// download carries these, and the rest of `O` comes with ordering's own chunk (live.ts). A screen imports `O` from
// strings.ts, never this.
import { S } from '../strings.ts';

/**
 * An order number after «el», as Catalan says it: elided before a number read with a vowel first, 1 («u»), 11
 * («onze») and 11 000–11 999 («onze mil»): «l’1», «l’11»; else «el 23», the article kept with the number by a no-break
 * space, so a line never ends on «el» with the number alone on the next one.
 */
export function theNumber(n: number): string {
  const elides = n === 1 || n === 11 || Math.floor(n / 1000) === 11;
  return elides ? `l’${String(n)}` : `el\u00a0${String(n)}`;
}

export const SHELL_O = {
  /** The left corner's label; the Info drawer's title. */
  cornerInfo: 'Info',
  /** The right corner's label; the bar drawer's title. */
  cornerBar: 'Barra',
  /** The corners' `<nav>` (replaces «Premis i horari»). */
  cornersLabel: 'Info i barra',
  /** The corner's name with items in the cart. */
  cornerBarCart: (c: number) => `Barra: ${String(c)} a la cistella`,
  /** The Info drawer's tabs (the app's own names for the two views). */
  infoTabs: { premis: S.prizesTitle, horari: S.scheduleTitle },
  infoTabsLabel: 'Què vols veure',
  reorder: 'Repeteix',
  reorderAgain: 'Torna a demanar',
  soldOut: 'Esgotat',
  choose: 'Tria',
  retry: 'Torna-ho a provar',
  seeMenu: 'Veure el menú',
  orderTitlePending: 'La teva comanda',
  cancelYes: 'Sí, cancel·la-la',
  cancelNo: 'No, la vull',
  addTheCard: 'Afegeix el cartró',
  // ---- Orders in parts (comandes ADR 0010; UX.md § 4.7.1): the words the pill and the Order page share ------------
  /** Where a part is, as a label before its names («Llest: Birra»): colon forms, so nothing agrees in gender. */
  stageWithYou: 'Ja tens',
  stageOnItsWay: 'De camí',
  stageReady: 'Llest',
  stagePickup: 'Passa a recollir',
  /** Not «Es prepara» (the user, 5 Dec: "Es prepara" is incorrect and confusing, i prefer … "En preparacio").
   * Also «Encara en preparació», and «De nou en preparació» when a station undoes «ready». */
  stageMaking: 'En preparació',
  /** «Llest: Birra», «Ja tens: Birra i Bikini». */
  partOf: (stage: string, names: string) => `${stage}: ${names}`,
  /** Two names; more than two, the first and how many more («Birra i 2 més»). */
  namesTwo: (a: string, b: string) => `${a} i ${b}`,
  namesMore: (a: string, c: number) => `${a} i ${String(c)} més`,
  // ---- The live order pill (UX.md § 5.2) ------------------------------------------------------------------------------
  /**
   * The compact pill's status word, one per moment (the user, 4 Dec: "It is very empty in the center. We could show the
   * status"): at most about 11 characters, to fit between the sticker and the number at 360 px.
   */
  pillWordToPay: 'Per pagar',
  /** A Bizum request waiting in the bank's app, or a payment on the bank's page being confirmed (P6: never «Per pagar» then). */
  pillWordPaying: 'Pagant',
  pillWordMaking: 'En marxa',
  pillWordPickup: 'A la barra!',
  pillWordReady: 'A punt',
  pillWordOnItsWay: 'De camí',
  pillWordAllYours: 'Gaudeix!',
  pillWordCancelled: 'Cancel·lada',
  pillWordExpired: 'Caducada',
  /** Who the order is, in the pill's name and the status region's sentence. */
  pillTitle: (n: number) => `Comanda ${String(n)}`,
  pillTitlePending: 'La teva comanda',
  /** A pickup's alert: walk to the bar and say the number. */
  pillSayNumber: (n: number) => `Passa a la barra i digues ${theNumber(n)}`,
  /** The same with no number yet (also the Order page's status then: logic/order-view.ts). */
  pillSubPickup: 'Passa a la barra',
  /** A delivery's: it's brought (never read as «walk to the bar»). */
  pillBrought: 'T’ho portaran',
  pillArrivesTable: (t: string) => `Arriba a la taula ${t}`,
  pillArrives: 'Arriba ara',
  // ---- A pickup a member brings instead (D497, comandes ADR 0014): comandes's rule says «No t'hem vist» only when
  // something of it had waited ready a minute (packages/comandes broughtAfterWaiting); a place as the player typed it.
  /** The Order page's line, the pill's and the «Ara» card's: «Te la portem a la taula B3». */
  broughtTable: (t: string) => `Te la portem a la taula ${t}`,
  /** «Te la portem: vora la porta». */
  broughtPlace: (place: string) => `Te la portem: ${place}`,
  /** Where to, unknown to this client: the alert's headline, alone. */
  broughtTitle: 'Te la portem',
  /** «No t’hem vist: te la portem a la taula B3». */
  missedTable: (t: string) => `No t’hem vist: te la portem a la taula ${t}`,
  /** «No t’hem vist. Te la portem: vora la porta». */
  missedPlace: (place: string) => `No t’hem vist. Te la portem: ${place}`,
  /** The pill's alert's sub-line under «Te la portem» (the push's words): «A la taula B3», «No t’hem vist: a la taula B3». */
  broughtWhereTable: (t: string, missed: boolean) => `${missed ? 'No t’hem vist: a' : 'A'} la taula ${t}`,
  /** A place: as typed, «No t’hem vist. Vora la porta». */
  broughtWherePlace: (place: string, missed: boolean) => `${missed ? 'No t’hem vist. ' : ''}${place.charAt(0).toLocaleUpperCase('ca')}${place.slice(1)}`,
  /** Where to, unknown, after «No t’hem vist». */
  broughtWhereMissed: 'No t’hem vist',
  /** What's still made, after the news: «Bikini, després». */
  pillLater: (names: string) => `${names}, després`,
  // ---- An order held until it's paid (comandes's `hold`): what happens instead of «La barra la prepara» ------------
  /**
   * The order says where the player is (a delivery, or a pickup with its table or place: packages/comandes
   * `collectedWhereTheyAre`): somebody comes to collect. The Order page's status, the row's line and the pill's name
   * (comandes's words).
   */
  heldThere: 'Ara passem a cobrar-te',
  /** A pickup that doesn't say where they are: the player pays at the bar. */
  heldAtBar: 'Paga-la a la barra',
  /** Under either: what happens then. Never why it waits. */
  heldThen: 'Quan estigui pagada, la preparem.',
  pillCancelled: (n: number) => `Comanda ${String(n)} cancel·lada`,
  pillCancelledPending: 'Comanda cancel·lada',
  pillBarSays: (reason: string) => `La barra diu: ${reason}`,
  pillCancelledSub: 'Toca-la per veure-ho',
  pillExpired: 'Comanda caducada',
  pillExpiredSub: 'No s’ha pagat a temps',
  /** A station undid «ready» (the alert's headline before the names): «De nou en preparació: Estrella». */
  pillBackToMaking: 'De nou en preparació',
  /** Nothing to do yet: the player will hear when it's ready. */
  pillWeTellYou: 'T’avisarem',
  /** The pill's name while an alert holds it open until the player looks: what a tap does. */
  pillTapToSee: 'Toca per veure-la.',
  /** …and how many more alerts wait behind it (the «+1» on its sticker). */
  pillWaiting: (c: number) => (c === 1 ? 'Hi ha un altre avís.' : `Hi ha ${String(c)} avisos més.`),
  pillToPay: (title: string) => `${title}: per pagar`,
  pillPaying: (title: string) => `${title}: pagant`,
  pillAllYours: (title: string) => `${title}: ja ho tens tot`,
  /** The pill's accessible name: its sentences, then what a tap does. */
  pillName: (parts: readonly string[]) => `${parts.join('. ')}. Obre-la.`,
  /** The status region's sentence for an alert. */
  pillSentence: (parts: readonly string[]) => `${parts.join('. ')}.`,
  /** The «+1» disc beside the pill: how many more orders are open; it opens Comandes. */
  pillMore: (c: number) => (c === 1 ? 'Una comanda més. Obre Comandes.' : `${String(c)} comandes més. Obre Comandes.`),
  /** The drawers' banner's only action. */
  bannerSeeShort: 'Veure',
  bannerSee: (n: number) => `Veure la comanda ${String(n)}`,
  bannerSeePending: 'Veure la comanda',
  tableRow: 'La teva taula',
  tableNone: 'Cap',
  tableUnknown: 'No trobem aquesta taula.',
  tableSaved: 'Taula desada',
} as const;
