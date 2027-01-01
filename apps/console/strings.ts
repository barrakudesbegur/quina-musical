// Every word the console shows, in Catalan. Shared terms come from ui/i18n/ca.ts so every screen says them
// the same way; this file holds the console's own copy. Components never inline text: they read it here.
// Maps keyed by protocol vocabulary are Partial with a fallback, so a new reason or command from the engine
// shows something sensible instead of breaking the build; tests/ui/console/strings.test.ts checks that
// every known value has its own text.
import type { AutoSound, MusicSet, PhaseName, RejectReason, ShowStatus, SoundName, SoundTestKind, ThrowSong, VolumeKey } from '@quina/protocol';
import { CA } from '../../packages/ui/i18n/ca.ts';
import { formatMinutes } from '../../packages/rules/time.ts';
import { roundShortTitle, roundTitle } from '../../packages/ui/plan.ts';
import { SHOW_KEYS } from '../../packages/ui/night-sheet.ts';
import type { AnyCommandName, CelebrationMusic, ClaimStatus, WinKind } from '../../packages/ui/flow.ts';
import type { HeaderChip, LinkName, LinkState } from './logic/status.ts';
import type { AutoBend } from './logic/pace-panel.ts';
import type { ChartGap } from './logic/future.ts';
import { MUTE, type VolumeGroup } from './logic/volumes.ts';
import type { FinalePadMode, FinaleRefusal, FinaleSize, FinaleTabView, FinaleVerdict } from './logic/finale.ts';
import { STANDING_LIST_MAX } from '@quina/protocol';
import type { ConsoleCommand, Theme } from './config.ts';
import type { WiiStatus } from './wii/session.ts';

export { CA };

const seconds = (s: number) => `${s} s`;
/** A length that never breaks across two lines («20 min»). */
const unbroken = (text: string) => text.replaceAll(' ', '\u00a0');
const kindLabel: Record<WinKind, string> = CA.prizeKind;
/** "A, B i C". */
const listing = (items: readonly string[]) => (items.length <= 1 ? (items[0] ?? '') : `${items.slice(0, -1).join(', ')} i ${items[items.length - 1]}`);
/** "1a", "2a", "3a": a song's place (cançó is feminine). */
const ordinal = (n: number) => `${n}a`;

const decibels = (db: number) => db <= MUTE ? '−∞ dB' : `${db < 0 ? '−' : db > 0 ? '+' : ''}${Math.abs(db)} dB`;

