// Every word the player app shows, in plain Catalan. Shared terms come from ui/i18n/ca.ts (a Round is
// "Quina N", a Line "Línia", a Bingo "Quina!", the night "Quina Musical"); this file adds the app's own copy.
// COPY RULE: the phone never says "you won" and never announces a Line or a Quina: players claim them.
import { CA } from '../../packages/ui/i18n/ca.ts';
import { roundPagerTitle, roundTitle } from '../../packages/ui/plan.ts';
import type { PublicWinKind } from './feed/public.ts';
import type { HeatLevel } from '../../packages/ui/motion/garland.ts';
import type { AraView } from './logic/tabs.ts';
import type { PrizeLock } from './logic/view.ts';
import type { StandCount } from './logic/stand-order.ts';

/** A card by its number, as the design system writes card numbers (components-v2.md: the header's «#123», the console's
 * «#57»): «Cartró #123», the shared CA.card. Every string here that names a card by number uses it (28 Nov). */
const card = CA.card;
/** "de" before a name, elided before a vowel sound ("d’Àvia", "d’Helena"), but not before a semivowel ("de Iaia"). */
const ofName = (name: string): string => (/^h?[aeiouàáèéíïòóúü]/i.test(name) && !/^h?[iu][aeiouàáèéíòóú]/i.test(name) ? `d’${name}` : `de ${name}`);
/** "Primer", "Segon"…: the plan's Throws come after a round that isn't the last, so 19 at most (20 rounds). */
const ORDINALS = ['Primer', 'Segon', 'Tercer', 'Quart', 'Cinquè', 'Sisè', 'Setè', 'Vuitè', 'Novè', 'Desè', 'Onzè', 'Dotzè', 'Tretzè', 'Catorzè', 'Quinzè', 'Setzè', 'Dissetè', 'Divuitè', 'Dinovè'] as const;

/** The Desgraciat round: a playing card still standing, or seated (sunk by one of its songs). */
const stand = { standing: 'Dempeus', seated: 'Assegut' } as const;

