// Every word the ordering screens show (D401; apps/player/ordering/UX.md § 13), next to the app's own `S`: short,
// informal Catalan. The screens (agents F, G and H) only import these, and never type a string. `{n}` is an order
// number, `{t}` a table's label, `{x}` an amount already written by logic/money.ts (`euro`), `{c}` a count. The push
// notifications' words are @quina/protocol's (the cloud builds them), re-exported here so the in-app texts and the
// pushes stay one list. The words the app needs before ordering loads are strings-shell.ts's, spread in here.
import { ORDER_PUSH_STRINGS } from '../../../packages/protocol/order-push.ts';
import { SHELL_O, theNumber } from './strings-shell.ts';

/** Words as a sentence: a full stop after them unless they end with their own («A la barra!», «Cancel·lant…»). */
const sentence = (text: string): string => (/[.!?…]$/u.test(text) ? text : `${text}.`);

/** A price label as it reads inside a sentence: «Des de la Quina 4» → «des de la Quina 4». */
const lowerFirst = (text: string): string => text.charAt(0).toLocaleLowerCase('ca') + text.slice(1);

export const O = {
  // ---- 13.1 Corners and Info: strings-shell.ts (with the pill, the table row and the presets the corner needs) -----
  ...SHELL_O,

  // ---- 13.2 The bar drawer and the menu --------------------------------------------------------------------------
  barTabs: { menu: 'Menú', orders: 'Comandes' },
  barTabsLabel: 'Menú o comandes',
  /** The «Comandes» tab's count of open orders, for screen readers (the disc shows the number): «Comandes, 2 obertes». */
  ordersOpenCount: (c: number) => (c === 1 ? '1 oberta' : `${String(c)} obertes`),
  lastOrder: 'L’última:',
  reorderPartial: 'Alguna cosa ja no hi és.',
  adults: 'No venem alcohol a menors.',
  /** The «no one under eighteen» mark's name for screen readers (AdultsMark; the same words as comandes's). */
  adultsOnly: 'Només per a majors d’edat',
  from: (x: string) => `des de ${x}`,
  left: (c: number) => `Queden ${String(c)}`,
  unavailable: 'Ara no es ven',
  cardRate: (label: string) => label.replace(/^Des de la Quina (\d+)$/, 'Preu de la Quina $1'),
  cardHandover: (round: string) => `Pots jugar la ${round} quan rebis el cartró. Les línies que ja estiguin fetes no compten.`,
  cardBackSoon: 'Es torna a vendre quan s’acabi la quina.',
  addLabel: (name: string) => `Afegir ${name}`,
  lessLabel: (name: string) => `Treure ${name}`,
  moreLabel: (name: string) => `Afegir ${name}`,
  inCart: (c: number) => `${String(c)} a la cistella`,
  menuLoading: 'Carregant el menú…',
  menuError: 'No s’ha pogut carregar el menú.',
  menuEmpty: 'Ara no hi ha res a la venda.',

  // ---- 13.3 The product page -------------------------------------------------------------------------------------
  variantTitle: 'Quin?',
  pickOne: 'tria’n 1',
  pickUpTo: (m: number) => `tria’n fins a ${String(m)}`,
  pickAtLeast: (m: number) => `tria’n almenys ${String(m)}`,
  optional: 'opcional',
  pickFirst: 'Tria’n un primer',
  /**
   * A group waiting for one above it (4 Dec, the user's (e): one group at a time): «Primer tria l’alcohol» when the
   * group's name is a noun that takes «l’», else «Primer tria a dalt» (a question, «Amb què?», or no article to get
   * wrong).
   */
  pickBefore: (name: string | null) =>
    name !== null && /^[aeiouàèéíòóúh]/iu.test(name) && !name.endsWith('?') ? `Primer tria l’${name.toLocaleLowerCase('ca')}` : 'Primer tria a dalt',
  /** A folded group's summary button: what's picked, and that a tap changes it. */
  changePick: (group: string, names: string) => `${group}: ${names}. Canvia-ho`,
  noteLabel: 'Nota per a la barra',
  notePlaceholder: 'Per exemple: sense gel',
  qty: 'Quantitat',
  add: (x: string) => `Afegeix · ${x}`,
  save: (x: string) => `Desa · ${x}`,

  // ---- 13.4 The cart bar and the Cistella ------------------------------------------------------------------------
  cart: 'Cistella',
  cartLabel: (c: number, x: string) => `Cistella: ${String(c)} coses, ${x}. Obre-la`,
  cartStatus: (c: number, x: string) => `${String(c)} coses, ${x}`,
  cartEmpty: 'La cistella és buida',
  cartEmptyHint: 'Tria alguna cosa del menú.',
  edit: 'Canvia',
  /** A Cistella line's ✎ (the product page on that line): its name. */
  editLabel: (name: string) => `Canvia ${name}`,
  handoverTitle: 'Com t’ho donem?',
  /** «Com t'ho donem?»'s delivery card (UX.md Q12's (a)); where to bring it is its destination line's. */
  deliver: 'Te la portem',
  /** The destination line with a table saved. */
  atTable: (t: string) => `A la taula ${t}`,
  /** The destination line with nothing saved: it opens the picker. */
  pickWhere: 'Tria on ets',
  atBar: 'A la barra',
  /**
   * The location line's title (D499: every order says where the player is; 4 Dec, the user: not "where you want the
   * order" but "where are you sitting or where can we find you"), also the table map's title from the Cistella.
   */
  whereTitle: 'On et trobem?',
  nameTitle: 'Com et cridem?',
  nameOptional: 'opcional',
  namePlaceholder: 'El teu nom',
  payTitle: 'Com pagues?',
  /**
   * «Com pagues?»'s picture cards (18 Dec, comandes 142fbdc): a name each, in two groups, paid now on the phone and paid
   * when they get it («Quan la recullis» for a pickup that doesn't say where they are). Bizum's card shows its mark only
   * (its name for screen readers). Apple Pay and Google Pay go by their brands' own names (logic/pay-method.ts).
   */
  payBizum: 'Bizum',
  payCard: 'Targeta',
  payCash: 'Efectiu',
  payTerminal: 'Datàfon',
  whenNow: 'Ara, amb el mòbil',
  whenBrought: 'Quan te la portem',
  whenCollected: 'Quan la recullis',
  /** The line in the picked card's panel: where the card is paid, or who has the terminal. */
  payBankLine: 'A la pàgina segura del banc.',
  /** The bank's page takes Bizum too when it isn't asked from here. */
  payBankBothLine: 'Targeta o Bizum, a la pàgina segura del banc.',
  payStripeLine: 'Apple Pay, Google Pay o targeta, aquí mateix.',
  payTerminalThere: 'Et portem el datàfon.',
  payTerminalAtBar: 'Amb targeta, a la barra.',
  /** Paying now isn't possible under the minimum: the corner chip on «Bizum» and «Targeta». */
  minimumChip: (x: string) => `Mínim ${x}`,
  /**
   * Under it, picked, when the order will be collected before it's prepared (comandes's `payFirst`; checkout.ts
   * `payFirstNote`): what happens next, after why when it's not every order. As `heldThere` and `heldAtBar`: where the
   * order says the player is, or at the bar.
   */
  firstWeCollect: 'passem a cobrar-te i la preparem.',
  firstPayAtBar: 'paga-la a la barra i la preparem.',
  firstBig: (next: string) => `És una comanda gran: ${next}`,
  firstOwed: (next: string) => `Ja en tens per pagar: ${next}`,
  firstAlways: (next: string) => `${next.charAt(0).toLocaleUpperCase('ca')}${next.slice(1)}`,
  cardTitle: 'Dades de la targeta',
  stripeNote: 'El pagament el fa Stripe. No guardem la targeta.',
  total: 'Total',
  vatIncluded: 'IVA inclòs',
  /** Beside «Total» (D632, comandes c10bae0): «IVA inclòs, 0,23 €». */
  vatIncludedAmount: (x: string) => `IVA inclòs, ${x}`,
  /** The small print under the total: who sells, as Redsys asks a merchant's site to show while paying. */
  seller: (parts: readonly string[]) => `Ven: ${parts.join(' · ')}`,
  sellerTaxId: (id: string) => `NIF ${id}`,
  /** The small print's links: the legal drawer at the privacy policy, or at who sells. */
  privacyLink: 'Política de privadesa',
  whoSells: 'Qui ven',
  /**
   * The one button: what a tap does, and under it how much and how (its words follow «Com pagues?»): «Demanar i pagar» ·
   * «12,50 € amb Bizum». The amount under the words, so it fits a 320 px phone at 100 € and over too.
   */
  orderPay: 'Demanar i pagar',
  withBizum: 'amb Bizum',
  withCard: 'amb targeta',
  /** «Efectiu» and «Datàfon» alike: «12,50 € en rebre-la», a pickup «… en recollir-la». */
  onDelivery: 'en rebre-la',
  onPickup: 'en recollir-la',
  /**
   * An order left unpaid, «Efectiu» or «Datàfon» picked: the button in its panel sends it to the bar now (its done face
   * is «Enviada»), to pay when it's brought, or collected.
   */
  payLaterDelivery: 'Pagar quan me la portin',
  payLaterPickup: 'Pagar en recollir-la',
  sending: 'Enviant',
  paying: 'Pagant',
  reconnecting: 'Reconnectant',
  noConnection: 'Sense connexió',
  cantOrderNow: 'Ara no es pot demanar',
  removeCard: 'Treu el cartró per demanar',
  fixCart: 'Ajusta la cistella',

  // ---- 13.5 Who sells and the legal texts (4 Dec, the user: "a info link button that moves that info to a separate
  // drawer … the legal texts should also be provided via api"; comandes's `GET …/legal`) --------------------------
  /** The info link under the Cistella's total. */
  saleInfo: 'Qui ven i condicions',
  /** Its drawer's title (one short word: the documents inside have their own, «Qui ven», «Privadesa»). */
  legalTitle: 'Condicions',
  legalLoading: 'Carregant…',
  legalError: 'No s’han pogut carregar les condicions.',
  /** A link that leaves the app (a `https:` one in a legal text), for screen readers. */
  opensOutside: '(s’obre fora de l’app)',

  // ---- 13.6 Refusals and errors ----------------------------------------------------------------------------------
  priceChanged: 'Han canviat els preus. Revisa-ho.',
  cardPriceChanged: 'El preu del cartró ha canviat.',
  /**
   * A card left in the Cistella while a Quina was played carries on to the next ones (comandes ADR 0013): its line says
   * so, its new price label («Des de la Quina 4») after «ara és», lower-cased.
   */
  cardCarriedOn: (label: string, price: 'lower' | 'same' | 'higher') =>
    `El teu cartró ara és ${lowerFirst(label)}${price === 'lower' ? ', i costa menys' : price === 'higher' ? ', i costa més' : ''}.`,
  /** Any other line whose price label changed (no label now: the price alone). */
  labelChanged: (label: string | null) => (label === null ? 'El preu ha canviat.' : `Ara és ${lowerFirst(label)}.`),
  /** An order refused because a line's label changed since it showed (`priceChanged` with `lines`): «Cartró normal: ara és des de la Quina 4. Revisa-ho.» */
  relabelledRefusal: (name: string, label: string) => `${name}: ara és ${lowerFirst(label)}. Revisa-ho.`,
  soldOutLeft: (name: string, c: number) => `${name}: en queden ${String(c)}`,
  soldOutNone: (name: string) => `${name}: s’ha esgotat`,
  keepOnly: (c: number) => `Deixa’n ${String(c)}`,
  removeIt: 'Treu-ho',
  notOnSale: (name: string) => `${name} ara no es ven: treu-ho per demanar.`,
  paused: 'La barra està plena. Torna-ho a provar d’aquí a uns minuts.',
  resumed: 'Ja pots demanar!',
  unpaidLimit: 'Tens massa comandes per pagar. Paga aquesta ara.',
  // ---- comandes 1c59a49's `amountTooLow` (not in UX.md § 13 yet) ----
  /** Paying now under Stripe's minimum (`x`: «0,50 €», the refusal's `minimumCents`): cash or the terminal is offered. */
  amountTooLow: (x: string) => `Amb el mòbil, mínim ${x}. Tria efectiu o datàfon.`,
  // ---- end of comandes 1c59a49's `amountTooLow` ----
  notOpenYet: 'La barra encara no ha obert.',
  closedNow: 'La barra ha tancat. Gràcies!',
  closed: 'La barra està tancada.',
  slowDown: 'Espera un moment i torna-ho a provar.',
  checkCart: 'Alguna cosa no quadra. Revisa la cistella.',
  blocked: 'No pots demanar des d’aquest mòbil. Parla amb la barra.',
  failed: 'Alguna cosa ha fallat. Torna-ho a provar.',
  notSent: 'No s’ha pogut enviar. Torna-ho a provar.',
  cardDeclined: 'La targeta no ha passat. Prova’n una altra.',
  cardFunds: 'No hi ha prou saldo a la targeta.',
  cardExpired: 'La targeta ha caducat.',
  cardCvc: 'El CVC no és correcte.',
  payNotDone: 'No s’ha completat el pagament.',
  retryPay: (x: string) => `Tornar-ho a provar · ${x}`,
  letItGo: 'Deixa-ho estar',

  // ---- 13.7 Orders -----------------------------------------------------------------------------------------------
  ordersNow: 'Ara',
  ordersBefore: 'Abans',
  ordersEmpty: 'Encara no has demanat res.',
  ordersLoading: 'Carregant les comandes…',
  ordersThisPhone: 'Només hi surten les d’aquest mòbil.',
  orderTitle: (n: number) => `Comanda ${String(n)}`,
  /** Above the number on its disc (the user, 4 Dec: "dont say "El teu numero" it is too general, number of what?"). */
  orderNumberLabel: 'Número de comanda',
  waitingNumber: 'Esperant el número…',
  paid: 'Pagada',
  toPay: (x: string) => `Per pagar · ${x}`,
  refunded: 'Retornada',
  partRefunded: 'Part retornada',
  stepPlaced: 'Rebuda',
  /**
   * An order collected before it's prepared (comandes's `hold`, 4e997f2): its own step after «Rebuda», to come while it's
   * held, current once paid; then the status says it too, «Pagada» over «La barra ja la prepara.».
   */
  stepPaid: 'Pagada',
  stepReady: 'Llesta',
  stepOnTheWay: 'De camí',
  stepDelivered: 'Lliurada',
  stepCollected: 'Recollida',
  statusPaying: 'Pagant…',
  /** The Cistella's note over an order left unpaid (an order's page says it in two lines: `statusPendingOnly`, `rowExpires`). */
  statusPending: (m: number) => `Falta pagar-la · Caduca d’aquí a ${String(m)} min`,
  payIt: (x: string) => `Pagar ${x}`,
  statusPlaced: 'La barra ja la prepara.',
  /**
   * «Amb què pagaràs?» («Opcional»; comandes 142fbdc; logic/handover-payment.ts): in «Efectiu»'s panel, in the
   * Cistella and on the order page until it's paid. A tile per note and coin, a tap adds one («×2» on the tile), «−»
   * takes one back, or «Ho tinc just»; a line says why, then the change.
   */
  cashTitle: 'Amb què pagaràs?',
  cashOptional: 'Opcional',
  cashExact: 'Ho tinc just',
  /** A tile's name with its count («20 €, cap. Afegir-ne un»), and its «−». */
  cashAdd: (x: string, n: number) => `${x}, ${n === 0 ? 'cap' : String(n)}. Afegir-ne un`,
  cashRemove: (x: string) => `Treure’n un de ${x}`,
  cashWhy: 'Així et portem el canvi.',
  /** The live line: «Portes 40 €: et tornem 7,50 €», «Falten 2,50 €», «Just, sense canvi». */
  cashChange: (brought: string, back: string) => `Portes ${brought}: et tornem ${back}`,
  cashShort: (x: string) => `Falten ${x}`,
  cashJust: 'Just, sense canvi',
  statusReadyPickup: (n: number) => `Llesta! Passa a la barra i digues ${theNumber(n)}.`,
  statusReadyDelivery: 'Llesta! Te la portaran.',
  statusTakenTable: (t: string) => `De camí: arriba a la taula ${t}.`,
  statusTaken: 'De camí: arriba ara.',
  statusDelivered: 'Lliurada.',
  statusCollected: 'Recollida.',
  statusCancelledByYou: 'Cancel·lada. L’has cancel·lada tu.',
  statusRejected: (reason: string) => `Cancel·lada. La barra diu: ${reason}`,
  statusExpired: 'Caducada. No s’ha pagat a temps. No t’hem cobrat res.',
  cancelledStamp: 'Cancel·lada',
  cancelling: 'Cancel·lant…',
  whatYouOrdered: 'Has demanat',
  forName: (name: string) => `A nom de ${name}`,
  removedLine: 'Treta: no s’ha pogut comprovar l’edat',
  cancelOrder: 'Cancel·la la comanda',
  cancelHint: 'Pots fer-ho fins que estigui llesta i abans de rebre’n res.',
  cancelTitle: (n: number) => `Cancel·lar la comanda ${String(n)}?`,
  cancelTitlePending: 'Cancel·lar la comanda?',
  cancelPaidNote: 'Te’l retornem a la targeta.',
  cancelRefused: 'Ja és llesta: ja no es pot cancel·lar.',
  cancelNeedsBar: 'Demana-ho a la barra.',
  /**
   * Part of it is in the player's hands (comandes ADR 0010): where the cancel link was, and a cancel refused in a race.
   * Only a member can call the rest off (comandes: a manager's), so it names one.
   */
  cancelPartlyHandedOver: 'Ja tens una part: ja no es pot cancel·lar. Si no vols la resta, digues-ho a un membre.',

  // ---- 13.7.1 Orders in parts (comandes ADR 0010; UX.md § 4.7.1). The stage labels and the names are strings-shell's
  // (the pill uses them too). The headline says the newest thing, the sub-line what's still to come. ----
  /** The Order page's sections, top to bottom («Passa a recollir» / «De camí», «Llest», «En preparació», «Ja ho tens»). */
  sectionWithYou: 'Ja ho tens',
  /** A section's name with its count, for screen readers («Ja ho tens: 2»); the count is drawn rolling. */
  sectionLabel: (title: string, c: number) => `${title}: ${String(c)}`,
  /** The kicker over the steps while part is with the player: the steps follow what's still to come. */
  partsRest: 'La resta',
  /**
   * The chip beside it: what's still missing, in units (the user, 3 Dec). The names come counted by logic/line-name.ts:
   * one unit «Falta 1 Bikini»; more of one kind «Falten 2 Estrelles» («Falten 2 × Birra» while a name has no plural).
   */
  partsMissingOne: (name: string) => `Falta 1 ${name}`,
  partsMissing: (counted: string) => `Falten ${counted}`,
  /** Several kinds of thing. */
  partsMissingMany: (units: number) => `Falten ${String(units)} productes`,
  partArrivesTable: (t: string) => `Arriba a la taula ${t}.`,
  partArrives: 'Arriba ara.',
  partBrought: 'T’ho portaran.',
  partBroughtLater: 'T’ho portaran després.',
  partSayNumber: (n: number) => `A la barra, digues ${theNumber(n)}.`,
  partSayNumberNone: 'Passa a la barra.',
  partWeTellYou: 'T’avisarem.',
  partMaking: (names: string) => `En preparació: ${names}.`,
  /** The rest still being made 8 min after a part came: no time promised, a person to ask. */
  partStillMaking: (names: string) => `Encara en preparació: ${names}.`,
  partLate: 'Si triga massa, digues-ho a un membre.',
  partRestWithYou: 'La resta ja la tens.',

  // ---- 13.8 Notices, push, sound, the table ----------------------------------------------------------------------
  notify: 'Avisa’m quan sigui llesta',
  notifySub: 'Amb una notificació, encara que tanquis l’app',
  notifyOn: 'T’avisarem',
  notifyInstall: 'Instal·la l’app per rebre l’avís',
  notifyBlocked: 'Les notificacions estan bloquejades. Ho pots canviar a la configuració del navegador.',
  notifyFailed: 'No s’ha pogut activar l’avís.',
  soundOn: 'Activa el so',
  soundOnSub: 'Sonarà quan sigui llesta',
  ...ORDER_PUSH_STRINGS,
  tablePickerTitle: 'La teva taula',
  /** A table's name on the map (screen readers): «Taula B3», or the label alone when it already starts with «Taula». */
  tableName: (t: string) => (/^taula\b/iu.test(t) ? t : `Taula ${t}`),
  /** The picker's text field: a place typed instead of a table. */
  placeOption: 'Un altre lloc',
  placePlaceholder: 'Per exemple: vora la porta',
  /** Ajustos's picker only: clears the table or the place saved. */
  tableClear: 'Treu la taula',
  tablesLoading: 'Carregant les taules…',
  tablesError: 'No s’han pogut carregar les taules.',
  tablesEmpty: 'Encara no hi ha taules.',

  // ---- Agent F: the menu row's own tap target (its sticker and name open the product page) -------------------------
  /** The row's sticker and name: they open the product page (its options and the note). */
  openProduct: (name: string) => `Obre ${name}`,
  // ---- Agent G's additions (the Cistella and paying; UX.md § 4.5, § 3.4, § 7) -----------------------------------
  /** The order button while the phone has nowhere saved (D499: «Te la portem» and «A la barra» alike). */
  placeNeeded: 'Digues on ets',
  /** The order button after `rateLimited`, counting down. */
  waitSeconds: (s: number) => `Espera ${String(s)} s`,
  /** The order button's done face for an order paid at handover (`pay-button`: «Pagada» or «Enviada»). */
  sent: 'Enviada',
  /** Stripe.js didn't load (the button then says «Torna-ho a provar»). */
  payLoadFailed: 'No s’ha pogut carregar el pagament.',
  // ---- end of agent G's additions -----------------------------------------------------------------------------
  // ---- Agent H's additions (the Comandes tab, the Order page, «Avisa'm»): words UX.md § 13 left out -------------
  /** A past order's state word in «Abans» («21 · Lliurada · 9:47 pm»). */
  pastDelivered: 'Lliurada',
  pastCollected: 'Recollida',
  pastCancelled: 'Cancel·lada',
  pastExpired: 'Caducada',
  /** The stamp on an expired order (`order-cancel`'s slate «CADUCADA»). */
  expiredStamp: 'Caducada',
  /** The «PAGADA ✓» stamp (`paid-stamp`). */
  paidStamp: 'Pagada',
  /** `cancelled` by a member or by comandes itself, with no reason to show. */
  statusCancelled: 'Cancel·lada.',
  /** `awaitingPayment` with no expiry known. */
  statusPendingOnly: 'Falta pagar-la',
  /** An order's row in Comandes, its name: «Comanda 23: En marxa. La barra la prepara. Obre-la». */
  orderRowLabel: (title: string, state: string, hint: string | null) => [`${title}: ${sentence(state)}`, ...(hint === null ? [] : [sentence(hint)]), 'Obre-la'].join(' '),
  /** A row's line while the bar makes it (the Order page says «La barra ja la prepara.»). */
  rowMaking: 'La barra la prepara',
  /** A row's line while it's to pay: «Caduca d’aquí a 12 min». */
  rowExpires: (m: number) => `Caduca d’aquí a ${String(m)} min`,
  /** A row's line once the player cancelled it. */
  rowCancelledByYou: 'L’has cancel·lada tu',
  /** The «Abans» list and the «Ara» list, for screen readers. */
  ordersNowLabel: 'Comandes obertes',
  ordersBeforeLabel: 'Comandes d’abans',
  /** The steps' «fet» (StatusSteps' `doneLabel`). */
  stepDone: 'fet',
  /** The lines' total row. */
  orderTotal: 'Total',
  /** The Order page when the order isn't this phone's (an old push, another phone's link). */
  orderMissing: 'No trobem aquesta comanda en aquest mòbil.',
  ordersError: 'No s’han pogut carregar les comandes.',

  // ---- P6: paying on Redsys, Bizum first (comandes's words, approved by the user; UX.md § 4.5, § 4.7, § 7.5) ----------
  /** The Bizum panel under its option: its name (for screen readers), the field, the kept number. */
  bizumTitle: 'Paga amb Bizum',
  bizumPhone: 'El teu mòbil',
  bizumChange: 'Canviar',
  /** «Canviar»'s name for screen readers: what it changes. */
  bizumChangeLabel: 'Canviar el número',
  /** The field's example, shown while it's empty (D632, comandes c10bae0; the label stays above it). */
  bizumExample: '600 00 00 00',
  /** The bin on the kept number's row (D632, comandes c10bae0's words). */
  bizumForgetLabel: 'Oblida el número',
  /** Said (the live region) once the bin dropped the number. */
  bizumForgotten: 'Número oblidat',
  bizumNone: 'Aquest número no té Bizum. Revisa’l o paga amb targeta.',
  bizumTooMany: 'Massa intents. Paga amb targeta.',
  /** Sent again within 20 s of the last request (the user, 17 Dec: «Massa intents» was too strong for a second try). */
  bizumTooSoon: 'Espera uns segons i torna-ho a provar.',
  bizumBadNumber: 'Revisa el número: un mòbil, o amb el prefix si no és d’Espanya.',
  /** Leaving for the bank's page: the busy button, then the veil's title. */
  bankOpening: 'Obrint el banc…',
  bankLeaving: 'Obrint la pàgina del banc…',
  /** Leaving for Redsys's page on Bizum (a `redirect` answer). */
  bizumLeaving: 'Obrint Bizum…',
  /** The Order page while the request waits in the bank's app. */
  bizumAccept: 'Accepta el Bizum',
  bizumAcceptHow: 'Obre l’app del teu banc i accepta el pagament.',
  /** «Tens 3:58» (`clock`: logic/bank-pay.ts `clockText`). */
  bizumTimeLeft: (clock: string) => `Tens ${clock}`,
  /** The countdown for screen readers, said once a minute (never every second). */
  bizumMinutesLeft: (m: number) => (m === 1 ? 'Tens 1 minut' : `Tens ${String(m)} minuts`),
  bizumSentTo: (phone: string) => `Enviat al ${phone}`,
  bizumMissing: 'No m’arriba',
  bizumMissingHelp: 'Obre l’app del teu banc: el trobaràs a Bizum. Si no hi és, torna-l’hi a enviar o paga amb targeta.',
  bizumResend: 'Tornar a enviar',
  /** Bizum again after a failed or lapsed request (the number kept), its amount under it. */
  bizumRetry: 'Tornar-ho a provar',
  /** A payment that didn't go through (`payment=ko`, a failed try, a rejected Bizum), and a Bizum request not accepted in time. */
  payFailedTitle: 'No s’ha pogut pagar.',
  bizumLapsed: 'No s’ha acceptat a temps.',
  payStillWaits: 'La comanda encara t’espera.',
  /** …under the same boxes on an order that's placed already, to pay at the handover. */
  payPlacedStill: 'Torna-ho a provar, o paga-la després.',
  /** The bank's page never opened (pay/flow.svelte.ts BANK_OPEN_MS): the veil went by itself. */
  bankNotOpened: 'No s’ha pogut obrir el banc. Torna-ho a provar.',
  /** Back from the bank's page with `payment=ok`, until comandes says it's paid; after 60 s, the late words and the reference. */
  confirming: 'Confirmant el pagament…',
  lateTitle: 'Encara no ens ha arribat.',
  lateDetail: 'Si t’han cobrat, no tornis a pagar: arribarà en uns minuts.',
  bankRef: (ref: string) => `Ref. ${ref}`,
  /** `paymentProviderChanged`: Stripe pays on this page instead (P6 mockup e3, the lead's (a)). */
  bankFallback: 'El banc no respon ara. Paga aquí mateix.',
  // ---- end of P6 ------------------------------------------------------------------------------------------------

  // ---- The card the bank keeps (Redsys pay-by-reference, comandes 18 Dec; UX.md § 4.5, § 7.5) ---------------------
  /** Under «Targeta» on the bank's page, unticked to start with: sent as `saveCard`. comandes's words. */
  keptSave: 'Recorda-la per a la propera',
  /** What a screen reader hears after the order button with the card kept: «… amb la targeta acabada en 1234». */
  withKept: (card: string) => `amb ${card}`,
  /** The two rows' name for screen readers (D632, comandes c10bae0's words). */
  keptWhich: 'Quina targeta?',
  /** Under the card kept's digits: «Caduca 12/29». */
  keptExpires: (expiry: string) => `Caduca ${expiry}`,
  /** The second row: the bank's page instead of the card kept, this time. comandes's words. */
  keptOther: 'Una altra targeta',
  keptOtherWhere: 'A la pàgina segura del banc',
  /** The same where the card is typed on this page (`redsys.cardForm`). */
  keptOtherHere: 'Escriu-la aquí mateix',
  /** The bin on the card kept's row (`DELETE …/saved-card`): «Oblida la targeta: Visa acabada en 1234». */
  keptForgetLabel: (card: string) => `Oblida la targeta: ${card}`,
  /** Said to screen readers once it's forgotten (as «Número oblidat»). */
  keptForgotten: 'Targeta oblidada',
  keptForgetFailed: 'No hem pogut confirmar que s’hagi esborrat la targeta. Torna-ho a provar.',
  /** The bank refused the card kept: the button is the bank's page now. */
  keptRefused: 'El banc no ha acceptat la targeta desada. Paga a la pàgina del banc.',
  /** The same where the card is typed on this page. */
  keptRefusedHere: 'El banc no ha acceptat la targeta desada. Escriu-ne una altra.',

  // ---- The card typed on this page, in Redsys's frame (comandes ADR 0021, 23 Dec; UX.md § 7.5). comandes's words. ----
  /** The frame's name for screen readers. */
  typedFrame: 'Dades de la targeta',
  typedEmpty: 'Omple les dades de la targeta.',
  typedNumber: 'Repassa el número de la targeta.',
  typedExpiry: 'Repassa la caducitat.',
  typedCvv: 'Repassa el CVV.',
  typedWrong: 'Repassa les dades de la targeta.',
  /** The form was used up: the box is empty again. */
  typedAgain: 'Torna a escriure la targeta.',
  // ---- end of the card kept ------------------------------------------------------------------------------------------

  // ---- Agent W's additions (comandes d31d68b: quick picks) ---------------------------------------------------------
  /** The product page's quick picks' heading («Gintònic», «Roncola»): comandes's own word for them. */
  quickPicks: 'Suggeriments',
  /** A tap on «Afegeix» when the cart already holds every unit left of what the picks need (the last cans). */
  allInCart: 'Ja els tens tots a la cistella',
  // ---- end of agent W's additions ---------------------------------------------------------------------------------
} as const;