export const S = {
  pageTitle: 'Consola · Quina Musical',
  /** A round's name: "Quina 4" by its Quina number, "Quina Especial", "Quina del Desgraciat" (plan.ts roundTitle). */
  round: roundTitle,
  /** A round's name where space is short, the header's (D251): "Desgraciat" for the Desgraciat round. */
  roundShort: roundShortTitle,

  header: {
    label: 'Estat del show',
    heat: 'Escalfor de la quina',
    /** The Heat meter's spoken value. */
    heatText: (percent: number | null, phase: string, climbing: string) =>
      `${percent === null ? 'sense dades' : `${percent} %`}, fase ${phase.toLowerCase()}, ${climbing}`,
    /** The Heat meter before the night: no round yet. */
    heatNone: 'Encara no ha començat cap quina',
    /** D335: the meter switched off, no valid cards in play for the round (no Phase guess, no Heat). */
    heatOff: 'Sense cartrons en joc',
    clock: 'Hora',
    roundEnd: 'Final previst de la quina',
    gameEnd: 'Final previst de la nit',
    /** The night's Drift chip beside the moon: how far the night's forecast end is from the plan's «Final previst». */
    drift: 'Horari de la nit',
    menu: 'Menú: més opcions',
    demo: (name: string) => `Demo: ${name}`,
    noRound: CA.gameTitle,
    stale: 'Dades antigues',
    /** The round's played songs under its name (F29): the count, and spoken. */
    played: (n: number) => (n === 1 ? '1 cançó' : `${n} cançons`),
    playedLong: (n: number) => (n === 1 ? 'Ha sonat 1 cançó en aquesta quina' : `Han sonat ${n} cançons en aquesta quina`),
  },

  phase: { early: 'Inici', mid: 'Mig', late: 'Tardana', final: 'Final' } satisfies Record<PhaseName, string>,
  climbing: { line: 'cap a la línia', bingo: 'cap a la quina', standing: 'fins que en quedi un dempeus' } satisfies Record<WinKind, string>,

  links: {
    title: 'Connexions',
    names: { relay: 'Portàtil', show: 'Show', cloud: 'Núvol', feed: 'Mòbils', wii: 'Wii' } satisfies Record<LinkName, string>,
    chips: { cloud: 'Núvol', lan: 'LAN', feed: 'Mòbils', wii: 'Wii' } satisfies Record<HeaderChip, string>,
    states: { up: 'connectat', down: 'desconnectat', unknown: 'encara no disponible' } satisfies Record<LinkState, string>,
    unknownShort: '—',
  },

  offline: {
    age: (ms: number) => {
      const sec = Math.max(0, Math.floor(ms / 1000));
      return 'Dades de fa ' + unbroken(sec < 60 ? seconds(sec) : sec < 3600 ? `${Math.floor(sec / 60)} min` : `${Math.floor(sec / 3600)} h`);
    },
    controls: 'Tauleta sense connexió',
    compact: 'Sense connexió',
    timer: 'Compte enrere no disponible',
    remote: `Prova el ${unbroken('comandament Wii')} o continua al portàtil.`,
    laptop: 'Continua des del portàtil.',
    keypad: 'Introdueix el número al portàtil.',
    keypadMany: 'Introdueix els números al portàtil.',
    unsent: 'Sense enviar',
    showAbsent: 'El show no respon',
    check: 'Comprova el portàtil.',
    lastRemote: 'Sense confirmar',
  },

  alerts: {
    disconnected: 'Reconnectant amb el portàtil…',
    unpaired: "Aquest dispositiu no està vinculat amb el portàtil. Obriu la consola amb l'enllaç o el QR del portàtil (porta el codi «t=»).",
    showOffline: 'Sense resposta del show al portàtil. Les ordres no arriben.',
    waiting: "Esperant l'estat del show…",
    /** D284 on the Mac app's show (its E8): what the app does by itself (apps/mac/supervisor/children/show-watch.ts
     * StallWatch), then what a person at the laptop does if it comes back. */
    audioStalled:
      "L'àudio del portàtil s'ha encallat: el show no avança. L'app del portàtil torna a engegar el so tota sola i, si així no avança, el show: la partida continua on era. Si torna a passar: tanqueu les altres apps del portàtil i, al proper descans, reinicieu-lo i «Engegar el show».",
    locked: 'La pàgina del show espera un clic a «Start show» al portàtil.',
    /** D335: no valid cards in play for the round; the whole banner opens the menu at «Cartrons venuts». */
    noCards: 'Cap cartró en joc per a aquesta quina',
    /** The fix drawn inside the banner (decoration: the banner itself is the button). */
    noCardsFix: 'Afegeix cartrons',
    /** D366, the safety net's alert (ShowState.musicAlert): the music stopped by itself. */
    musicStopped: "La música s'ha aturat",
    /** …or the next song couldn't be loaded with nothing playing (its title follows). */
    loadFailed: "No s'ha pogut carregar la cançó",
  },

  /** The laptop's http and https addresses (D684, address.svelte.ts). */
  address: {
    lost: "Sense connexió amb el portàtil. Si no torna, obre la consola per l'altra adreça.",
    toPlain: 'Obre-la',
    sleeps: "La pantalla d'aquesta tauleta es pot apagar sola.",
    toSecure: 'Mantén-la encesa',
    noAnswer: "L'adreça que manté la pantalla encesa no respon. Segueix en aquesta.",
    awake: "La pantalla no s'apaga sola.",
    notAwake: "La tauleta no deixa mantenir la pantalla encesa. Mira si té l'estalvi de bateria.",
    keepOn: 'Mantén la pantalla encesa',
    back: "Torna a l'altra adreça",
  },

  status: { locked: 'Bloquejat', idle: 'Preparat', playing: 'Sonant', transition: 'Girant', hold: 'En espera' } satisfies Record<ShowStatus, string>,

  cluster: {
    label: 'Controls principals',
    next: CA.concepts.next,
    talk: CA.concepts.hold,
    talkNote: 'toca: la música baixa',
    /** Parlem with its chime switch on (5 Dec 2026): «Anunci», and what a tap does then. */
    announce: CA.concepts.announce,
    announceNote: 'toca: sona la campaneta',
    /** The chime switch on Parlem's corner: its one word (spoken, beside the bell), and what it does. */
    chime: 'Campaneta',
    chimeNote: 'Encesa, Parlem fa sonar la campaneta (Anunci)',
    stay: CA.concepts.stay,
    stayNote: 'toca: la cançó segueix',
    /** A pressed Parlem or Aguanta: pressing it again releases the Hold. */
    activeNote: 'prem per reprendre',
    /** Spoken with the time in its corner (F39): how long the Hold has been on. */
    elapsed: {
      talk: (clock: string) => `Parlem des de fa ${clock}`,
      stay: (clock: string) => `Aguanta des de fa ${clock}`,
    } satisfies Record<'talk' | 'stay', (clock: string) => string>,
    /** The second levels, reached by holding Parlem or Aguanta. */
    pauseLevel: CA.concepts.pause,
    suspense: CA.concepts.suspense,
    /** On the second-level strip: hold the button to get there. */
    holdFor: 'mantén',
    /** Spoken: what holding the button does. */
    holdForLong: CA.controls.holdFor,
    /** The second level is on: a tap leaves it. */
    suspenseOpen: 'deixa anar per aterrar',
    suspenseTap: 'toca per aterrar',
    /** D234: the button held on another console (`twoLevelHeld`), locked here until it's let go: its note, and the
     *  padlock's spoken label. `anotherConsole`: a holder with no device label of its own. */
    heldElsewhere: (name: string) => `la manté ${name}`,
    heldElsewhereLong: (name: string) => `La manté ${name}: queda bloquejat fins que la deixi anar`,
    /** The padlock's spoken label on the button of the Hold another console's open pad keeps (Q33): its note is
     *  `heldElsewhere`'s «la manté Tauleta». */
    padHeldLong: (name: string) => `La manté ${name} amb el teclat obert: queda bloquejat fins que el tanqui`,
    anotherConsole: 'una altra consola',
    /** Q33: under a greyed «Següent» while another console has its claim pad or finalists' pad open (`padOpen`). */
    padOpenElsewhere: (name: string) => `teclat obert a ${name}`,
    suspenseAutoRelease: (s: number) => `s'allibera sol en ${s} s`,
    back: CA.concepts.back,
    /** Under "Enrere" in its narrow button: just "hold, don't tap". */
    backHint: 'mantén',
    claim: CA.concepts.claim,
  },

  longPress: { hint: CA.controls.holdHint, percent: CA.controls.percent },

  nowPlaying: {
    title: CA.nowPlaying,
    nothing: 'No sona cap cançó',
    holdMusic: "Música d'espera",
    errorMusic: "Música d'error",
    seconds,
    /** The ring by the song (logic/now-ring.ts): its spoken label and its corner badge. No chip under the song says its
     *  state again (the user's F14 for a Spin, Q30 for every state): the ring shows it. */
    ring: {
      label: {
        auto: (s: number) => `Següent automàtic en ${s} ${s === 1 ? 'segon' : 'segons'}`,
        spinning: (s: number | null) => (s === null ? 'Girant' : `Girant: la cançó nova aterra en ${s} ${s === 1 ? 'segon' : 'segons'}`),
        suspense: (s: number | null) => (s === null ? 'Suspens obert' : `Suspens obert: s'allibera sol en ${s} ${s === 1 ? 'segon' : 'segons'}`),
        manual: 'Avanç manual: prem Següent',
        lastStanding: "Només en queda un dempeus: comproveu-lo",
        held: 'En espera: sense avanç automàtic',
        checking: 'En espera: comprovant un cartró',
        checkFailed: "En espera: música d'error fins a «Següent»",
        paused: 'Pausa',
        waiting: 'Esperant «Següent»',
      },
      badge: { auto: 'Avança sol', autoOff: 'Avanç manual', final: 'Fase final', talk: 'Parlem', stay: 'Aguanta', held: 'En espera' },
      /** The coming Spin's length at the ring's bottom-right while a song plays (F17): «+7 s», and spoken. */
      spinAhead: {
        value: (s: number) => `+${s}`,
        unit: ' s',
        label: (s: number) => `El gir durarà uns ${s} ${s === 1 ? 'segon' : 'segons'}`,
      },
    },
  },

  nextSong: {
    title: 'Següent',
    private: 'Privat: només a la consola',
    none: 'Final de la cua',
    decoding: 'Carregant la cançó…',
    /** The switch that folds the panel into a button and back: on the panel's corner, or the button itself. */
    show: 'Mostra la cançó següent',
  },

  pace: {
    title: 'Ritme',
    /** A Pace in seconds, one decimal where it has one («13,2 s», Auto's exact Pace; «14 s»). */
    value: (s: number) => `${(Math.round(s * 10) / 10).toLocaleString('ca')} s`,
    /** The slider's value, spoken: «13,2 s, Auto» while Auto plays it. */
    valueText: (s: number, auto: boolean) => `${(Math.round(s * 10) / 10).toLocaleString('ca')} s${auto ? ', Auto' : ''}`,
    /** ‹ and › on the slider: the next step that way (slower on the left). */
    slowerLabel: (to: number | null) => (to === null ? 'Més lent' : `Més lent: ${to} s`),
    fasterLabel: (to: number | null) => (to === null ? 'Més ràpid' : `Més ràpid: ${to} s`),
    /** «Auto», before the slider (Q35): the show's own Pace, the recommended one, which it steers towards the night's
     *  target. A Pace picked on the slider stays until changed. */
    auto: 'Auto',
    autoNote: "El ritme el porta el show: el recomanat, i l'ajusta sol per acabar la nit a l'hora",
    /** Its name, with its recommendation: «Auto, activat: cançons un 6% més curtes». */
    autoLabel: (on: boolean, bend: AutoBend | null) =>
      [`Auto${on ? ', activat' : ''}`, bend === null ? null : bend.kind === 'own' ? 'aquesta quina va al seu ritme' : `cançons un ${bend.pct}% més ${bend.kind === 'faster' ? 'curtes' : 'llargues'}`]
        .filter(Boolean)
        .join(': '),
    /** «Avança sol» (auto-advance): the switch on Següent's corner, as the ring's badge. */
    advance: 'Avança sol',
    waitingForTablet: 'Esperant la tauleta',
    possiblePrize: (prize: 'line' | 'bingo') => prize === 'line' ? 'Possible línia' : 'Possible quina',
    advanceNote: 'Avanç automàtic: la cançó següent arriba sola, al ritme',
    /** The slider's stops by their seconds, slow to fast (snail, turtle, walker, car, rocket). */
    names: { 30: 'Molt lent', 21: 'Tranquil', 17: 'Normal', 14: 'Ràpid', 11: 'Molt ràpid' } as Readonly<Partial<Record<number, string>>>,
    stopLabel: (name: string | undefined, s: number) => (name ? `${name}, ${s} s` : `${s} s`),
  },

  /** The guide's «Horari» tab (NightHours.svelte): the night's times, as the engine knows and forecasts them. */
  hours: {
    tab: 'Horari',
    /** How the night will end: the header's Drift, in words. The rounds' own differences are in their rows. */
    drift: {
      onTime: () => "Acabarem a l'hora",
      late: (m: number) => `Acabarem ${unbroken(formatMinutes(m))} tard`,
      early: (m: number) => `Acabarem ${unbroken(formatMinutes(m))} d'hora`,
    },
    /** After the night. */
    ended: {
      onTime: () => "Hem acabat a l'hora",
      late: (m: number) => `Hem acabat ${unbroken(formatMinutes(m))} tard`,
      early: (m: number) => `Hem acabat ${unbroken(formatMinutes(m))} d'hora`,
    },
    /** Before the end's clock time: under the words above, or on its own without a plan to compare with. */
    end: { coming: 'Cap a les', over: 'A les' },
    endAlone: { coming: 'Acabarem cap a les', over: 'Hem acabat a les' },
    target: 'Segons el pla, a les',
    noStart: "El pla no té hora d'inici: no es pot saber si anem tard ni quan comença cada quina.",
    /** The laptop is out of reach: what shows is the last it said. */
    stale: 'Sense connexió amb el portàtil: aquestes hores poden ser velles.',
    /** What Auto does; the names in «» are drawn heavier, as in the rest of the guide. */
    auto: {
      hand: '«Auto» està apagat: heu triat el «Ritme» a mà. Tornarà sol quan acabi la quina.',
      songs: { faster: (pct: number) => `«Auto» fa les cançons un ${pct}% més curtes.`, slower: (pct: number) => `«Auto» fa les cançons un ${pct}% més llargues.` },
      same: '«Auto» no ha de canviar el ritme.',
      desgraciat: 'El Desgraciat va al seu ritme.',
      after: { faster: (pct: number) => `Després, «Auto» farà les cançons un ${pct}% més curtes.`, slower: (pct: number) => `Després, «Auto» farà les cançons un ${pct}% més llargues.` },
      special: "L'Especial va al seu ritme: «Auto» no la toca.",
      nextBreak: (sec: number, afterLong: boolean) =>
        `El pròxim descans${afterLong ? ' curt' : ''} durarà ${[sec >= 60 && `${Math.floor(sec / 60)}\u00a0min`, sec % 60 > 0 && `${sec % 60}\u00a0s`].filter(Boolean).join(' ')}.`,
      spent: 'Ja no pot anar més de pressa.',
    },
    /** A round over, beside its ✓ (spoken). */
    done: "Ja s'ha jugat",
    now: 'Ara',
    /** Before an expected time: drawn, and spoken. */
    expected: '~',
    expectedLong: 'cap a les',
    unknown: '—',
    /** Under the round going on: its Quina's expected time, then when it came. */
    ends: (clock: string) => `Fins cap a les ${clock}`,
    won: (clock: string) => `Fins a les ${clock}`,
    /** Over the rounds' minutes: what they are measured against. */
    deltaTitle: 'Respecte al pla',
    /** A round's start against the plan's, spoken; drawn as the header's Drift («+6 min», formatDrift). */
    delta: { onTime: () => "a l'hora", late: (m: number) => `${formatMinutes(m)} tard`, early: (m: number) => `${formatMinutes(m)} d'hora` },
    /** Under the round a short Break leads to, while it goes on. */
    breakNow: 'Ara, descans',
    break: CA.scene.interval,
    minutes: formatMinutes,
  },

  /** The Futur tab (D170): hidden until «Mirar el futur»; then the first wins and the songs to come. */
  future: {
    /** Before the round's Shuffle: no Queue yet (logic/future.ts futureBeforeShuffle). */
    beforeShuffle: "S'omple després de la Barreja, quan les cançons ja tenen ordre.",
    show: 'Mirar el futur',
    /** The switch on the Futur tab (D-g): on while the future shows. */
    visible: 'Visible',
    unknown: '—',
    firstLine: 'Primera línia',
    bingo: 'Quina',
    now: 'Ja hi és',
    /** The Line confirmed this round: a ✓ on the box (F44), this its name for assistive technology. */
    done: 'Confirmada',
    atLeast: (n: number) => `com a mínim d'aquí a ${n}`,
    /** The songs until it (F44: just the number on the box, «14»; «D'AQUÍ A 14» didn't fit), and what it says read out. */
    inSongs: (n: number) => String(n),
    inSongsLong: (n: number) => (n === 1 ? 'la següent cançó' : `d'aquí a ${n} cançons`),
    never: 'Cap en aquesta quina',
    winners: 'Possibles guanyadors',
    none: 'Encara cap',
    kind: kindLabel,
    rows: (rows: readonly number[]) => (rows.length === 1 ? `fila ${rows[0]}` : `files ${listing(rows.map(String))}`),
    completedBy: (title: string) => `amb «${title}»`,
    /** How far a possible winner's win is: "ara" (it has it), "+4". */
    at: (n: number) => (n === 0 ? 'ara' : `+${n}`),
    winnerLabel: (cardId: number, kind: string, n: number) => `#${cardId}, ${kind}, ${n === 0 ? 'ja la té' : `d'aquí a ${n} cançons`}`,
    notSold: 'Fora de la llista',
    notSoldLong: 'No consta a la llista de cartrons en joc',
    noCardsInPlay: 'Encara no hi ha cap cartró a la llista.',
    inPlayError: 'Els cartrons en joc no es poden llegir.',
    /** The upcoming songs (D170): each one's distance, and what it brings. */
    upcoming: 'Les properes, en ordre',
    waiting: "Demanant l'ordre de les cançons…",
    noneLeft: 'No en queden més en aquesta quina.',
    offset: (n: number) => `+${n}`,
    /** The songs left until the next win: "falten 3" for the Line (or the last card standing), "quina: falten 26". */
    count: (toward: WinKind, left: number) => `${toward === 'bingo' ? 'quina: ' : ''}${left === 1 ? 'falta 1' : `falten ${left}`}`,
    /** The win a song completes: "Línia · #112 #204"; the Desgraciat round's "L'últim dempeus". */
    win: (kind: WinKind, cardIds: readonly number[]) => (kind === 'standing' ? "L'últim dempeus" : [kindLabel[kind], cardIds.map((id) => `#${id}`).join(' ')].filter(Boolean).join(' · ')),
    /** The Desgraciat round: the songs until one card stands, and the count's curve. */
    untilLast: "Fins a l'últim dempeus",
    lastNow: 'Ja només en queda un',
    curve: 'Cartrons dempeus després de cada cançó',
    curveBar: (song: number, standing: number) => `${song === 1 ? 'Després de la següent cançó' : `D'aquí a ${song} cançons`}: ${standing} dempeus`,
    curveFirst: 'la següent',
    curveLast: (song: number) => `d'aquí a ${song}`,
    noWinnersHere: 'En aquesta quina no hi ha possibles guanyadors: la pestanya Dempeus diu qui queda.',
  },

  /** The Estat tab (D170, D173): how close everyone is, and the round's songs so far. Nothing of the future. */
  estat: {
    /** The chart's title (F45: short; the bars are cards, the numbers under them the songs missing). */
    chart: (kind: 'line' | 'bingo') => `Falten per a ${kind === 'line' ? 'línia' : 'quina'}`,
    /** Under the numbers along the bottom: what they count. */
    axis: 'cançons',
    /** A bar, read out. */
    barLabel: (missing: number, cards: number) =>
      `${cards} ${cards === 1 ? 'cartró' : 'cartrons'}: ${missing === 0 ? 'ja en tenen' : missing === 1 ? 'en falta 1' : `en falten ${missing}`}`,
    validCount: (n: number) => `${n} cartrons en joc en aquesta quina`,
    unknown: '—',
    gaps: {
      cards: 'Falten els cartrons impresos (cards.json).',
      inPlay: 'No hi ha cartrons en joc registrats.',
      landings: "Aquesta consola no ha vist totes les cançons d'aquesta quina.",
    } satisfies Record<ChartGap, string>,
  },

  /** The round's played songs, newest first (Estat, and Cerca before anything is typed). */
  played: {
    title: (n: number) => `Han sonat · ${n}`,
    newest: 'la més nova a dalt',
    newestInOrder: "la més nova a dalt, en l'ordre en què han sonat",
    none: 'Encara no ha sonat cap cançó en aquesta quina.',
    partial: "Aquesta consola no ha vist les primeres cançons d'aquesta quina.",
    /** A song's place in the round: "23a". */
    place: ordinal,
    now: 'ara sona',
    ago: (n: number) => (n === 0 ? "l'última" : `fa ${n}`),
  },

  /** The Cerca tab (D162, D170, D187): a song, or a card's private preview. */
  cerca: {
    modes: { songs: 'Cançons', card: 'Cartró' },
    modeLabel: 'Què cerques',
    /** The field's visible label (D-f); the placeholder is only a hint. */
    label: 'Cerca una cançó de la quina',
    placeholder: 'Títol o artista, encara que sigui a mitges',
    clear: 'Esborra la cerca',
    count: (n: number) => (n === 1 ? '1 cançó' : `${n} cançons`),
    ofRound: (total: number) => `de les ${total} de la quina`,
    noMatch: (query: string) => `Cap cançó de la quina s'assembla a «${query}».`,
    /** Where a found song stands. Never when it will play: that's the Futur's. */
    status: {
      now: 'Ara sona',
      played: (place: number, ago: number) => `Ha sonat: la ${ordinal(place)}, ${ago === 0 ? "l'última" : `fa ${ago}`}`,
      earlier: 'Ha sonat',
      notYet: 'Encara no ha sonat',
      unknown: "No se sap: aquesta consola no ha vist totes les cançons d'aquesta quina",
    },
    /** The card's number, typed on the tab's own keypad (so the tablet's keyboard never covers the card). */
    number: 'Número del cartró',
    keypad: 'Teclat del número del cartró',
    erase: 'Esborra una xifra',
    enter: 'Mostra el cartró',
    clearCard: 'Un altre cartró',
    hint: 'El número del cartró. ↵ el mostra: les cançons que han sonat i les que no, només aquí.',
    showFuture: 'Mostra el futur',
    notSold: 'Fora de la llista',
    noCards: 'Falten els cartrons impresos (cards.json): no es pot mirar cap cartró.',
    unknownCard: (id: number) => `No hi ha cap cartró #${id}.`,
    otherRound: (id: number, type: string) => `El #${id} és un cartró ${type}: no juga aquesta quina.`,
    playedOf: (n: number, total: number) => `${n} de ${total} han sonat`,
    rows: (rows: readonly number[]) => (rows.length === 1 ? `fila ${rows[0]}` : `files ${listing(rows.map(String))}`),
    lineMissing: (missing: number, rows: string) => (missing === 0 ? `Línia: ja la té (${rows})` : `Línia: en ${missing === 1 ? 'falta 1' : `falten ${missing}`} (${rows})`),
    bingoMissing: (missing: number) => (missing === 0 ? 'Quina: la té' : `Quina: en ${missing === 1 ? 'falta 1' : `falten ${missing}`}`),
    cellLabel: (title: string, played: boolean, ahead: number | null) => `${title}: ${played ? 'ha sonat' : ahead !== null ? `no ha sonat, sonarà d'aquí a ${ahead}` : 'no ha sonat'}`,
    waiting: "Demanant l'ordre de les cançons…",
    canWin: 'Pot guanyar',
    cannotWin: 'Ja no pot guanyar',
    winLine: (rows: string, n: number, title: string) => (n === 0 ? `Ja té línia, a la ${rows}.` : `La línia, a la ${rows}, a +${n} amb «${title}»: és la primera.`),
    winBingo: (n: number, title: string) => (n === 0 ? 'Ja té quina.' : `La quina, a +${n} amb «${title}»: és la primera.`),
    lostLine: (missing: number, at: number | null, first: number) =>
      at === null
        ? 'La línia no li arriba en aquesta quina.'
        : `${missing === 1 ? "Li'n falta 1" : `Li'n falten ${missing}`}, però la línia li arriba a +${at} i la primera ${first === 0 ? 'ja hi és' : `és a +${first}`}.`,
    lostBingo: (at: number | null, end: number | null) => (at === null ? 'La quina no li arriba.' : end === null ? `La quina, a +${at}.` : `La quina, a +${at}: s'acaba a +${end}.`),
    /** The Desgraciat round. */
    standing: 'Dempeus',
    fallen: 'Ha caigut',
    fallsAt: (n: number, title: string) => `Cau a +${n} amb «${title}».`,
    neverFalls: 'Cap de les seves cançons no sona en aquesta quina.',
  },

  /** The Desgraciat round's Dempeus tab: who is still standing (PRIVATE, like the Futur). */
  standing: {
    word: 'dempeus',
    of: (total: number) => `de ${total} cartrons`,
    countLabel: (n: number, total: number | null) => (total === null ? `${n} dempeus` : `${n} dempeus de ${total} cartrons`),
    seated: (n: number) => (n === 1 ? '1 assegut' : `${n} asseguts`),
    bar: (n: number, total: number) => `${n} dempeus i ${total - n} asseguts`,
    listLater: `Quan en quedin ${STANDING_LIST_MAX} o menys, hi veuràs els números.`,
    list: 'Cartrons dempeus',
    chip: (id: number) => `#${id}`,
    fallen: (id: number) => `#${id} ha caigut`,
    /** The landing that knocked cards out: "−3 amb «Titanium»". */
    drop: (n: number, title: string | null) => (title ? `−${n} amb «${title}»` : `−${n}`),
    last: "L'últim dempeus",
    claimLast: (id: number) => `Comprovar #${id}`,
    lastNote: (id: number) => `Pregunteu qui té el #${id}. Si ningú el té, decidiu vosaltres.`,
    none: 'No en queda cap dempeus: decidiu vosaltres com acaba la quina.',
    noCards: "No hi ha cartrons en joc registrats: no es pot comptar qui queda dempeus.",
  },

  /** The Desgraciat's finale on stage (D161, D166–D168, D180–D187; the Consola-Desgraciat-Final board). */
  finale: {
    /** The claim slot in the Desgraciat round (D167): it opens the finalists' pad. */
    start: "Final a l'escenari",
    startNote: { normal: 'quan en quedin 5–10', large: (n: number) => `en queden ${n}: pugeu-los` } satisfies Record<FinaleSize, unknown>,
    recommended: 'Recomanat',
    /** The claim slot once the finale is on: one finalist more («+ Finalista», D187). */
    add: 'Finalista',
    addNote: "un número més, si n'hi falta",
    /** The finalists' pad. */
    padLabel: 'Entrar els finalistes',
    padTitle: "Finalistes a l'escenari",
    padHint: 'el número de cada cartró, en pujar',
    display: 'Número de cartró',
    enter: 'Entra el número',
    close: 'Torna a la quina',
    closeNote: { start: 'tanca el teclat; la final no comença', add: 'tanca el teclat; no afegeix ningú' } satisfies Record<FinalePadMode, string>,
    begin: 'Començar final',
    /** The pad's big button during the finale: the new finalists join it. */
    join: 'Afegir a la final',
    count: (n: number) => (n === 1 ? '1 finalista' : `${n} finalistes`),
    needMore: (min: number) => `Calen com a mínim ${min} finalistes`,
    full: (max: number) => `Com a màxim ${max} finalistes`,
    chip: (id: number) => `#${id}`,
    removeChip: (id: number) => `Treu el #${id}`,
    /** The standing cards above the keys (F76): a tap types the number in, ↵ adds it. */
    picksTitle: (n: number) => `Dempeus · ${n}`,
    picksHint: 'toca el de cada finalista i prem ↵',
    pick: (id: number) => `Escriu el #${id}`,
    /** Read after a finalist's number (its ✓ is drawn). */
    picked: 'ja és finalista',
    card: (id: number) => `Cartró #${id}`,
    legend: '✓ no ha sonat · ✗ ha sonat',
    noCard: 'Sense el cartró a la tauleta: el portàtil el comprova en començar.',
    verdict: {
      standing: 'Dempeus. Afegit.',
      unchecked: 'Afegit. El portàtil el comprova.',
      duplicate: 'Ja és a la final.',
    } satisfies Partial<Record<FinaleVerdict, string>>,
    /** A number that isn't added, in private, and why (D168). */
    refusal: {
      fallen: 'Ja ha caigut',
      unknown: 'Aquest cartró no existeix',
      notThisRound: "No és d'aquesta quina",
      comeBack: 'Un caigut no torna a dempeus: només «Enrere»',
    } satisfies Record<FinaleRefusal, string>,
    /** The Dempeus tab as the stage. */
    word: { onStage: "a l'escenari", standing: 'dempeus' } satisfies Record<FinaleTabView['word'], string>,
    countLabel: (n: number, word: string) => `${n} ${word}`,
    row: 'Els finalistes, en ordre',
    edit: 'Editar',
    addOne: 'Afegir',
    reversed: 'Al revés',
    remove: (id: number) => `Treu el #${id} de la final`,
    fallen: (id: number) => `#${id} ha caigut`,
    winner: (id: number) => `#${id} guanya`,
    saved: 'Salvats!',
    savedLabel: 'Salvats! La cançó és a tots els cartrons que queden: no compta per a ningú.',
    /** One left: the big button is the cue (D169: the fanfare waits for it). */
    celebrate: 'Celebrem!',
    celebrateNote: (id: number) => `el #${id} guanya · prem quan acabeu de parlar`,
    /** Enrere's note while the last landing's fallen are shown: it undoes the whole landing (D183). */
    backNote: 'els torna a dempeus',
    /** The ring and the next-song panel once the finale has its winner. */
    ringLabel: 'La final té guanyador: no aterra cap més cançó fins que premeu «Celebrem!»',
    nextDone: "Ja no n'aterra cap: la final s'ha acabat.",
  },

  pause: {
    elapsed: (clock: string) => `Pausa des de fa ${clock}`,
    end: 'Acaba la pausa',
    start: 'Pausa',
    /** At a round's intro, where «Comprovar cartró» is (F59): Pausa on its own button, held to start. */
    holdNote: 'mantén: «Tornem de seguida»',
  },

  /** The presenter-paced Check (D107–D126; boards Consola-Comprovacio-Ritme, -Casos, -Revisio, -Desgraciat). */
  check: {
    /** "Cartró #57" (Londrina, in capitals by CSS). */
    card: (cardId: number) => `Cartró #${cardId}`,
    /** Spoken: the panel with the claimed card. */
    cardLabel: (cardId: number) => `Comprovació del cartró ${cardId}`,
    /** The claim's chip: "Línia", "Quina", and the Desgraciat round's short name, "Desgraciat" (D251). */
    kind: { line: CA.line, bingo: CA.bingo, standing: CA.desgraciatShort } satisfies Record<WinKind, string>,
    /** "1 de 2": this card among the claimed ones. */
    ofCards: (n: number, total: number) => `${n} de ${total}`,
    verdict: {
      complete: (kind: WinKind, row: number | null) =>
        kind === 'line' ? `Té línia: la fila ${(row ?? 0) + 1} és completa` : kind === 'bingo' ? 'Té quina: han sonat totes' : "Dempeus: no n'ha sonat cap",
      missing: (position: number, title: string) => `Falla a la ${ordinal(position)}: «${title}»`,
      fallen: (position: number, title: string) => `Ha caigut a la ${ordinal(position)}: «${title}»`,
      /** "és un cartró especial, i aquesta quina juga els normals" (the types' short names, lowercase). */
      wrongType: (cardType: string | null, roundType: string) =>
        cardType ? `Tipus erroni: és un cartró ${cardType}, i aquesta quina juga els ${roundType}s` : "Tipus erroni: és un cartró d'un altre tipus",
      unknownCard: 'Aquest cartró no existeix',
    },
    warnings: {
      notSold: 'Fora de la llista de cartrons en joc',
      completeSince: (n: number, kind: WinKind) => `${kind === 'standing' ? "L'únic dempeus" : 'Complet'} ${n === 0 ? 'amb l’última cançó' : n === 1 ? 'fa una cançó' : `fa ${n} cançons`}`,
    },
    /** The verdict under the card, on a fail: a big ✗ and the word, beside the song that failed it. */
    failed: 'Fallada',
    nextTag: 'Següent',
    suspenseNow: 'Resol ara',
    suspenseNote: 'Salta el suspens',
    skipped: 'no es destaparà',
    /** A cell's spoken state. */
    cellLabel: (title: string, mark: 'ok' | 'bad' | null, revealed: boolean, kind: WinKind, suspense: 'planned' | 'active' | null = null) => {
      const song = mark === null ? title : `${title}: ${(mark === 'ok') === (kind !== 'standing') ? CA.landed.toLowerCase() : CA.notLanded.toLowerCase()}${revealed ? ', destapada' : ''}`;
      return suspense ? `${song}, ${suspense === 'planned' ? 'amb suspens' : 'suspens en curs'}` : song;
    },
    back: 'Enrere',
    backNote: 'treu una marca',
    discardNote: 'Descarta el cartró',
    review: 'Revisió manual',
    reviewNote: 'sense resultat',
    /** A card claimed too (D110): the claim pad. */
    add: 'Candidat',
    /** The next song inside «Destapa»: "ABBA · 2 de 3" (up to where the reveals stop). */
    nextLine: (artist: string, at: number, of: number) => [artist, `${at} de ${of}`].filter(Boolean).join(' · '),
    /** Spoken: the next song «Destapa» reveals. */
    nextLabel: (title: string, at: number, of: number) => `Ara destapes: ${title}, ${at} de ${of}`,
    /** After «Enrere» (D134): what sounds again, and «Seguides» off for this card. */
    backDone: (title: string | null, autoOff: boolean) =>
      `${title ? `Enrere: torna a sonar «${title}».` : "Enrere: torna la música d'abans de la comprovació."}${autoOff ? " «Seguides» s'ha apagat." : ''}`,
    /** The big button (ANIMATIONS.md › check-pace). */
    big: {
      reveal: 'Destapa',
      revealNote: 'toca: la següent cançó',
      /** The button's own three dots step after it (`busy`, ANIMATIONS.md › busy), so no «…» in the words. */
      revealing: 'Destapant',
      revealingNote: 'fins al senyal · toca: atura-les',
      /** Its second level, on its strip (D368): held, «Seguides» (D107) reveals in a row until a tap or A stops it; the
       *  remote's A held at the strip's end reveals in a row while it's held. */
      strip: 'Seguides',
      celebrate: 'Celebrem!',
      celebrateNote: 'prem quan acabeu de parlar',
      celebrateFor: (ids: readonly number[]) => `${listing(ids.map((id) => `el #${id}`))} ${ids.length === 1 ? 'ha' : 'han'} guanyat · prem quan acabeu de parlar`,
      validNext: 'Vàlid · següent',
      validNextNote: 'sense fanfàrria: la festa, en acabar',
      fail: 'Fallada',
      failNote: 'prem quan acabeu de parlar',
      /** Between two cards: the next one comes on screen by itself. */
      cuedPass: 'Vàlid',
      cuedFail: 'Fallat',
      cuedNote: 'el següent cartró entra sol',
      /** The last card's pass: its plaque shows for a moment, then the Celebration comes by itself (whats-left 3.4). */
      cuedLastNote: 'la festa comença sola',
    },
    claims: 'Cartrons cantats',
    /** The claimed cards' chips. */
    status: {
      queued: 'A la cua',
      checking: 'Comprovant',
      reviewing: 'En revisió',
      valid: 'Vàlid',
      invalid: 'Fallat',
      discarded: 'Descartat',
    } satisfies Record<ClaimStatus, string>,
    checkNow: (id: number) => `Comprova el #${id}`,
    /** No Check on screen (after a Back during a Check, U104): the queued cards wait for a press. */
    none: 'Cap cartró a la pantalla: trieu quin voleu comprovar.',
    /** No Check on screen after a discard, with an earlier pass's Celebration waiting for its press (2.2). */
    noneDiscarded: 'Cartró descartat: no en queda cap per comprovar.',
    /** No Check on screen, every card decided: a show page restarted after the last card's cue (its Celebration waits
     *  for «Celebrem!», or the Check ends as Pausa does). */
    noneChecked: 'Tots els cartrons estan comprovats.',
  },

  /** The Review («Revisió manual», D119–D125; board Consola-Comprovacio-Revisio, a draft: U77). */
  review: {
    nowPlaying: CA.nowPlaying,
    chip: (cardId: number) => `En revisió · #${cardId}`,
    continue: 'Continua la comprovació',
    continueNote: (title: string | null) => (title ? `torna a destapar on era: la següent és «${title}»` : 'torna a destapar on era'),
    win: 'Dona-la per bona',
    winNote: 'a mà: la fanfàrria i la celebració',
    lose: 'Dona-la per dolenta',
    loseNote: 'a mà: el moment de fallada',
    discard: 'Descarta el cartró',
    discardNote: "sense fanfàrria ni fallada; torna la música d'abans",
    /** The triangle on a decision against the card. */
    against: 'va contra el cartró',
    confirm: {
      title: { win: 'Dona-la per bona?', lose: 'Dona-la per dolenta?' },
      warnWin: (missing: string | null) => (missing ? `El cartró no passa: hi falta «${missing}».` : 'El cartró no passa.'),
      warnLose: (kind: WinKind) => (kind === 'standing' ? "El cartró passaria: no n'ha sonat cap." : 'El cartró passaria: han sonat totes.'),
      text: {
        win: 'Les cançons que queden no es destapen: sonen la fanfàrria i la celebració, com si hagués passat. Al registre hi consta com a decisió a mà.',
        lose: 'Les cançons que queden no es destapen: sona el moment de fallada, com si hagués fallat. Al registre hi consta com a decisió a mà.',
      },
      cancel: 'Torna a la revisió',
      yes: { win: 'Sí, dona-la per bona', lose: 'Sí, dona-la per dolenta' },
    },
  },

  celebration: {
    /** The presenters' own label for the win (the screens shout nothing in the Desgraciat round). */
    title: CA.shout satisfies Record<WinKind, string>,
    cards: (ids: readonly number[]) => (ids.length === 1 ? CA.card(ids[0]) : `Cartrons ${ids.map((id) => `#${id}`).join(', ')}`),
    winningSong: (title: string) => `Cançó guanyadora: ${title}`,
    music: 'Música de celebració',
    short: { winningSong: 'Guanyadora', lastReveal: 'Última destapada', victory: 'Victòria' },
    choices: { winningSong: 'Cançó guanyadora', lastReveal: 'Última destapada', victory: 'Victòria', holdMusic: 'Música de fons' } satisfies Record<CelebrationMusic, string>,
    suggested: 'suggerida',
    musicForLater: 'Si el cartró és bo, la celebració començarà amb aquesta música.',
    continueLine: 'Prem «Següent» per continuar la quina.',
    /** The cluster's big button after a Bingo or the last card standing (F22), A's default. */
    toInterval: 'Passa al descans',
    winnersTitle: 'Guanyadors',
  },

  winnerForm: {
    name: 'Nom (opcional)',
    notes: 'Notes',
    /** Where «Desa» was (F12: the form saves as it's typed). */
    saving: 'Desant…',
    saved: 'Desat',
    offline: 'Sense connexió: es desarà quan torni',
    privacy: 'Privat: només a la consola i a les dades del núvol.',
    edit: 'Edita',
    close: 'Tanca',
  },

  winnersList: {
    title: CA.winners,
    empty: 'Encara no hi ha guanyadors.',
    item: (kind: WinKind, cardId: number) => `${kindLabel[kind]} · ${CA.card(cardId)}`,
    noName: 'Sense nom',
  },

  interval: {
    title: CA.scene.interval,
    /** When the Break ends (F31, F51): the ± steps and the end in a native time field, each saved at once; the ring. */
    endsAt: 'Acaba a les',
    endsGroup: 'Quan acaba el descans',
    step: (min: number) => (min > 0 ? `+${min}` : `−${Math.abs(min)}`),
    stepLabel: (min: number) => (min > 0 ? `Allarga el descans ${min} min` : `Escurça el descans ${Math.abs(min)} min`),
    /** The ring's face (as the projector's: F31): the minutes left, then «Ara» once the time is up; and spoken. */
    ringUnit: 'min',
    ringNow: 'Ara',
    ringLabel: (minutes: number | null) => (minutes === null ? "El descans s'ha acabat: ara" : `Queden ${minutes} ${minutes === 1 ? 'minut' : 'minuts'} de descans`),
    /** The next round's prizes, spoken (the panel shows only the prizes: F53). */
    prizes: (round: string) => `Premis de la ${round}`,
    /** The cluster's big button in a break (D195), A's default: the next round's intro, its words on two lines, the
     *  second smaller (the user's F47: "Introducció següent quina"). */
    start: 'Introducció',
    startSub: 'següent quina',
    /** A countdown «Auto» chose, steering the night (`interval.steered`, while it's still Auto's): its exact length, and
     *  why («Descans de 2:25: anem tard.»: shorter than planned; «… anem d'hora.»: longer). */
    steered: (sec: number, late: boolean) => `Descans de ${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}: ${late ? 'anem tard' : "anem d'hora"}.`,
  },

  /** «Ara sona» with the playlist of the breaks, Pausa or the end (IntervalMusic; D196: the left column's top). */
  intervalMusic: {
    title: CA.nowPlaying,
    sets: { breaks: 'Música del descans', pausa: 'Música de fons', end: 'Música del final' } satisfies Record<MusicSet, string>,
    /** ⏮ and ⏭, icons only (5 Dec 2026): their names, spoken and as the pointer's tooltip. */
    back: 'Cançó anterior',
    skip: 'Cançó següent',
    background: 'Posa música de fons',
    backgroundPlaying: 'Música de fons',
    resume: 'Reprèn la música del descans',
    entrance: 'Reprèn la música d’entrada',
    closing: 'Reprèn la música del final',
    start: 'Posa música local',
    stopSpotify: 'Posa Spotify en pausa',
    resumeSpotify: 'Reprèn Spotify',
    spotifyStopped: 'Spotify en pausa',
    silence: 'Silenci absolut',
    silent: 'Silenci',
    hold: 'Mantén premut 1,5 segons per silenciar-ho tot. Llisca fora del botó per cancel·lar.',
  },

  /** «Ara sona» in one line, over the pads, Cerca and the Check board (NowLine; D196, D199). No label is drawn (Q3). */
  nowLine: {
    /** Spoken: its indicator while the music from before a Check plays far down under it (D118, D191). */
    low: "Sona baixa: és la música d'abans de la comprovació",
    /** Spoken, the whole line. */
    aria: (what: string) => `${CA.nowPlaying}: ${what}`,
  },

  /**
   * «Llançament» and «Tempesta» (logic/throw-songs.ts; the Consola-Llancament-Tempesta board). The storm's name is
   * provisional (U137).
   */
  throws: {
    names: {
      throw: { label: 'Llançament', sub: null, start: 'toca: sona el llançament', replace: 'toca: canvia al llançament' },
      storm: { label: 'Tempesta', sub: 'de blat de moro', start: 'toca: sona la tempesta', replace: 'toca: canvia a la tempesta' },
    } satisfies Record<ThrowSong, { label: string; sub: string | null; start: string; replace: string }>,
    /** A tap while it plays, and while a tap has stopped it. */
    stop: 'toca: atura',
    resume: 'toca: continua',
    /** The hold, on its strip (or over the whole button in the top row). */
    restart: 'Des del principi',
    /** Spoken: what each gesture does. */
    howTo: (tap: string) => `${tap}; mantén per tornar a començar des del principi`,
    /** While it's on: its time from the hook, and its length (spoken on the button; F46: no bar). */
    time: (at: string, total: string) => `${at} de ${total}`,
  },

  /** The volume sliders, in the menu (logic/volumes.ts; D139, D157–D159). */
  volumes: {
    title: 'Volums',
    note: '0 dB és el nivell de referència. La marca indica el valor inicial.',
    groups: { general: 'General', songs: 'Cançons', music: 'Música de cada moment', moments: 'Moments forts', effects: 'Efectes' } satisfies Record<VolumeGroup, string>,
    keys: {
      master: { label: 'General', note: 'Ajusta tota la mescla sense canviar els nivells dels canals.' },
      songs: { label: 'Cançons', note: '0 dB és el nivell de referència. La marca de cada barra indica el volum inicial.' },
      songsParlem: { label: 'Parlem', note: 'Canvi de volum mentre parleu. A 0 dB es manté el nivell del canal.' },
      check: { label: 'Comprovació', note: 'Inclou els fragments de cançó, el disc ratllat i els batecs.' },
      doors: { label: "Música d'entrada", note: 'Comparteix la llista del descans, però té un volum propi.' },
      intros: { label: 'Presentació de cada quina', note: null },
      breaks: { label: 'Música del descans', note: 'Ajusta la llista entre quines sense canviar el volum de l’entrada ni del comiat.' },
      pausa: { label: 'Música de fons', note: 'Sona en entrar en pausa. Parlem no en redueix el volum.' },
      holdMusic: { label: "Música d'espera", note: null },
      end: { label: 'Música del final', note: null },
      chime: { label: 'Campaneta', note: 'Sona quan activeu Anunci.' },
      throws: { label: 'Llançament i tempesta', note: 'També ajusta la tempesta de blat de moro.' },
      win: { label: 'Victòria', note: 'Ajusta alhora la fanfàrria, la celebració i la cançó guanyadora.' },
      fail: { label: 'Fallada', note: 'Ajusta la fanfàrria i la cançó que sona després.' },
      finalLap: { label: 'Última volta', note: 'La prova fa sonar la fanfàrria sola i després sobre les cançons.' },
      djFx: { label: 'Efectes de DJ', note: 'Pujades, cops i xiulets de les transicions.' },
      padFx: { label: 'Efectes manuals', note: 'Només els que activeu des de la pestanya Efectes.' },
      ticks: { label: 'Bombo', note: 'Ajusta els tics de cada gir.' },
    } satisfies Record<VolumeKey, { label: string; note: string | null }>,
    value: decibels,
    defaultValue: (db: number) => `Per defecte: ${decibels(db)}`,
    less: (label: string) => `${label}: baixa 1 dB`,
    more: (label: string) => `${label}: puja 1 dB`,
    spotify: 'Ajust addicional sobre el canal del moment. A 0 dB es manté el nivell d’entrada.',
    spotifyBackground: 'Ajust addicional sobre «De fons» només quan Spotify està en pausa.',
  },

  roundStart: {
    /** The night's first intro before its round is named: the panel's name. */
    welcome: CA.scene.welcome,
    /** The Welcome's big button, on to round 1's prizes: «Premis», with the round under it, read as one. */
    prizes: 'Premis',
    prizesOf: (round: string) => `de la ${round}`,
    /** The cluster's big button once the round is introduced (F2), A's default; no note (Q29). */
    shuffle: 'Barreja',
  },

  before: {
    title: CA.scene.before,
    /** The plan's start, then its clock time (bold) and how long until it (the user, 4 Dec 2026). */
    startAt: 'Inici previst:',
    /** Whole minutes to the start, rounded up (the Break ring's count), in hours past an hour as the phones say it:
     *  «d'aquí a 42 min», «d'aquí a 1 h 20 min» (the user, 7 Dec 2026: "should say minutes or something"). */
    startIn: (minutes: number) => `d'aquí a ${formatMinutes(minutes)}`,
    startNow: 'Ara',
    /** Past the start: how late, in the Drift chip's words («+3 min»). */
    startLate: (drift: string) => drift,
    /** The cluster's big button at the doors (D304): a tap only. */
    start: 'Començar la nit',
    startNote: 'toca: comença la benvinguda',
  },

  after: { title: 'Final de la nit', thanks: CA.thanks },

  prizes: {
    /** The prize table's groups, and its columns (spoken: the table shows no head). */
    group: CA.prizeKind satisfies Record<WinKind, string>,
    giver: 'Qui el dona',
    prize: 'Premi',
    /** Who gives a prize no sponsor gave: the club (the phones' Premis says it so too). */
    club: 'Barrakudes',
    /** Before the money-only sponsors to thank with a round's prizes. */
    thanks: 'Agraïu també',
    openingThanks: 'Agraïu el suport econòmic a l’associació',
    none: 'Sense premi',
    noPlan: "Encara no hi ha pla de la nit: deseu-lo des de l'Admin.",
    /** With the round's name (plan.ts roundTitle). */
    noRound: (name: string) => `El pla no té la ${name}.`,
    secret: 'Secrets: els mòbils encara no els veuen',
    reveal: 'Revelar premis',
    revealed: 'Revelats: els mòbils ja els veuen',
  },

  tabs: { label: 'Ajudes', state: 'Estat', standing: 'Dempeus', search: 'Cerca', future: 'Futur', prizes: 'Premis', effects: 'Efectes' },

  cheatSheet: {
    /** "Premis de la Quina 4", with the round's name (plan.ts roundTitle). */
    prizes: (name: string) => `Premis de la ${name}`,
    specialRules: CA.specialRound,
    keys: 'Tecles del portàtil (pla B)',
  },

  /** The laptop's Plan B keys: the printed Xuleta's too (packages/ui/night-sheet.ts, D634). */
  showKeys: SHOW_KEYS,

  sounds: {
    stingers: 'Fanfares',
    effects: 'Efectes',
    names: {
      'mkwii-final-lap': 'Última volta',
      'mkwii-mission-clear': 'Missió complerta',
      'mkwii-mission-failure': 'Missió fallida',
      'mkwii-low-place-fanfare': 'Fanfara de cua',
      'among-us': 'Among Us',
      'anime-wow': 'Anime wow',
      boom: 'Bum',
      'bum-bum-buaaa': 'Bum bum buaaa',
      buzzer: 'Brunzidor',
      correct: 'Correcte',
      'duck-quack': 'Ànec',
      'fear-melody': 'Por',
      heaven: 'Cel',
      horn: 'Botzina',
      'metal-gear-alert': 'Alerta',
      'orchestra-hit': "Cop d'orquestra",
      'sad-trombone': 'Trombó trist',
      'spongebob-boowomp': 'Boowomp',
      'spongebob-fail': 'Fracàs',
      tada: 'Tatxan!',
    } satisfies Partial<Record<SoundName, string>> as Partial<Record<SoundName, string>>,
  },

  /** The claim pad (D110, D126; boards Consola-Comprovacio-Ritme ①, -Casos ⑤). */
  numpad: {
    label: 'Cantar cartrons',
    /** What's claimed: the show knows it, so the pad doesn't ask (F13). */
    title: (kind: WinKind) => (kind === 'standing' ? CA.concepts.lastStanding : `Han cantat ${kindLabel[kind].toLowerCase()}`),
    same: 'tots els números, el mateix premi',
    display: 'Número de cartró',
    keypad: 'Teclat del número',
    chip: (id: number) => `#${id}`,
    removeChip: (id: number) => `Treu el #${id}`,
    unknown: 'Aquest cartró no existeix',
    unknownChip: 'no existeix',
    back: 'Esborra',
    /** D164: it closes the number entry and goes back to the round's screen. */
    cancel: 'Torna a la quina',
    /** ↵, under the 9 (F20): the typed number becomes a chip. */
    enter: 'Afegeix el número com a candidat',
    full: (n: number) => `Com a màxim ${n} cartrons alhora`,
    submit: (ids: readonly number[]) => (ids.length === 0 ? 'Comprovar' : ids.length === 1 ? `Comprovar el #${ids[0]}` : `Comprovar ${ids.length} cartrons`),
    submitNote: (kind: WinKind, ids: readonly number[]) => [kindLabel[kind], ids.length ? listing(ids.map((id) => `#${id}`)) : null].filter(Boolean).join(' · '),
  },

  /** The Wii remote (optional, paired with the laptop): the menu's row, the Comandament dialog, the badges. */
  wii: {
    title: CA.wii.title,
    status: { connected: 'Connectat', connecting: 'Connectant…', disconnected: 'Desconnectat', lost: "S'ha desconnectat", unsupported: 'No disponible aquí' } satisfies Record<WiiStatus, string>,
    connect: 'Connectar',
    open: 'Veure el comandament',
    close: 'Tancar',
    connectNote: "Aparelleu-lo abans, un sol cop, al portàtil amb l'app MacWiiPair i el botó vermell SYNC (sota la tapa de les piles); després, «Connectar» i trieu-lo a la llista.",
    /** Any computer's console in Chrome can host the remote, or the Mac app (D380): not only the laptop's. */
    unsupportedNote: "Aquest navegador no pot connectar el comandament. Connecteu-lo des d'una consola oberta amb Chrome en un ordinador (Mac, Windows o Linux) o des de l'app Quina Musical del Mac, allà on estigui aparellat.",
    demo: 'Comandament de prova (només en desenvolupament)',
    /** The remote is connected to another console (any computer's, D380): this one shows it, it can't connect it. */
    elsewhere: 'Connectat a una altra consola.',
    /** The remote is the Mac app's (its supervisor reads it, M7). */
    inApp: "Connectat a l'app Quina Musical del portàtil.",
    battery: (level: number) => `Bateria ${Math.round(level * 100)} %`,
    batteryLow: 'Queda poca bateria: canvieu les piles al descans.',
    /** The remote's range (wii/drops.ts): how often it dropped lately. */
    drops: (n: number) => (n === 1 ? "1 caiguda en els últims 10 minuts" : `${n} caigudes en els últims 10 minuts`),
    dropsWarn: "S'ha desconnectat sovint: acosteu-vos al portàtil o tingueu la tauleta a mà.",
    /** The shake gesture's switch (D144, D148), in the menu and on the dialog's shake row. */
    shake: CA.wii.shake.switchLabel,
    shakeNote: CA.wii.shake.switchNote,
    shakeDefault: CA.wii.shake.switchDefault,
  },

  menu: {
    title: 'Menú',
    /** Under the title: this device and the round, by its name alone ("Tauleta · Quina 3": S.round; no total, D305). */
    subtitle: (label: string | null, round: string | null) => [label, round].filter(Boolean).join(' · '),
    close: 'Tanca',
    device: 'Aquest dispositiu',
    labelField: 'Nom del dispositiu',
    labelNote: 'Les ordres porten el nom nou quan es torna a carregar la pàgina. El nom diu qui ha premut cada botó.',
    theme: 'Tema',
    themes: { auto: 'Auto', light: 'Clar', dark: 'Fosc' } satisfies Record<Theme, string>,
    /** This tablet's touch sounds (U182), beside the volume sliders. */
    uiSounds: 'Sons de la tauleta',
    uiSoundsNote: 'Clics suaus en tocar els botons, només en aquesta tauleta. La música no canvia.',
    uiSoundsLaptop: 'Al portàtil del show, sempre en silenci: el seu so va als altaveus.',
    night: 'La nit',
    end: 'Acabar la nit',
    endNote: 'Mantén premut · passa al final de la nit',
    gameEnd: 'Final previst de la nit',
    game: 'Joc',
    pause: 'Pausa',
    pauseNote: 'Projector i mòbils: «Tornem de seguida»',
    /** The phones' «LÍNIA!»/«QUINA!» over a card that completes one (D289; logic/announce-wins.ts), on by default. */
    announceWins: 'Anunciar Línia i Quina als mòbils',
    phoneMotionLabel: 'Animacions als mòbils',
    phoneMotion: { free: 'Lliure', auto: 'Auto', few: 'Poques', none: 'Cap' },
    phoneMotionHint: {
      free: 'Cada jugador tria. Per defecte, totes.',
      auto: 'Els mòbils lents en mostren menys si el jugador no ha triat.',
      few: 'Com a màxim, poques. Es mantenen el bombo i les bombetes.',
      none: 'Sense animacions a cap mòbil.',
    },
    /** D366: music back after an unasked silence, on by default (GameSettings.safetyNet). */
    safetyNet: "Xarxa de seguretat: torna a posar música si s'atura",
    safetyNetNote: "Encesa, si la música s'atura sola o la cançó següent no es pot carregar, torna l'última cançó (o la música del moment). Apagada, el silenci es queda; l'avís surt igualment.",
    /** Every round's Shuffle with its show, on by default (GameSettings.shuffleEveryRound). */
    shuffleEveryRound: 'Barreja a cada quina',
    shuffleEveryRoundNote: "Apagat, només la primera quina té l'animació. A les altres es barreja igual i el bombo surt de cop.",
    announceWinsNote: `Encès, el mòbil mostra «${CA.shout.line}» o «${CA.shout.bingo}» sobre el cartró que la fa. Apagat, el cartró només queda marcat.`,
    phase: 'Fase',
    phaseAuto: 'Automàtica',
    winners: CA.winners,
    planB: 'Xuleta del pla B',
    planBNote: 'Tecles del portàtil',
    /** Opens the presenters' running script (NightScript; its words are script-text.ts's). */
    script: 'Guió de la nit',
    scriptNote: 'Què dir i què tocar a cada moment.',
    tools: 'Eines',
    confirmLine: 'Confirmar la línia sense comprovació',
    confirmLineNote: "Mantén premut · només si no s'ha pogut comprovar",
    danger: 'Pànic i final de la nit',
    panic: 'Silenci absolut',
    panicNote: 'Mantén premut: silencia-ho tot al moment',
    wiiNote: "S'aparella al portàtil, no aquí. És opcional: la consola fa tot el que fa el comandament.",
    lan: 'Obre la consola en un altre mòbil',
    lanNote: "Escanegeu-lo amb un mòbil connectat al mateix punt d'accés.",
    lanLocalhost: "Obriu aquesta consola amb l'adreça IP del portàtil perquè el codi serveixi en un altre dispositiu.",
    lanLabel: 'Mòbil admin',
  },

  /** The menu's «Proves» card (logic/tests-mode.ts): only when the relay runs with `--test`, never on the night. */
  tests: {
    title: 'Proves',
    note: 'Només en proves: a la nit no surt mai.',
    reset: 'Nova partida',
    /** The show page reloads with ?fresh=1 and unlocks by itself (no click with the night's flags): the new Game waits
     * at the doors for «Començar la nit» (D304). */
    resetNote: 'Mantén premut · el portàtil comença una partida nova, a les portes; la nit comença amb «Començar la nit»',
    round: 'Ronda',
    intro: 'Anar a la presentació',
    introNote: 'La ronda triada surt al projector, sense cap cançó comptada.',
    songs: 'Comptades',
    songsValue: (n: number) => (n === 1 ? '1 cançó' : `${n} cançons`),
    songsLess: 'Una cançó menys',
    songsMore: 'Una cançó més',
    play: (n: number) => (n === 0 ? 'Anar-hi sense cap cançó' : n === 1 ? "Anar-hi després d'1 cançó" : `Anar-hi després de ${n} cançons`),
    playNote: "Barreja nova; la música d'espera sona fins a Següent.",
  },

  /** The menu's «Sons automàtics» (D237; AutoSounds.svelte): each sound the show plays by itself, on or off. */
  autoSounds: {
    title: 'Sons automàtics',
    note: "Els sons que el show fa sol. Apagat, no sona encara que la barra de volum estigui alta. Es desa per a tota la nit.",
    keys: {
      drumTicks: { label: 'Tics del bombo', note: 'Cada pas d’una carta pel marcador fa un tic.' },
      djFx: { label: 'Efectes de DJ', note: 'Pujades, cops i xiulets de les transicions entre cançons' },
      finalLap: { label: '«Última volta»', note: "Des d’Efectes la podeu fer sonar encara que estigui desactivada." },
      winFanfare: { label: 'Fanfàrria de victòria', note: 'La fanfàrria i el cop quan es confirma un premi' },
      failFanfare: { label: 'Fanfàrria de fallada', note: "En apagar-la, la cançó d’error entra sense esperar." },
    } satisfies Record<AutoSound, { label: string; note: string }>,
  },

  /** The PA's sound test (D229; SoundTest.svelte): each kind in turn, on a loop at its slider's level. */
  soundTest: {
    title: 'Prova de so',
    note: 'Per ajustar els altaveus: cada so sona en bucle al seu volum; moveu-ne la barra mentre sona.',
    start: 'Comença la prova',
    /** Under the start button while the test can't run (`soundTest` is only allowed in `before`). */
    unavailable: 'Només abans de la primera quina, amb res sonant.',
    playing: 'Sona ara',
    position: (n: number, count: number) => `${n} de ${count}`,
    /** On a step whose automatic sound is off (D237): the test plays it anyway, the night won't. */
    autoOff: 'apagat a Sons automàtics',
    prev: 'Anterior',
    next: 'Següent',
    stop: 'Atura la prova',
    /** What each kind plays in the test. */
    plays: {
      songs: 'Trossos de cançons, com a la quina',
      songsParlem: 'Trossos de cançons, baixos com amb Parlem',
      check: 'Trossos de cançó, com a la comprovació',
      doors: "La música d'entrada mentre es venen els cartrons",
      intros: 'La música de presentació de cada quina',
      breaks: 'La llista del descans',
      pausa: 'La llista que sona en entrar en pausa',
      end: 'La llista del final',
      chime: "La campaneta de l'Anunci",
      throws: 'La cançó del llançament',
      win: 'La música de victòria, amb la fanfàrria',
      fail: 'La música de fallada, amb la fanfàrria',
      finalLap: "La fanfàrria sola i després amb cançons",
      djFx: 'Una pujada i un cop',
      padFx: "Els efectes de la pestanya Efectes, l'un rere l'altre",
      ticks: 'Una volta completa del bombo',
    } satisfies Record<SoundTestKind, string>,
  },

  /** «Avís als mòbils» in the menu (PhonesNotice.svelte): the «Avís» strip every phone shows on its home screen, as
   *  Admin's «Avís als mòbils» sets it too. */
  phonesNotice: {
    title: 'Avís als mòbils',
    now: 'Ara als mòbils:',
    none: 'Ara els mòbils no en mostren cap.',
    unknown: 'El núvol no respon: ara no es pot canviar.',
    field: "Text de l'avís",
    hint: (max: number) => `Surt a dalt de la pantalla d'inici dels mòbils, després d'«Avís:». Màxim ${max} caràcters.`,
    publish: 'Publica',
    clear: 'Treu',
    publishing: "S'està publicant…",
    clearing: "S'està traient…",
    published: 'Publicat: ja surt als mòbils.',
    cleared: 'Tret: els mòbils ja no en mostren cap.',
    failed: "No ha arribat al núvol. Torna-ho a provar.",
  },

  /** «Cartrons venuts» in the menu (D234; CardsAdd.svelte): add the cards sold on the night to the cards in play, or
   *  take out one entered by mistake («Treu»). */
  cardsAdd: {
    title: 'Cartrons venuts',
    inPlay: (count: number) => (count === 1 ? '1 cartró en joc' : `${count} cartrons en joc`),
    none: 'Encara no hi ha cap cartró en joc.',
    field: 'Afegeix o treu cartrons',
    placeholder: '400-450, 452',
    hint: 'Un interval (400-450) o números solts, separats per comes.',
    add: 'Afegeix',
    remove: 'Treu',
    preview: (count: number, ranges: string, already: number) =>
      `${count === 1 ? `S'hi afegirà el ${ranges}` : `S'hi afegiran ${count} cartrons: ${ranges}`}${already ? ` · ${already === 1 ? '1 ja hi era' : `${already} ja hi eren`}` : ''}`,
    /** After the add preview, when some typed cards are in play: what «Treu» would take out instead. */
    removeClause: (count: number, ranges: string) => ` · «Treu» en trauria ${count} (${ranges})`,
    /** Every typed card is in play already: only «Treu» would do something. */
    allIn: (count: number, ranges: string) => (count === 1 ? `Ja és en joc: «Treu» el trauria (${ranges})` : `Ja són en joc: «Treu» els trauria (${ranges})`),
    error: {
      token: (token: string) => `«${token}» no és ni un número ni un interval`,
      tooLarge: (token: string) => `«${token}» és un interval massa gran`,
      unknown: (ranges: string, count: number) => (count === 1 ? `El ${ranges} no és cap cartró imprès` : `No són cartrons impresos: ${ranges}`),
      already: 'Ja són tots en joc',
      notIn: (ranges: string, count: number) => (count === 1 ? `El ${ranges} no és en joc` : "Cap d'aquests cartrons no és en joc"),
      tooLong: "La llista de cartrons en joc ja no hi cap: afegiu-los des de l'Admin",
      tooLongRemove: "La llista de cartrons en joc ja no hi cabria: canvieu-la des de l'Admin",
      refused: "El show no els ha acceptat: torneu-ho a provar o afegiu-los des de l'Admin",
      refusedRemove: "El show no els ha tret: torneu-ho a provar o canvieu la llista des de l'Admin",
    },
    /** The Notice once the engine has merged them (`cards.lastAdd`): what joined, what was in already (another console
     *  may have added them a moment before), and the cards in play now. */
    done: (added: { count: number; ranges: string }, already: { count: number; ranges: string }, total: number) => {
      const was = already.count === 1 ? `el ${already.ranges} ja hi era` : `${already.count} ja hi eren (${already.ranges})`;
      if (added.count === 0) return `${already.count === 1 ? `El ${already.ranges} ja hi era` : `Ja hi eren tots: ${already.ranges}`}. N'hi ha ${total} en joc.`;
      const joined = added.count === 1 ? `Afegit el ${added.ranges}` : `Afegits ${added.count} cartrons (${added.ranges})`;
      return `${joined}${already.count ? `; ${was}` : ''}. Ara n'hi ha ${total} en joc.`;
    },
    /** The Notice once the engine has taken them out (`cards.lastRemove`): what went, what wasn't in (another console may
     *  have taken them out a moment before), and the cards in play now. */
    removed: (removed: { count: number; ranges: string }, notIn: { count: number; ranges: string }, total: number) => {
      const wasnt = notIn.count === 1 ? `el ${notIn.ranges} no hi era` : `${notIn.count} no hi eren (${notIn.ranges})`;
      if (removed.count === 0) return `${notIn.count === 1 ? `El ${notIn.ranges} ja no hi era` : `Ja no hi eren: ${notIn.ranges}`}. N'hi ha ${total} en joc.`;
      const went = removed.count === 1 ? `Tret el ${removed.ranges}` : `Trets ${removed.count} cartrons (${removed.ranges})`;
      return `${went}${notIn.count ? `; ${wasnt}` : ''}. Ara n'hi ha ${total} en joc.`;
    },
  },

  resume: {
    title: 'Recuperar el show',
    current: 'Codi de recuperació de la quina',
    currentNote: "Apunteu-lo a cada barreja i guardeu-lo com la caixa dels cartrons. Amb aquest codi, un altre portàtil continua la quina on era.",
    reveal: 'Mostra els codis',
    hide: 'Amaga els codis',
    none: 'Encara no hi ha codi: apareix quan es barreja la primera quina.',
    /** Between rounds (a Break, an intro): no code, the round is over (Q36); a replacement laptop takes the night back from
     *  the cloud: the Mac app's start sheet (startSheet.continue) or Admin's «Partides al núvol» (night.cloudUse). */
    noneBetween: "Entre quines no hi ha codi. Un portàtil nou recupera la nit del núvol: a l'app, «Engegar el show» › «Continua la partida».",
    /** After the night. */
    noneAfter: "La Quina Musical s'ha acabat: no hi ha codi.",
    /** No live code (the laptop gone): the last one this tablet kept (D634). */
    savedNote: "El darrer codi que ha guardat aquesta tauleta. Escriviu-lo al portàtil nou.",
    /** D634, Q21 (b): the code is typed in the Mac app, never here. */
    whereToType: "Per recuperar la quina en un altre portàtil: a l'app del Mac, «Engegar el show» › «Recupera amb el codi».",
  },

  toast: {
    region: 'Avisos',
    close: 'Tanca',
    notSent: (cmd: string) => `${cmd}: no s'ha enviat, no hi ha connexió`,
    rejected: (cmd: string, reason: string) => `${cmd}: ${reason}`,
  },

  reasons: {
    invalid: 'ordre no vàlida',
    locked: 'la pàgina del show encara espera el primer clic',
    busy: 'ja hi ha un gir en marxa',
    endOfQueue: "s'ha acabat la cua de cançons",
    nothingToUndo: 'no hi ha res per desfer',
    notHolding: 'no està en espera',
    notReady: 'encara no està a punt',
    decodeFailed: "no s'ha pogut carregar la cançó",
    planFailed: "no s'ha pogut preparar la transició",
    unknownSfx: 'so desconegut',
    unknownCommand: 'el motor encara no coneix aquesta ordre',
    noSuspense: 'no hi ha cap suspens obert',
    stalePress: 'l’ordre ha caducat. Revisa la pantalla i torna-ho a provar',
    wrongScene: 'ara no es pot fer',
    unknownClaim: 'aquest cartró cantat no existeix',
    cannotResume: 'no es pot recuperar amb aquest codi: revisa la quina, la llavor i la cançó',
    noCardsInPlay: 'primer entreu els cartrons venuts (☰ → «Cartrons venuts») i després el codi',
    claimOpen: 'hi ha un cartró en revisió: decidiu-lo primer',
    unknownCard: 'aquest cartró no existeix',
    /** Next while a Suspens is on (D133); Aguanta no longer blocks it (F41). */
    nextBlocked: 'deixeu anar el Suspens primer',
    finaleDecided: 'la final ja té guanyador: feu el senyal',
    /** Next, a Suspens, or letting the round's Hold go, while another console has its claim pad or finalists' pad open
     *  (Q33): the pad holds the round. */
    padOpen: 'hi ha un teclat obert en una consola',
  } satisfies Partial<Record<RejectReason, string>> as Partial<Record<RejectReason, string>>,
  reasonFallback: "l'ordre no s'ha acceptat",

  commands: {
    next: 'Següent',
    back: 'Enrere',
    hold: 'Parlem',
    suspense: 'Suspens',
    setPace: 'Ritme',
    setGame: 'Configuració',
    confirmLine: 'Confirmar línia',
    newRound: 'Barrejar',
    panic: 'Silenci absolut',
    sfx: 'So',
    roundIntro: 'Començar quina',
    claim: 'Comprovar cartró',
    checkStart: 'Comprovar',
    checkNext: 'Destapa',
    checkBack: 'Enrere',
    checkAuto: 'Seguides',
    checkReview: 'Revisió manual',
    reviewEnd: 'Decisió de la revisió',
    winnerInfo: 'Dades del guanyador',
    winnerAdd: 'Afegeix un guanyador',
    winnerArchive: 'Actualitza els guanyadors',
    celebrationMusic: 'Música de la celebració',
    interval: 'Descans',
    endGame: 'Acabar la nit',
    pause: 'Pausa',
    intervalSkip: 'Saltar cançó',
    intervalBack: 'Cançó anterior',
    setVolume: 'Volum',
    throw: 'Llançament',
    storm: 'Tempesta',
    resumeAt: 'Recuperar el show',
    revealPrizes: 'Revelar premis',
    finale: 'Finalistes',
    finaleCue: 'Celebrem!',
    getUpcoming: 'Les properes cançons',
    intervalSet: 'Canvia la música',
    intervalEnd: 'Final del descans',
    setAutoSound: 'Sons automàtics',
    soundTest: 'Prova de so',
    setLiveCards: 'Detecció de cartrons',
    addCardsInPlay: 'Cartrons en joc',
    removeCardsInPlay: 'Treure cartrons',
    twoLevelHold: 'Parlem o Aguanta',
    padOpen: 'Teclat obert',
    padPress: 'Botó del teclat obert',
    toggleClaimPad: 'Obre o tanca «Comprovar cartró»',
    testReset: 'Nova partida',
    testJump: 'Anar a la ronda',
    testPreview: 'Prepara les fases',
    setAnnounce: 'Campaneta de Parlem',
  } satisfies Record<ConsoleCommand, string> as Partial<Record<AnyCommandName, string>>,
  commandFallback: 'Ordre',

  icons: { cover: 'Portada' },
};

/** The label of a command, for toasts. */
export const commandText = (cmd: string | null): string => (cmd ? S.commands[cmd as AnyCommandName] : undefined) ?? S.commandFallback;
/** The Catalan reason of a rejection. */
export const reasonText = (reason: RejectReason | string): string => S.reasons[reason as RejectReason] ?? S.reasonFallback;
/** A sound's button label. */
export const soundText = (name: SoundName): string => S.sounds.names[name] ?? name.replace(/^mkwii-/, '').replaceAll('-', ' ');