export const S = {
  appTitle: CA.gameTitle,
  /** A round's name: "Quina 4" by its Quina number, "Quina Especial", "Quina del Desgraciat" (plan.ts roundTitle; by
   * number only: logic/view.ts roundNameOf). */
  roundName: roundTitle,
  /** The header's: the special rounds by their kind alone, «Desgraciat» and «Especial» (plan.ts roundPagerTitle, as
   * Premis's pager); screen readers hear roundName. */
  roundShort: roundPagerTitle,
  card,
  /** A card's number next to its name: "#123" (the user's decision on names on screen). */
  cardNumber: (id: number) => `#${id}`,
  /** A mini card's header words, the same in every round (the tiles, the Desgraciat's tiles, the resting headers): its
   * name, else «#123». One place, so a change reaches them all. */
  tileLabel: (card: { id: number; name: string | null }) => card.name ?? `#${card.id}`,
  /** A mini card for a screen reader: «Àvia, #123», or «#123». */
  tileName: (card: { id: number; name: string | null }) => (card.name ? `${card.name}, #${card.id}` : `#${card.id}`),

  /** The home screen's switch under the drum. */
  araViews: { historial: 'Historial', cartrons: 'Cartrons' } satisfies Record<AraView, string>,
  araSwitch: 'Què vols veure sota el tambor',

  /** The header's button and its drawer (D87: "something else like settings"; it was "Menú"). */
  settings: 'Ajustos',
  /** A stacked drawer's "‹". */
  back: 'Enrere',

  // Adding cards
  /** Every button that adds a card, after its plus: «+ Cartró» (D188, D201). */
  addCard: 'Cartró',
  /** Those buttons' name for screen readers. */
  addCardLabel: 'Afegir un cartró',
  /** The home's empty state (no cards, 28 Nov): its note, plural on purpose (a phone can follow several cards) and said to
   *  the player, so it never reads as a button (the user, 26 Dec, D688), and its two buttons, the camera first. The buttons' names for screen readers add «del cartró» to the words shown. */
  emptyTitle: 'Afegeix els teus cartrons',
  emptyScan: 'Escanejar el QR',
  emptyScanShort: 'Escanejar',
  emptyWriteShort: 'Número',
  emptyWrite: 'Escriure el número',
  emptyWriteLabel: 'Escriure el número del cartró',
  /** The hint to the card holding the song, off screen (card-hint): its name is spoken, never drawn. */
  cardHint: (card: string) => `Veure ${card}, que té aquesta cançó`,
  /** The add-card drawer's title (board Mobil-Afegir-Estats). */
  padTitle: 'Afegir cartró',
  /** The number field's name for screen readers (the field shows only "#" and the digits). */
  padNumber: 'Número del cartró',
  padDelete: 'Esborrar l’última xifra',
  padKeys: 'Teclat del número',
  /** The name field's placeholder: the name is optional. */
  padName: 'Nom',
  /** The add-card QR scan (D141, board Mobil-Afegir-QR). */
  qrButton: 'Escanejar el QR del cartró',
  qrTitle: 'Escaneja el QR',
  qrCamera: 'La càmera',
  qrAsk: 'Per llegir el QR, permet que la Quina faci servir la càmera',
  qrPoint: 'Apunta al QR del cartró',
  qrKeepLooking: 'Segueix buscant: apunta al QR del cartró',
  qrOther: 'Aquest QR no és d’un cartró de la Quina d’enguany',
  qrOffTitle: 'Sense càmera',
  qrDenied: 'No tenim permís per fer servir la càmera. Pots donar-l’hi a la configuració del navegador i tornar a tocar el QR, o escriure el número.',
  qrFailed: 'No s’ha pogut obrir la càmera. Pots escriure el número.',
  qrWrite: 'Escriure el número',
  /** The number typed is already one of the player's cards: whose it is, by its name ("d’Àvia", "de Pere"). */
  alreadyYours: (name: string | null) => (name ? `Ja el tens: és el cartró ${ofName(name)}` : 'Ja el tens: és un dels teus cartrons'),
  /** Closes the pad and shows that card on the home screen. */
  seeCard: 'Veure’l',
  /** Leaving the pad with a number typed (`pad-leave`). */
  discardTitle: (id: number) => `Descartar el #${id}?`,
  /** Leaving «Editar» with an edit not saved (§8 Y3). */
  discardEditTitle: 'Descartar els canvis?',
  discardText: 'Encara no l’has desat.',
  discardYes: 'Descartar',
  discardNo: 'Continuar',
  close: 'Tancar',
  addError: {
    invalid: 'Aquest número no és vàlid.',
    duplicate: (id: number) => `El ${card(id).toLowerCase()} ja és en aquest mòbil.`,
    full: (max: number) => `Ja tens ${max} cartrons, que és el màxim.`,
    unknown: (id: number) => `No hi ha cap ${card(id).toLowerCase()}.`,
  },
  added: (id: number) => `${card(id)} afegit`,
  /** «Afegir cartró» after «Desar» (`pad-saved`, §8 Y3; replaces D200's banner): it confirms, then asks. */
  savedTitle: (id: number) => `${card(id)} afegit!`,
  savedYours: (count: number) => (count === 1 ? 'El teu cartró' : `Els teus ${count} cartrons`),
  addAnotherAsk: 'Vols afegir un altre cartró?',
  addAnotherHint: 'Si jugues amb més cartrons, o vols seguir els de la família, afegeix-los: el mòbil els segueix tots alhora.',
  savedFull: (max: number) => `Ja en tens ${max}, que és el màxim.`,
  addAnother: 'Un altre',
  done: 'Fet',

  // Cards
  cardsTitle: 'Els teus cartrons',
  /** Ajustos' card list with no cards (MenuView). */
  noCards: 'Encara no tens cap cartró.',
  notPlaying: 'No juguen en aquesta quina',
  /** Which printed type a round plays (card-types.json's name, "Cartró normal"), so a card that rests is explained. */
  unknownCard: 'No trobem aquest cartró.',
  /** The Desgraciat round: a playing card's badge, still standing or seated (sunk by one of its songs). */
  stand,
  /** A seated card, for screen readers: which song sank it. */
  sankBy: (title: string) => `Assegut: ha sonat «${title}»`,
  /**
   * The Desgraciat round's small view (StandTiles): the line over the cards, its figure apart to draw it bigger. It only
   * counts the phone's own cards, never anything about the other players.
   */
  standCount: ({ kind, standing, total }: StandCount): { before: string; figure: string; after: string } =>
    kind === 'none'
      ? { before: 'Ja no te’n queda', figure: 'cap', after: 'dempeus' }
      : kind === 'all'
        ? { before: 'Tots', figure: String(total), after: 'dempeus!' }
        : kind === 'one'
          ? { before: 'Només te’n queda', figure: '1', after: 'dempeus' }
          : { before: 'Te’n queden', figure: String(standing), after: `de ${total} dempeus` },
  /** The fallen cards' list, under the standing ones. */
  fallenTitle: 'Asseguts',
  /** A standing tile, for screen readers. */
  standTile: (card: string, sankBy: string | null) => `${card}. ${sankBy ?? stand.standing}. Obre el cartró`,
  loadingCards: 'Carregant els cartrons…',
  catalogError: 'No s’han pogut carregar els cartrons. Ho tornem a provar…',
  /** The card's edit drawer (the user's phone test, 27 Nov): just «Editar». */
  editTitle: 'Editar',
  iconLabel: 'Icona',
  iconHint: 'Cada cartró en té una de diferent',
  iconTaken: (icon: string, owner: string) => `${icon}: ja la fa servir ${owner}`,
  nameLabel: 'Nom (opcional)',
  namePlaceholder: 'Per exemple: Àvia',
  save: 'Desar',
  /** The rename sheet's way out: it closes without saving the new name (D164, D188, D201). */
  renameDiscard: 'Descarta els canvis',
  removeTitle: (id: number) => `Treure el ${card(id).toLowerCase()}?`,
  removeText: 'Deixaràs de veure’l en aquest mòbil. El pots tornar a afegir quan vulguis.',
  removeYes: 'Sí, treure’l',
  removeNo: 'Mantén el cartró',
  /** The remaining-songs pill's words (#72; the pill itself shows only the number, or the rosette at 0). */
  remaining: (n: number) => (n === 0 ? 'No en falta cap' : n === 1 ? 'En falta 1' : `En falten ${n}`),
  /** The collapsed cards (D289): a tile's big word in its map's place, and what a tile says to a screen reader. */
  bigLine: 'Línia!',
  bigQuina: 'Quina!',
  tile: (card: string, count: string | null, playing: boolean, big: string | null) =>
    [card, count, playing ? 'té la cançó que sona' : null, big].filter(Boolean).join('. ') + '. Obre el cartró',
  /** T3 (D289): the scribble that shows a tile opens, and the peek's closing countdown. */
  tileHint: 'Toca per veure’l!',
  peekClosing: 'Es tanca',
  /** The opened card's way out, for screen readers (a tap outside, Esc or Back close it too). */
  closeCard: 'Tancar el cartró',
  cell: (title: string, marked: boolean, playing = false) => `${title}${marked ? `: ${CA.landed.toLowerCase()}` : ''}${playing ? ', sona ara' : ''}`,
  markLabel: (mark: string) =>
    (({ corn: 'Gra de blat de moro', shootingStar: 'Estel fugaç', bauble: 'Bola de Nadal', tree: 'Arbre de Nadal', heart: 'Cor', crown: 'Corona de rei', grapes: "Raïm de Cap d'Any", snowflake: 'Floc de neu', topHat: 'Barret de copa', poop: 'Caca del Tió' }) as Record<string, string>)[mark] ?? mark,

  // Ara
  nowPlaying: CA.nowPlaying,
  reelSpinning: 'Sona la ruleta…',
  reelWaiting: 'Quina sonarà?',
  heatTitle: 'Emoció',
  heatLevel: { cold: 'Tranquil·la', warm: 'Animada', hot: 'Calenta', fire: 'Que crema!' } satisfies Record<HeatLevel, string>,

  // Before the Game
  welcome: 'Benvinguts a la Quina Musical!',
  startsAround: (time: string) => `Comencem cap a les ${time}`,
  /** The header's countdown to the night's start, in the round's name's place (the user, 4 Dec, B5), in words:
   *  «Falten 12 min», «Falten 1 h 20 min» (the user, 7 Dec: "falten xx:xx should say minutes or something"). */
  startCountdown: (time: string) => `Falten ${time}`,
  /** Far away, the countdowns count whole days, then whole months (the user, 18 Dec: "would be nice it showed just days
   *  when far away (and months if even further)"; logic/time-left.ts). */
  daysLeft: (n: number) => (n === 1 ? '1 dia' : `${n} dies`),
  monthsLeft: (n: number) => (n === 1 ? '1 mes' : `${n} mesos`),
  startNow: 'Comencem de seguida!',
  /** The header during a round's Intro, in its name's place (the user, 4 Dec, B11: "something that tells players
   *  presenters are speaking/telling the prizes"). */
  introSpeaking: 'Parlen els presentadors',

  // Round start
  shuffling: 'Barrejant les cançons…',
  /** "Premis de la Quina 4", with the round's name (S.roundName). */
  prizesOf: (name: string) => `Premis de la ${name}`,

  // Interval
  interval: CA.scene.interval,
  /** "Següent: Quina 5", with the round's name (S.roundName). */
  nextRound: CA.nextRound,
  /** Horari's line in a Break: «Comença d’aquí a 12 min» (words, not m:ss: the user, 7 Dec). */
  startsIn: (time: string) => `Comença d’aquí a ${time}`,
  startsSoon: 'Comença ben aviat',
  /** The Break page (Q38, BreakPage): «Següent» over the round's name, and when it should start (the Break's end). */
  breakNext: 'Següent',
  breakStarts: (time: string) => `Comença cap a les ${time}`,
  /** Its ring, as the projector's and the console's: the minutes left, «Ara» once the time is up. */
  breakRingUnit: 'min',
  breakRingNow: 'Ara',
  breakRingLabel: (minutes: number | null) => (minutes === null ? 'El descans s’ha acabat' : `Queden ${minutes} ${minutes === 1 ? 'minut' : 'minuts'} de descans`),
  /** The coming round's card and its price (D61; the projector's «CARTRÓ»). */
  breakPrice: 'Preu del cartró',
  /** The phone's cards for the coming round, folded: how many play, then which do and which don't. */
  breakCardsCount: (playing: number, total: number) => (playing === 0 ? 'No en juga cap' : `${playing === 1 ? 'Juga' : 'Juguen'} ${playing} de ${total}`),
  breakPlaying: (round: string) => `Juguen a la ${round}`,
  breakResting: (round: string) => `No juguen a la ${round}`,
  /** The sponsors' logos in the Break and at the end of the night (boards M31, M32; G4's SponsorList, #90). */
  thanksSponsors: 'Gràcies als col·laboradors',

  // The Check's ribbon (D315, D316, D334): the words on the left, the card's number (`cardNumber`) on the right.
  checking: 'Comprovant',
  checkInvalid: { line: 'Línia incorrecta!', bingo: 'Quina incorrecta!', standing: 'Quina incorrecta!' } satisfies Record<PublicWinKind, string>,
  checkValid: { ...CA.checkValid, standing: CA.checkValid.bingo } satisfies Record<PublicWinKind, string>,

  // Pause, offline, reconnecting
  pause: CA.pause,
  offline: 'Sense connexió · reconnectant…',
  reconnecting: 'Reconnectant…',
  connected: 'Connectat',
  noticeLabel: 'Avís',

  // Premis
  prizesTitle: 'Premis',
  noPrize: 'Per anunciar',
  noPlan: 'Els premis encara no s’han anunciat.',
  /** A prize won by one of the phone's own cards (shown with that card's icon). */
  wonByYou: 'Guanyat amb el teu cartró',
  roundState: { done: 'Feta', current: 'Ara', later: '' },
  /** The Premis drawer (D244): P1's round selector, P2's content, «Premis sorpresa» on a locked round. */
  prizesRounds: 'Quines',
  prizesPrev: (name: string | null) => (name ? `Quina anterior: ${name}` : 'Quina anterior'),
  prizesNext: (name: string | null) => (name ? `Quina següent: ${name}` : 'Quina següent'),
  /** Spoken after a round's name while its prizes are secret (the lock says it on screen). */
  prizesSecretName: 'premis secrets',
  /** The club, as the giver of the prizes it buys (beside its logo). */
  prizesByClub: 'Barrakudes',
  prizesSurprise: 'Premis sorpresa',
  /** Under «Premis sorpresa»: when the round's prizes will show, naming the round (the user, 7 Dec 2026: "sentence when
   *  prize is locked is confusing": «…quan comenci la quina» read as the night, already started). `intro`: at its
   *  intro (perRound); `presenters`: when the presenters reveal them (Admin's «Manual»). */
  prizesSurpriseNote: (until: PrizeLock, round: string): string => {
    switch (until) {
      case 'intro':
        return `Els veuràs quan comenci la ${round}.`;
      case 'presenters':
        return 'Els veuràs quan els presentadors els revelin.';
    }
  },
  /** Above the night's sponsors on a locked round's page. */
  prizesSupport: 'Amb el suport econòmic de',
  prizesSponsors: 'Col·laboren aquesta nit',

  // Horari (first called "Programa")
  scheduleTitle: 'Horari',
  notStarted: 'Encara no hem començat.',
  /** Horari with no plan yet (its own empty state: Premis has noPlan). */
  scheduleNone: 'L’horari encara no s’ha anunciat.',
  /** Horari's first row: the doors open and the cards go on sale (D152). */
  scheduleDoors: 'Venda de cartrons',
  /** The night's opening in Horari (round 1's intro, «Començar la nit»: the presenters, then the game explained). */
  scheduleOpening: 'Benvinguda',
  /** A planned Throw's break in Horari (the user, 4 Dec 2026: "rename primer descans to simply descans"). */
  scheduleBreak: 'Descans',
  /** …numbered only when the night has several (D150): "Primer descans", "Segon descans"… */
  scheduleThrow: (order: number) => `${ORDINALS[order - 1]} descans`,
  /** How long it lasts, beside it. */
  scheduleMinutes: (minutes: number) => `${minutes} min`,
  /** The end of the night, with its expected time. */
  scheduleEnd: 'Fi',
  /** The status row above Horari while some times are estimates. */
  scheduleLive: 'En directe',
  scheduleAdjusting: 'Les hores es van ajustant',
  around: (time: string) => `cap a les ${time}`,
  roundsPlanned: (n: number) => `${n} quines`,

  // Historial
  historyTitle: 'Historial',
  /** Historial before its first song, with cards (B3, HistoryEmpty): what it will hold, the way to add a card, and the
   *  two corners' notes. */
  historyTeach: 'Aquí veuràs les cançons a mesura que sonin',
  historyAdd: 'Afegir cartró',
  hintInfo: 'Horari i premis',
  hintBar: 'Demana a la barra',
  songCount: (n: number) => (n === 1 ? '1 cançó' : `${n} cançons`),
  /** A song's icons in Historial: "Al cartró Gra de blat de moro i Lluna". */
  onCards: (names: readonly string[]) => `Als teus cartrons: ${names.join(', ')}`,

  // Last year's links
  legacyTitle: 'Aquest cartró és de l’any passat',
  otherEditionTitle: 'Aquest cartró no és d’aquest any',
  legacyText: 'Els cartrons d’enguany porten un codi QR nou. Escaneja’l, o escriu el número del teu cartró.',
  ok: 'D’acord',

  // The menu
  myCards: 'Els meus cartrons',
  editLabel: (who: string) => `Nom i icona: ${who}`,
  removeLabel: (who: string) => `Treure: ${who}`,
  /** A card's grip in Ajustos: drag it, or ↑ and ↓. */
  moveLabel: (who: string) => `Moure ${who}: arrossega, o fes servir les fletxes amunt i avall`,
  soundsLabel: 'Sons',
  // How much moves (logic/motion.ts). While the phone asks for less, why it can't be picked, in place of the picker.
  motionLabel: 'Animacions',
  motionChoice: { auto: 'Auto', all: 'Totes', few: 'Poques', none: 'Cap' },
  motionLimited: 'Els presentadors han limitat les animacions.',
  motionOff: 'Els presentadors han desactivat les animacions.',
  motionAuto: 'Ara tens totes les animacions. Si el mòbil va lent, en veuràs menys.',
  motionSlow: 'Ara en veus poques perquè el mòbil anava lent.',
  motionAsked: { reducedMotion: 'El mòbil demana menys moviment', dataSaver: 'El mòbil té l’estalvi de dades activat' },
  // Ajustos › Notificacions (the user, 4 Dec 2026; «Avisos» until 5 Dec: "in settongs dont say "avisos" say notifications"):
  // the song pushes, and the orders' («Avisa'm») where the bar is on. Never asked for: only these switches turn them on.
  noticesTitle: 'Notificacions',
  noticesSongs: 'Cançons dels teus cartrons',
  songNotice: 'Vols que t’avisem quan soni una cançó dels teus cartrons?',
  songNoticeEnable: 'Activa els avisos',
  songNoticeLater: 'Ara no',
  songNoticeEnabled: 'T’avisarem quan soni una cançó dels teus cartrons.',
  songNoticeFailed: 'No s’han pogut activar els avisos. Torna-ho a provar a Ajustos.',
  noticesSongsNote: 'Una notificació quan soni una cançó dels teus cartrons i no tinguis l’app oberta',
  noticesOrders: 'Comandes',
  noticesOrdersNote: 'Una notificació quan la teva comanda sigui llesta',
  /** The orders' switch before this phone has ordered (it follows a customer comandes knows). */
  noticesOrdersLater: 'T’avisarem quan tinguis una comanda llesta',
  noticesOn: 'T’avisarem',
  noticesFailed: 'No s’ha pogut activar.',
  /** An iPhone's Safari tab (C14: Web Push is for Home Screen apps there): the switches wait, with the way to install. */
  noticesInstall: 'Per rebre notificacions a l’iPhone, primer has d’instal·lar l’app.',
  noticesInstallLink: 'Com s’instal·la',
  noticesBlocked: 'Les notificacions estan bloquejades. Ho pots canviar a la configuració del navegador.',
  legacyMenuTitle: 'El cartró de l’any passat',
  legacyMenuText: 'Els cartrons de l’any passat ja no juguen. Els d’enguany porten un codi QR nou: escaneja’l, o afegeix-lo pel número.',
  // Installing the app (D221): Ajustos's row, the home's button (Chrome), and the iPhone's drawer with the steps
  install: 'Instal·la l’app',
  /** The home's button hidden for good (Q22): its ✕, and the toast that says where it still is. */
  installHide: 'Amaga «Instal·la l’app»',
  installHiddenToast: 'Pots instal·lar l’app des d’Ajustos',
  /** The user, 4 Dec 2026: "\"Ja tens l'app\" i preffer \"App instalada\"". */
  installed: 'App instal·lada',
  installTitle: 'Instal·la l’app',
  installIntro: 'Posa la Quina Musical a la pantalla d’inici: s’obrirà com una app, amb els teus cartrons.',
  installStepsLabel: 'Els passos',
  /** The iPhone's steps (logic/install.ts installSteps): `{}` is the button's name, in bold. Safari's labels in
   *  Catalan as the research has them: to check on a real iPhone set to Catalan (U19). */
  installSteps: {
    more: { text: 'Toca {} al costat de l’adreça', button: '⋯' },
    shareSafari: { text: 'Toca {}', button: 'Compartir' },
    shareOther: { text: 'Toca {} a la barra de l’adreça', button: 'Compartir' },
    addHome: { text: 'Tria {}', button: 'Afegir a la pantalla d’inici' },
    add: { text: 'Deixa «Obrir com a app web» activat i toca {}', button: 'Afegir' },
  },
  installAfter: 'Després obre-la des de la icona de la pantalla d’inici.',

  wipeData: 'Esborrar les dades d’aquest mòbil',
  wipeTitle: 'Esborrar totes les dades?',
  wipeText: 'Es trauran tots els teus cartrons i noms d’aquest mòbil.',
  wipeYes: 'Sí, esborrar-ho tot',
  wipeNo: 'Mantén les dades',
  wiped: 'Dades esborrades',
} as const;
