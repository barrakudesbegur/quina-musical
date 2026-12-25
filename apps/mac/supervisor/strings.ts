// Every word the Mac app shows (UI strings are Catalan): the content spec's §4 labels and the mockups' text
// (temp/mac-app/mac-app-spec.md, mockups/render/src/*.swift, with D369's defaults). Only view.ts reads this file.
// Style (spec, Words): big actions in the infinitive («Engegar el show»), small ones in the imperative («Desa»),
// notes after a «·», glossary terms as the Console writes them.
import type { AppLevel, AppLightId, AppPane, AppSetupStepId, RoundKind, ShowScene } from '@quina/protocol';
import { SETUP_CHECKS } from '../../../packages/ui/setup-checklist.ts';
import type { StartStepId, StopStepId } from './world.ts';

/** 3.14 → «3,1» (Catalan decimals). */
export const decimal = (n: number, digits = 1): string => n.toFixed(digits).replace('.', ',');
export const gb = (bytes: number): string => decimal(bytes / 1e9);
export const percent = (share: number): string => `${Math.round(share * 100)} %`;

/** «25 min», «1 h 12 min», «menys d'1 min». */
export function duration(ms: number): string {
  const min = Math.floor(Math.max(0, ms) / 60_000);
  if (min < 1) return "menys d'1 min";
  const h = Math.floor(min / 60);
  return h ? `${h} h ${min % 60} min` : `${min} min`;
}

/** «ara», «fa 3 min», «fa 1 h 12 min». */
export const ago = (ms: number): string => (ms < 60_000 ? 'ara' : `fa ${duration(ms)}`);

/** As ago, in days past a day: «fa 5 dies» (a rehearsal in the start sheet, D633). */
const agoDays = (ms: number): string => {
  const days = Math.floor(ms / 86_400_000);
  return days < 1 ? ago(ms) : days === 1 ? 'fa 1 dia' : `fa ${days} dies`;
};

export const roundName = (n: number, kind: RoundKind): string => (kind === 'desgraciat' ? 'Quina del Desgraciat' : `Quina ${n}`);
/** A restarted show (E1) comes back where its journal was. Only a round in play and a Check come back in Pausa (D366);
 *  every other scene goes on with its own music (the engine's resumeSceneMusic), with no Pausa to end. */
const inPausa = (says: string) => ({ play: says, check: says });

export const songsCounted = (n: number): string => (n === 0 ? 'cap cançó comptada' : n === 1 ? '1 cançó comptada' : `${n} cançons comptades`);

export const T = {
  appName: 'Quina Musical',
  panes: {
    estat: 'Estat', pantalles: 'Pantalles', adreces: 'Adreces', comandament: 'Comandament', so: 'So', comprovacions: 'Comprovacions',
    cancons: 'Cançons', configuracio: 'Configuració',
  } satisfies Record<AppPane, string>,
  paneSymbols: {
    estat: 'gauge.with.dots.needle.67percent', pantalles: 'display.2', adreces: 'link', comandament: 'av.remote', so: 'speaker.wave.2', comprovacions: 'checklist',
    cancons: 'music.note.list', configuracio: 'gearshape',
  } satisfies Record<AppPane, string>,
  /** Adreces and Pantalles: what an address opens and where it's opened, as SF Symbols before its title (the user,
   * 5 Dec: "an icon … console/admin and device/online/local for each option"). The Console is the sound desk's faders. */
  addressSymbols: {
    console: 'slider.vertical.3', admin: 'gearshape', screen: 'display',
    tablet: 'ipad.landscape', laptop: 'laptopcomputer', online: 'globe',
  },
  words: { ok: 'OK', warn: 'AVÍS', fail: 'FALLA', off: 'aturat', busy: '', pending: '' } satisfies Record<AppLevel, string>,
  lights: {
    show: 'Show', so: 'So', enllac: 'Enllaç', nuvol: 'Núvol', pantalles: 'Pantalles', consoles: 'Consoles', comandament: 'Comandament',
  } satisfies Record<AppLightId, string>,
  lightsTitle: 'Llums',
  common: { open: 'Obre', copy: 'Copia', qr: 'QR…', close: 'Tanca', cancel: 'Cancel·la', save: 'Desa', copied: 'Copiat al porta-retalls.' },
  /** The app's menu bar while the window is open: macOS's own Catalan words for the standard menus. */
  menuBar: {
    show: 'Show',
    edit: { title: 'Edició', undo: 'Desfer', redo: 'Refer', cut: 'Retallar', copy: 'Copiar', paste: 'Enganxar', selectAll: 'Seleccionar-ho tot' },
    window: { title: 'Finestra', minimize: 'Minimitzar', zoom: 'Zoom', close: 'Tancar la finestra' },
  },

  // ---- the toolbar and the header -----------------------------------------------------------------------------
  start: 'Engegar el show',
  startOptions: 'Opcions…',
  stopEllipsis: 'Aturar el show…',
  retry: 'Torna-ho a provar',
  prepare: 'Prepara aquest portàtil',
  recheck: 'Torna a comprovar',
  stopPreparing: 'Atura la preparació',
  stopAnywayEllipsis: 'Atura igualment…',
  /** D633, Q15: the Mac app ends the Game (it was Admin's «Acabar la Quina Musical»). */
  endGameEllipsis: 'Acaba la partida…',
  testModeLine: 'Mode proves: la consola diu «Proves». Mai la nit.',
  testModeSuffix: ' · Mode proves',
  since: (ms: number) => `En marxa fa ${duration(ms)}`,

  notSetUp: {
    title: 'Aquest portàtil no està preparat',
    note: "«Prepara aquest portàtil» fa tots els passos de l'app, un darrere l'altre, i marca cada un quan l'acaba.",
    subtitle: 'No preparat',
  },
  preparing: {
    title: 'Preparant aquest portàtil…',
    note: "Podeu fer servir el Mac mentrestant. Si es talla, «Prepara aquest portàtil» continua on era.",
    subtitle: 'Preparant',
  },
  needsHand: {
    title: (n: number) => (n === 1 ? 'Falta un pas a mà' : `Falten ${n} passos a mà`),
    note: (cloudKey: boolean) => (cloudKey ? "L'app ja ha fet la seva part. Falta «Vincula amb el núvol»." : "L'app ja ha fet la seva part."),
  },
  ready: {
    title: 'Preparat',
    note: 'Engega el portàtil per a la nit. La nit es comença a la consola: «Començar la nit».',
  },
  starting: { title: 'Engegant…', subtitle: 'Engegant' },
  startFailed: { title: (step: string) => `No s'ha pogut engegar: ${step}`, subtitle: "No s'ha pogut engegar" },
  doors: { title: 'Abans de començar', note: 'Per començar la nit: «Començar la nit» a la consola.' },
  inPlay: 'En joc',
  pause: 'Pausa',
  hold: 'En espera',
  interval: (round: string) => `Descans després de la ${round}`,
  /** A round's intro, before its Shuffle (F73: not in play yet, so no songs counted): the Console's «Comença la quina». */
  intro: (round: string) => `Comença la ${round}`,
  intervalShort: 'Descans',
  end: { title: 'Final de la nit', note: 'Tot és al núvol: Admin → Importar i exportar.' },
  stopping: { title: 'Aturant…', subtitle: 'Aturant', stuckNote: 'Fa 30 s que les pujades no avancen.' },

  // ---- setup (S1, D362) ------------------------------------------------------------------------------------------
  stepsTitle: { setup: "Ho fa l'app", start: 'Engegant', stop: 'Aturant' },
  handTitle: 'A mà',
  handFooter: "Aquests passos no els pot fer l'app.",
  setupSteps: {
    disk: 'Espai al disc', macWiiPair: 'MacWiiPair',
    cloudKey: 'Vinculació amb el núvol', media: 'Fitxers del repertori', plan: 'Pla de la nit', remotePairing: 'Aparellar el comandament',
  } satisfies Record<AppSetupStepId, string>,
  setupDetail: {
    disk: (needGb: number, free: string) => `Calen ${needGb} GB lliures · n'hi ha ${free} GB.`,
    macWiiPairDone: 'A Aplicacions.',
    macWiiPairMissing: 'Es baixa, es comprova i es mou a Aplicacions.',
    /** Signed in (D382). */
    cloudKeyBy: (email: string) => `Vinculat per ${email}.`,
    /** A developer's `.env.link`. */
    cloudKeyFile: (host: string) => `Vinculat amb ${host}.`,
    cloudKeyMissing: "Inicia la sessió amb el compte de Barrakudes, el mateix que l'Admin. Només cal un cop per portàtil.",
    cloudKeyIncomplete: "El fitxer .env.link no és complet. Inicia la sessió amb el compte de Barrakudes, el mateix que l'Admin. Només cal un cop per portàtil.",
    cloudKeyRefused: "El núvol ja no accepta la clau d'aquest portàtil. Torna a iniciar la sessió.",
    mediaDone: (repertoire: string, size: string) => `Repertori ${repertoire} · ${size} GB · coincideixen amb el manifest.`,
    /** D633: the plan names the repertoire; the media wait for it. */
    mediaNoPlan: 'Després del pla de la nit: diu quin repertori cal.',
    mediaNoRepertoire: "El pla de la nit no diu quin repertori fa servir. Poseu-lo a l'Admin (Preparació › Repertori).",
    mediaUnknownRepertoire: (repertoire: string) => `Aquesta versió de l'app no té el repertori ${repertoire}. Actualitzeu l'app.`,
    mediaMissing: 'Uns 7 GB. Si es talla, continua on era.',
    mediaSome: (n: number, size: string) => `Falten ${n} fitxers (${size} GB). Si es talla, continua on era.`,
    mediaProgress: (done: string, total: string, etaMs: number | null) =>
      `${done} de ${total} GB${etaMs === null ? '' : etaMs < 60_000 ? " · queda menys d'1 min" : ` · queden uns ${duration(etaMs)}`}`,
    afterPlan: 'Després del pla de la nit.',
    planDone: (title: string, rounds: number) => `${title} · ${rounds} quines.`,
    planImagesMissing: (title: string, rounds: number, n: number) => `${title} · ${rounds} quines · falten ${n} ${n === 1 ? 'logo o imatge' : 'logos o imatges'}.`,
    planJxlMissing: (title: string, rounds: number, n: number) => `${title} · ${rounds} quines · ${n} sense la versió JPEG XL.`,
    planMissing: 'Falta.',
    /** The plan couldn't be refreshed (D633 follow-up): the copy here stands. */
    planKept: (detail: string, line: string) => `${detail} No s'ha pogut actualitzar (${line}): es fa servir la còpia d'aquest portàtil.`,
    remoteDone: 'Aparellat.',
    failed: (line: string) => `No s'ha pogut fer: ${line}`,
    notDone: "S'ha acabat però encara falta: torneu-ho a provar.",
    remoteMissing: 'Un sol cop: obriu MacWiiPair i premeu el botó vermell SYNC (sota la tapa de les piles). Opcional.',
  },
  setupButtons: {
    install: 'Instal·la', media: 'Baixa els fitxers', plan: 'Baixa el pla de la nit', cloudKey: 'Vincula amb el núvol', macWiiPair: 'Obre MacWiiPair',
  },
  /** The sign-in ended without a key (anything but the person's own cancel). */
  signInFailed: "No s'ha pogut vincular amb el núvol. Torna-ho a provar.",
  /** /api/ping refused the key: asked once (estat.signInAgain). */
  signInAgain: {
    title: "El núvol ja no accepta la clau d'aquest portàtil.",
    message: 'Torna a iniciar la sessió.',
    later: 'Ara no',
  },
  progressLabel: 'Progrés de la baixada',
  stepsLeft: (n: number) => (n === 1 ? "Falta 1 pas: «Prepara aquest portàtil»" : `Falten ${n} passos: «Prepara aquest portàtil»`),

  // ---- starting and stopping (S3, S4, S10) ------------------------------------------------------------------------
  startSteps: {
    keepAwake: 'Portàtil despert', show: 'Show', sound: 'So', link: 'Enllaç amb el núvol', screens: 'Pantalles locals', checks: 'Comprovacions',
  } satisfies Record<StartStepId, string>,
  startDetail: {
    show: 'El servidor i el motor, a la xarxa local.',
    sound: (output: string) => `${output}.`,
    soundSystem: 'La sortida del sistema.',
    linkRunning: (host: string) => `Connectant amb ${host}…`,
    linkOffline: 'Sense núvol: es connectarà sol quan torni.',
    screensNone: 'Cap pantalla local.',
    screensClosed: 'Obriu-les des d\'Adreces o Pantalles.',
    checksRunning: 'Comprovant…',
  },
  startFailure: {
    portTaken: (port: number) => `El port ${port} ja és ocupat.`,
    portTakenNote: (port: number) => `El port ${port} ja és ocupat, segurament per un show obert des del Terminal. Tanqueu-lo (Ctrl-C) i torneu-ho a provar.`,
    showExited: "El show s'ha aturat en engegar-se.",
    showExitedNote: (line: string | null) => `${line ? `Ha dit: «${line}». ` : ''}Torneu-ho a provar; si torna a passar, mireu el registre del show.`,
    showSlow: (s: number) => `El show no ha respost en ${s} s.`,
    showSlowNote: 'Torneu-ho a provar; si torna a passar, reinicieu el Mac.',
    noOutput: (name: string | null) => (name ? `La sortida triada no hi és: ${name}.` : 'No hi ha cap sortida de so.'),
    noOutputNote: 'Connecteu-la o trieu-ne una altra a So, i torneu-ho a provar.',
    nothingToContinue: "No s'ha pogut recuperar la partida del núvol.",
    nothingToContinueNote: "No s'ha pogut recuperar la partida del núvol. Torna-ho a provar, o «Cancel·la» i «Partida nova» per començar de zero.",
    /** The start sheet's take-over of a cloud's Game (D633): /api/resume refused it, or didn't answer. */
    cloudGame: (status: number) => (status ? `El núvol no ha deixat agafar la partida (error ${status}).` : 'El núvol no ha respost.'),
    cloudGameNote: "No s'ha pogut agafar la partida del núvol. Torneu-ho a provar amb internet, o «Cancel·la» i trieu-ne una altra.",
    caffeinate: "No s'ha pogut mantenir el portàtil despert.",
  },
  stopSteps: { uploads: '', show: 'Show', screens: 'Pantalles locals', keepAwake: 'Portàtil despert' } satisfies Record<StopStepId, string>,
  uploading: (n: number) => (n === 1 ? 'Pujant 1 entrada al núvol' : `Pujant ${n} entrades al núvol`),
  uploaded: 'Tot pujat al núvol',
  uploadingDetail: "L'enllaç acaba les pujades abans d'aturar-se.",
  uploadingStuck: 'Sense resposta del núvol des de fa 30 s.',

  // ---- the lights' messages (§2.2) ------------------------------------------------------------------------------
  light: {
    showUp: (rep: string) => `En marxa · repertori ${rep}`,
    showRestarting: 'Tornant a engegar…',
    showFailed: 'No respon',
    showWrong: (rep: string) => `Repertori ${rep}`,
    showStarting: 'Engegant…',
    showMemory: 'Memòria alta',
    soOk: (name: string, kind: string) => `Altaveus: ${name} (${kind})`,
    soNone: 'Sense sortida',
    soUnknown: 'Sortida del sistema',
    soWireless: (name: string, t: string) => `${name} (${t})`,
    soSpeakers: (name: string) => name,
    soVirtual: (name: string) => `${name} (virtual)`,
    soMuted: 'Volum del Mac silenciat',
    soStalled: "Rellotge d'àudio aturat",
    soNoneChosen: 'Cap sortida · mode proves',
    linkOk: 'Al dia',
    linkPending: (n: number) => (n === 1 ? '1 entrada per pujar' : `${n} entrades per pujar`),
    linkRestarting: 'Tornant a engegar…',
    linkFailed: 'No respon',
    linkStopped: 'Pujades aturades',
    linkReplaced: 'Un altre portàtil porta la partida',
    linkConnecting: 'Connectant…',
    cloudOk: (edition: string | null) => (edition ? `Connectat · edició ${edition}` : 'Connectat'),
    cloudDown: (ms: number) => `Sense connexió ${ago(ms)}`,
    cloudSlow: (ms: number) => `Lent · ${decimal(ms / 1000)} s`,
    cloudUsage: (share: number) => `Ús diari ${percent(share)}`,
    cloudWrites: "Escrivia massa: s'ha frenat",
    cloudRefused: 'Vinculació refusada',
    cloudNone: 'Sense núvol configurat',
    screens: (connected: number, total: number) => `${connected} de ${total} connectades`,
    consoles: (local: number, online: number) => [local === 1 ? 'Tauleta' : local > 1 ? `${local} consoles` : '', online ? `${online} en línia` : ''].filter(Boolean).join(' + '),
    consolesNone: 'Cap encara',
    remoteOk: (battery: string | null) => (battery ? `Connectat · bateria ${battery}` : 'Connectat'),
    remoteLost: (ms: number) => `S'ha desconnectat · ${ago(ms)}`,
    remoteDrops: (n: number) => `${n} caigudes en 10 min`,
    remoteBattery: (b: string) => `Bateria ${b}`,
    remoteNone: 'No connectat · opcional',
  },
  /** The menu's short form of a light that isn't OK («AVÍS · Comandament: bateria 15 %»). */
  menuLight: (word: string, light: string, text: string) => `${word} · ${light}: ${text}`,
  menuShort: {
    showRestarting: "s'ha aturat, tornant a engegar",
    showFailed: 'no respon',
    showWrong: (rep: string) => `serveix el repertori ${rep}`,
    showMemory: 'memòria alta',
    soNoneChosen: 'cap sortida (mode proves)',
    soNone: 'sense sortida',
    soStalled: "l'àudio s'ha encallat",
    soWireless: 'sense fil: el retard trenca les arribades',
    soSpeakers: 'els altaveus del portàtil',
    soVirtual: 'una sortida virtual',
    soMuted: 'el volum del Mac silenciat',
    linkRestarting: "s'ha aturat, tornant a engegar",
    linkFailed: 'no respon',
    linkStopped: 'les pujades s\'han aturat',
    linkReplaced: 'un altre portàtil porta la partida',
    linkPending: (n: number) => `${n} entrades per pujar`,
    cloudDown: 'sense connexió',
    cloudSlow: 'connexió lenta',
    cloudUsage: (share: number) => `ús diari ${percent(share)}`,
    cloudWrites: "escrivia massa, s'ha frenat",
    cloudRefused: 'vinculació refusada',
    screens: (connected: number, total: number) => `${connected} de ${total} connectades`,
    consolesNone: 'cap consola connectada',
    remoteLost: "s'ha desconnectat",
    remoteDrops: (n: number) => `${n} caigudes en 10 min`,
    remoteBattery: (b: string) => `bateria ${b}`,
    remoteNone: 'no connectat',
  },
  allOk: 'Tot correcte',

  // ---- the banners (E1–E13) --------------------------------------------------------------------------------------
  banner: {
    e1: "El show s'ha aturat. Tornant a engegar…",
    e1Detail: {
      before: 'En tornar, el show és a «Abans de començar».',
      // From the Welcome to the round's first song, after its Shuffle too.
      roundStart: 'En tornar, el show és on era, abans de la primera cançó, amb la música de presentació.',
      ...inPausa("En tornar, la quina continua a l'última cançó comptada, en Pausa: acabeu-la a la consola."),
      celebration: 'En tornar, la celebració continua, amb la seva música.',
      interval: 'En tornar, el descans continua on era.',
      after: 'En tornar, el show és al final de la nit.',
    } satisfies Record<ShowScene, string>,
    e1b: "El show no s'ha pogut tornar a engegar.",
    e1bDetail: "Ha fallat dos cops. La partida és desada: en engegar, continua a l'última cançó comptada.",
    e1bAction: 'Torna a engegar',
    e1c: {
      before: "Represa: abans de començar, amb la música d'entrada.",
      roundStart: 'Represa: abans de la primera cançó, amb la música de presentació. Continueu a la consola.',
      ...inPausa('Represa: la quina és en Pausa. Acabeu la Pausa a la consola per continuar.'),
      celebration: 'Represa: la celebració continua, amb la seva música.',
      interval: 'Represa: el descans continua.',
      after: 'Represa: final de la nit.',
    } satisfies Record<ShowScene, string>,
    e1cDetail: (ms: number) => `El show s'ha tornat a engegar ${ago(ms)}.`,
    memory: 'El show fa servir molta memòria.',
    memoryDetail: 'Al proper descans, atureu el show i torneu-lo a engegar: la partida continua on era.',
    e2: "L'enllaç amb el núvol s'ha aturat. Tornant a engegar…",
    e2Detail: 'El show continua. Els mòbils es posen al dia quan torni.',
    e2b: "L'enllaç amb el núvol no s'ha pogut tornar a engegar.",
    e2bDetail: 'Ha fallat cinc cops seguits en engegar-se. El show continua: els mòbils es posen al dia quan torni.',
    e2bAction: 'Torna a engegar',
    e3: 'Sense núvol: el show continua.',
    e3Detail: 'Els mòbils es posen al dia quan torni. Si el mòbil A no té senyal, passeu al B.',
    e4a: 'Connexió lenta: els mòbils van amb retard.',
    e4b: 'Quota diària gairebé exhaurida: passeu a Workers Paid.',
    e4bDetail: (share: number) => `Ús diari: ${percent(share)}. En arribar al 100 %, els mòbils deixen de rebre res.`,
    e4bAction: 'Obre Cloudflare',
    e4warn: (share: number) => `Ús diari del núvol: ${percent(share)}.`,
    e4warnDetail: 'Passat el 85 %, passeu a Workers Paid.',
    /** E4c: the GameRoom's write breaker tripped (a loop in the cloud, not the day's usage: never Workers Paid). */
    e4c: "El núvol escrivia massa i s'ha frenat.",
    e4cDetail: (agoMs: number | null, top: { statement: string; rows: number } | null) => {
      const facts = [agoMs === null ? '' : `frenat ${ago(agoMs)}`, top ? `el que més escriu: ${top.statement}, ${top.rows.toLocaleString('ca')} files en l'últim minut` : ''].filter(Boolean).join(' · ');
      const what = 'Ara se salta les escriptures que no calen. La partida és desada i els mòbils continuen funcionant. No cal fer res: digueu-ho al desenvolupador.';
      return facts ? `${what}\n${facts[0]!.toUpperCase()}${facts.slice(1)}.` : what;
    },
    refused: "El núvol refusa la vinculació d'aquest portàtil.",
    refusedDetail: 'Comproveu el fitxer .env.link (CF_ACCESS_CLIENT_ID i CF_ACCESS_CLIENT_SECRET) amb els organitzadors.',
    refusedKeyDetail: "El núvol ja no accepta la clau d'aquest portàtil. Torna a iniciar la sessió.",
    e5: "Les pujades al núvol s'han aturat: els mòbils no s'actualitzen. El show continua.",
    e5Detail: (reason: string | null) => `${reason ? `El núvol ha dit: ${reason}. ` : ''}Cal arreglar-ho a mà: torneu a publicar el pla de la nit (deploy-plan).`,
    e6: 'Un altre portàtil porta ara la partida: aquest ja no puja res.',
    e6Action: 'Torna a agafar el relleu…',
    e7gone: (name: string) => `La sortida de so ha desaparegut: ${name}.`,
    e7goneDetail: 'Torneu a connectar el cable o trieu una altra sortida a So.',
    e7none: 'No hi ha cap sortida de so.',
    e7wireless: (name: string) => `El so surt per ${name}, sense fil.`,
    e7wirelessDetail: 'Bluetooth i AirPlay no: el retard trenca les arribades al ritme. Connecteu els altaveus amb cable (auriculars, USB o HDMI).',
    e7speakers: 'El so surt pels altaveus del portàtil.',
    e7speakersDetail: 'Connecteu els altaveus de la carpa amb cable (auriculars, USB o HDMI).',
    e7virtual: (name: string) => `El so surt per una sortida virtual: ${name}.`,
    e7virtualDetail: 'Comproveu que els altaveus de la carpa reben aquesta sortida.',
    e7muted: 'El volum del Mac és silenciat.',
    e7mutedDetail: 'Activeu el so del Mac: els volums del show són a la consola.',
    openSo: 'Obre So',
    e8: "L'àudio s'ha encallat: el show no avança.",
    /** What the app does by itself (show-watch.ts StallWatch: the sound after 15 s, the show 10 s later), then what a
     * person does if it comes back (30 Nov: the decoded audio paged out, this Mac short of memory). */
    e8Detail: "L'app torna a engegar el so tota sola i, si així no avança, el show: la partida continua on era. No cal esperar: el botó ho fa ara.\nSi torna a passar: tanqueu les altres apps i, al proper descans, reinicieu el Mac i «Engegar el show».",
    e8Action: 'Torna a engegar el so',
    e9lost: "Comandament: s'ha desconnectat.",
    e9lostDetail: 'Premeu un botó del comandament: es torna a connectar sol. Acosteu-vos al portàtil o tingueu la tauleta a mà.',
    e9drops: (n: number) => `Comandament: ${n} caigudes en els últims 10 minuts.`,
    e9dropsDetail: "És al límit de l'abast: acosteu-vos al portàtil o tingueu la tauleta a mà.",
    e9battery: 'Queda poca bateria: canvieu les piles al descans.',
    rumble: 'Fes-lo vibrar',
    e10: (name: string) => `El ${name} no està connectat.`,
    e10named: (name: string) => `«${name}» no està connectada.`,
    e10local: 'És una pantalla local: obriu-la de nou a la pantalla HDMI.',
    e10online: "És una pantalla en línia: obriu la seva adreça a l'altre ordinador (Pantalles).",
    openPantalles: 'Obre Pantalles',
    e11missing: (n: number) => `Falten fitxers del repertori: ${n} ${n === 1 ? 'cançó' : 'cançons'} sense àudio.`,
    e11mismatch: 'Els fitxers del repertori no coincideixen amb el manifest.',
    e11Detail: "Els fitxers no coincideixen amb el manifest. Baixeu-los abans d'engegar.",
    /** The plan's images (sponsor logos, prize pictures) not all in the link's copy (the preflight's «Logos i imatges»). */
    imagesMissing: (n: number, of: number) => `Falten ${n} de ${of} logos i imatges del pla de la nit.`,
    imagesMissingDetail: "Sense internet, el projector no les mostraria. Baixeu-les abans d'engegar.",
    imagesJxl: (n: number) => `${n} ${n === 1 ? 'logo o imatge' : 'logos o imatges'} sense la versió JPEG XL.`,
    imagesJxlDetail: 'El projector mostra el PNG, que és la mateixa imatge.',
    e11wrong: (served: string, wanted: string) => `El show serveix el repertori ${served}, no el ${wanted}.`,
    e11wrongDetail: "El pla de la nit ha canviat de repertori. Atureu el show i torneu a engegar.",
    /** D634: the round a start's resume code named. */
    codeSending: (round: string) => `Recuperant la ${round} amb el codi…`,
    codeResumed: (round: string, counted: string) => `${round} recuperada amb el codi: ${counted}.`,
    codeResumedDetail: 'Queda en espera: «Següent» a la consola quan toqui.',
    codeRefused: (round: string) => `El show no ha acceptat el codi de la ${round}.`,
    codeRefusedDetail: (why: string) => `${why}. Torneu-ho a provar quan estigui arreglat.`,
    codeRetry: 'Torna a provar el codi',
    e13: 'Cap consola connectada.',
    e13Detail: 'Obriu la consola a la tauleta: Adreces › Consola a la tauleta › QR.',
    e13laptop: 'Cap consola connectada, i és sense tauleta.',
    e13laptopDetail: 'Obriu la consola en aquest portàtil (Adreces › Consola en aquest portàtil › Obre).',
    openAdreces: 'Obre Adreces',
  },

  // ---- the Game (§2.8) ------------------------------------------------------------------------------------------
  game: {
    title: 'Partida',
    repertoire: 'Repertori',
    plan: 'Pla de la nit',
    local: 'Partida en aquest portàtil',
    cloud: 'Partida al núvol',
    planLine: (title: string, rounds: number, edition: string | null) => `${title} · ${rounds} quines${edition ? ` · edició ${edition}` : ''}`,
    noPlan: "Encara no hi ha pla de la nit: deseu-lo des de l'Admin.",
    none: 'Cap: en engegar, comença a «Abans de començar»',
    cloudNone: 'Cap',
    cloudSame: 'La mateixa',
    cloudOther: (seq: number) => `Una altra: ${seq} entrades`,
    cloudUnknown: 'No se sap: sense núvol',
    endLine: (rounds: number | null) => (rounds ? `Final de la nit · ${rounds} quines jugades` : 'Final de la nit'),
    footerAsk: 'En engegar, trieu «Continua la partida», «Partida nova» o una partida del núvol.',
    /** D634: «Engegar» continues at once; the neighbouring button opens the chooser. */
    footerDirect: '«Engegar el show» continua la partida. Per començar una partida nova o recuperar-ne una altra, tria «Opcions…».',
    /** D633: the repertoire is the plan's; none, or one this app lacks. */
    repertoireNone: 'Cap: el pla de la nit no en diu cap',
    repertoireUnknown: (repertoire: string) => `${repertoire}: aquesta app no el té`,
  },

  // ---- sheets and alerts -----------------------------------------------------------------------------------------
  startSheet: {
    title: 'Engegar el show',
    label: 'Quina partida',
    continue: 'Continua la partida',
    fresh: 'Partida nova',
    freshDetail: "A «Abans de començar», sense cartrons en joc. La partida d'abans (assaig) no continua. Els mòbils guarden els cartrons.",
    cloudDiffers: "El núvol té una altra partida que aquest portàtil. Si substituïu l'altre portàtil: «Continua la partida». Per començar la nit: «Partida nova».",
    cloudOnly: "Aquest portàtil no té cap partida; el núvol en té una. «Continua la partida» la reprèn des del núvol.",
    /** The cloud's Game is another one, or has gone further: which of the two goes on. */
    continueLatest: "Continua l'última partida jugada, d'aquest portàtil o del núvol.",
    /** The Game «Continua la partida» resumes, and when it was last played. */
    stands: (place: string, agoMs: number) => `${place} · ${ago(agoMs)}`,
    /** One of the cloud's other Games, taken over (D633, Q15: Admin's «Fes-la servir al portàtil» moved here). */
    cloudGame: (agoMs: number) => `Partida del núvol · ${agoDays(agoMs)}`,
    /** D634, Q21 (b): the resume code is typed here (the console only shows it). */
    code: 'Recupera amb el codi',
    codeDetail: "Sense internet ni partida en aquest portàtil: el codi de recuperació de la quina (el menú de la consola el mostra, o el paper). Cal que hi hagi els cartrons en joc.",
    codeLabel: 'Codi de recuperació',
    codePlaceholder: 'Q3N-4K7XM2P-17-S41',
    cloudGameDetail: (rounds: number, gameId: string) => `${rounds === 1 ? '1 quina' : `${rounds} quines`} · ${gameId}. Aquest portàtil la continua on la va deixar el núvol.`,
    confirm: 'Engegar',
  },
  stopMessage: "La música s'atura i les pantalles es queden sense show. La partida es desa: en tornar a engegar, continua a l'última cançó comptada.",
  alerts: {
    stop: 'Aturar el show?',
    stopInRound: 'Aturar el show? Hi ha una quina en joc.',
    stopConfirm: 'Atura el show',
    quit: 'Sortir de Quina Musical?',
    quitInRound: 'Sortir de Quina Musical? Hi ha una quina en joc.',
    quitConfirm: 'Atura el show i surt',
    stopAnyway: 'Aturar igualment?',
    stopAnywayMessage: (n: number) => `Queden ${n} entrades per pujar al núvol. Es pujaran en tornar a engegar el show.`,
    stopAnywayConfirm: 'Atura igualment',
    takeOver: 'Un altre portàtil porta la partida',
    takeOverMessage: "El seu enllaç està connectat al núvol. Si agafeu el relleu, aquest portàtil porta la partida i l'altre deixa de pujar res.",
    takeOverConfirm: 'Agafa el relleu',
    /** «Acaba la partida…» (D633, Q15): the Mac app ends the Game. */
    endGame: 'Acabar la partida?',
    endGameMessage: 'Les pantalles passen al final de la nit, amb els agraïments. Si ha estat un error, es desfà presentant la quina següent des de la consola.',
    endGameConfirm: 'Acaba la partida',
    retake: 'Tornar a agafar el relleu?',
    retakeMessage: "Aquest portàtil tornarà a portar la partida i l'altre deixarà de pujar res.",
    outputChange: "Canviar la sortida enmig d'una quina?",
    outputChangeMessage: (name: string) => `La música es tallarà un moment mentre el so passa a ${name}.`,
    outputChangeConfirm: 'Canvia la sortida',
    remove: (name: string) => `Treure «${name}»?`,
    removeMessage: 'Deixa de rebre el show. Es pot tornar a afegir amb «Afegeix una pantalla».',
    removeConfirm: 'Treu',
  },
  firstClose: {
    title: 'El show continua a la barra de menús',
    body: 'Tancar la finestra no atura res. Torneu-la a obrir des de la icona de la barra de menús.',
  },

  // ---- Pantalles (§2.4) ------------------------------------------------------------------------------------------
  screens: {
    name: 'Nom',
    connection: 'Connexió',
    whereLocal: (display: string | null) => `Local · ${display ?? 'a la pantalla HDMI'}`,
    whereOnline: 'En línia · un altre ordinador',
    connected: 'connectada',
    disconnected: 'desconnectada',
    delay: 'Desfasament',
    presets: 'Projectors',
    preset: (name: string, lagMs: number) => `${name} (${lagMs} ms)`,
    manual: (lagMs: number) => `A mà · ${lagMs} ms`,
    addProjector: 'Afegeix un projector…',
    lag: 'Retard del projector',
    lagPlaceholder: 'Mil·lisegons',
    distance: 'Distància dels altaveus',
    distancePlaceholder: 'Metres',
    distanceSuffix: (ms: number) => `m ≈ ${ms} ms`,
    total: 'Total',
    ms: (n: number) => `${n} ms`,
    pending: "S'aplica al proper gir",
    local: 'Adreça local',
    online: 'Adreça en línia',
    calibrate: 'Calibra…',
    identify: 'Identifica',
    remove: 'Treu…',
    onlyWhenQuiet: 'Calibra i Identifica: només abans de començar o al descans.',
    add: 'Afegeix una pantalla',
    qrOnline: (name: string) => `${name} · en línia`,
    qrLocal: (name: string) => `${name} · local`,
  },
  calibrate: {
    title: (name: string) => `Calibra · ${name}`,
    clicks: 'Els altaveus faran clics.',
    distance: 'Filmeu des de',
    distanceSuffix: 'm dels altaveus',
    idle: "Els altaveus fan un clic cada 1,5 s i la pantalla fa un flaix quan s'hauria de sentir.",
    running: "Fent clics cada 1,5 s; la pantalla fa un flaix quan s'hauria de sentir el clic.",
    start: 'Comença',
    stop: 'Atura',
    instruction: "Filmeu la pantalla i el so junts, a càmera lenta, des del mig de la carpa, a uns 12 m de l'escenari.",
    rule: 'Si el flaix va abans del clic: +5 ms. Si el clic va abans: −5 ms.',
    value: 'Desfasament',
    minus: '−5 ms',
    plus: '+5 ms',
    footer: (lag: number, sound: number, total: number) =>
      `Es desa el retard propi del projector, ${lag} ms (els ${sound} ms del so menys ${total} ms), sense la distància: serveix en un altre lloc. S'aplica a partir del proper gir.`,
    saveAsPreset: 'Desa com a projector…',
  },
  addProjector: {
    title: 'Afegeix un projector',
    name: 'Nom',
    namePlaceholder: 'El model del projector',
    lag: 'Retard del projector (ms)',
    lagPlaceholder: 'Mil·lisegons',
    includes: 'Què inclou',
    includesPlaceholder: 'Un divisor, un HDMI sense fil…',
    footer: 'Es desa en aquest portàtil.',
  },

  // ---- Adreces (§2.3) --------------------------------------------------------------------------------------------
  addresses: {
    console: 'Consola',
    admin: 'Admin',
    tablet: 'Consola a la tauleta',
    tabletPlain: 'Consola a la tauleta, sense internet',
    tabletPlainNote: "Per si el telèfon del punt d'accés es queda sense dades.",
    laptop: 'Consola en aquest portàtil',
    online: 'Consola en línia',
    /** Q14 (b): the laptop's Admin is the night's Plan B, for when the internet fails. */
    adminLaptop: 'Admin sense internet',
    adminLaptopNote: "La còpia d'aquest portàtil, per si cau internet. Els canvis arriben al núvol quan torna.",
    adminOnline: 'Admin en línia',
    noNetwork: 'Sense xarxa',
    noNetworkNote: "Sense xarxa: connecteu el portàtil al punt d'accés del mòbil (amb només l'USB, la tauleta no hi pot entrar).",
    tokenNote: "Porta el codi de vinculació: com la contrasenya del punt d'accés, cap foto.",
    /** The console offers its https address, where the browser keeps the screen on (D684). */
    secureNote: 'Manté la pantalla de la tauleta encesa.',
    noCloud: 'Sense núvol: falta «Vincula amb el núvol»',
    footer: "Les adreces de les pantalles són a Pantalles. L'adreça de la tauleta canvia amb la xarxa; aquí sempre hi ha l'actual.",
  },

  // ---- Comandament (§2.5) ----------------------------------------------------------------------------------------
  remote: {
    title: 'Comandament de la Wii',
    state: 'Estat',
    battery: 'Bateria',
    drops: 'Caigudes en els últims 10 minuts',
    lastSeen: 'Vist per última vegada',
    connectedFor: (ms: number) => `Connectat · ${ago(ms)}`,
    lost: "S'ha desconnectat",
    notPaired: 'Desconnectat · no aparellat',
    noRemote: 'Desconnectat',
    batteryWas: (b: string, ms: number) => `${b} (${ago(ms)})`,
    pairLine: 'Aparelleu-lo un sol cop, a casa, amb MacWiiPair i el botó vermell SYNC (sota la tapa de les piles).',
    waitLine: 'Premeu un botó del comandament aparellat: es connecta sol.',
    openMacWiiPair: 'Obre MacWiiPair',
    lowBattery: 'Queda poca bateria: canvieu les piles al descans.',
    lostTitle: 'Si es desconnecta',
    lostLines: ['Premeu un botó del comandament: es torna a connectar sol.', 'Acosteu-vos al portàtil o tingueu la tauleta a mà.'],
    keysTitle: 'Tecles multimèdia',
    keys: [
      { symbol: 'forward.fill', label: 'Tecla ⏭ (F9)', value: 'Següent' },
      { symbol: 'playpause.fill', label: 'Tecla ⏯ (F8)', value: 'Parlem / Reprèn' },
      { symbol: 'backward.fill', label: 'Tecla ⏮ (F7)', value: 'res: Enrere vol una pulsació llarga a la consola' },
    ],
    keysFooter: 'Funcionen encara que una altra app estigui al davant. Opcional: la consola fa tot el que fa el comandament.',
    // Input Monitoring (wii/hid.ts): only when macOS refuses to open the remote. The media keys don't need it.
    permissionTitle: 'Quina Musical necessita permís per llegir el comandament',
    permissionText: "Activeu Quina Musical a Configuració del Sistema › Privadesa i seguretat › Monitoratge de l'entrada.",
    permissionOpen: 'Obre la configuració',
    permissionLater: 'Ara no',
  },

  // ---- So (§2.6) -------------------------------------------------------------------------------------------------
  sound: {
    title: 'So',
    output: 'Sortida',
    system: 'La sortida del sistema',
    deviceLine: (name: string, kind: string) => `${name} · ${kind}`,
    wirelessNo: (name: string, kind: string) => `${name} · ${kind}: no, el retard trenca les arribades al ritme`,
    gone: (name: string) => `${name} · no hi és`,
    none: 'Cap: sense so (mode proves)',
    level: 'Nivell',
    levelAx: 'Nivell del que sona',
    silence: 'silenci',
    volume: 'Volum del Mac',
    volumeUnknown: '—',
    muted: 'silenciat',
    clock: "Rellotge d'àudio",
    clockOn: 'avança',
    clockStalled: 'encallat',
    clockOff: 'aturat',
    footer: 'Bluetooth i AirPlay no: el retard trenca les arribades al ritme. A la prova de so, apugeu els altaveus uns 6 dB. La prova de so i els volums són a la consola.',
  },
  transports: {
    builtin: 'el portàtil', usb: 'USB', hdmi: 'HDMI', displayport: 'DisplayPort', thunderbolt: 'Thunderbolt', pci: 'PCI', firewire: 'FireWire',
    bluetooth: 'Bluetooth', airplay: 'AirPlay', virtual: 'virtual', aggregate: 'agregat', unknown: 'desconeguda',
  },
  /** The kind word in a light («(cable)», «(USB)»). */
  cable: 'cable',

  // ---- Comprovacions (§2.7) --------------------------------------------------------------------------------------
  checks: {
    run: 'Comprova-ho tot',
    running: 'Comprovant…',
    never: 'Encara no s\'ha comprovat.',
    summary: (fail: number, warn: number, ok: number) =>
      `${fail} FALLA, ${warn} AVÍS, ${ok} OK: ${fail ? "No a punt: arregleu cada FALLA abans d'obrir les portes" : 'A punt'}`,
    stoppedDetail: (ago: string) => `Amb el show aturat només es comproven el repertori i el portàtil. ${ago}.`,
    runningDetail: (ago: string) => `${ago}. L'app ho torna a comprovar cada 5 minuts.`,
    empty: 'Quan el show estigui engegat.',
    groups: { Repertoire: 'Repertori', Laptop: 'Portàtil', Network: 'Xarxa', Cloud: 'Núvol' },
    /** checks.ts's names; a name not listed shows as it is. */
    names: {
      Songs: 'Cançons', Hooks: 'Ganxos', Cards: 'Cartrons', 'Card types': 'Tipus de cartró', 'Fanfares and effects': 'Fanfàrries i efectes',
      'Hold music': "Música d'error i de celebració", 'Intro music': "Música d'introducció", 'Pause music': 'Música de pausa', 'Break music': 'Música del descans', Chime: 'Campaneta', 'Plan images': 'Logos i imatges', 'Media files': 'Fitxers',
      'Audio output': "Sortida d'àudio", Projector: 'Projector', 'Reduce motion': 'Reduir el moviment', 'System sleep': 'Repòs del sistema',
      'Display sleep': 'Repòs de la pantalla', Power: 'Alimentació', Memory: 'Memòria', Clock: 'Rellotge', Disk: 'Disc', 'Show build': 'Versió del show',
      Browser: 'Navegador', 'Chrome profiles': 'Perfils de Chrome',
      Sleep: 'Repòs del sistema i de la pantalla', Screens: 'Pantalles',
      Relay: 'Show', 'Show page': 'Pàgina del show', Console: 'Consola', 'Audio clock': "Rellotge d'àudio", 'Wii remote': 'Comandament',
      'Console on the LAN': 'Consola a la xarxa',
      Cloud: 'Núvol', 'Laptop sign-in': 'Vinculació del portàtil', 'Daily usage': 'Ús diari', 'Cloud link': 'Enllaç', Game: 'Partida',
      'Game plan': 'Pla de la nit', 'Card prices': 'Preus dels cartrons', 'Card sides': 'Cares dels cartrons',
      'macOS settings': 'Configuració de macOS',
    } as Record<string, string>,
    ago: (ms: number) => (ms < 60_000 ? 'Fa un moment' : `Fa ${duration(ms)}`),
  },
  /** «Preparació» (F1): the night's setup checklist, the printed cheat sheet's words (Q26, packages/ui/setup-checklist.ts). */
  checklist: {
    title: 'Preparació',
    items: SETUP_CHECKS,
    footer: 'Es marquen a mà i no impedeixen engegar el show. En aturar el show, es desmarquen totes.',
  },

  // ---- the menu-bar menu (§1.2, D350) ----------------------------------------------------------------------------
  menu: {
    openWindow: 'Obre Quina Musical',
    openConsole: 'Obre la consola en aquest portàtil',
    openScreens: 'Obre les pantalles locals',
    runChecks: 'Comprova-ho tot',
    start: 'Engegar el show',
    /** D634: the start sheet on demand, when «Engegar» starts at once. */
    startWithOptions: 'Engegar amb opcions…',
    stop: 'Aturar el show…',
    settings: 'Configuració…',
    checkForUpdates: 'Cerca actualitzacions…',
    quit: 'Sortir de Quina Musical',
    quitEllipsis: 'Sortir de Quina Musical…',
    proves: 'Proves',
    accessibility: (state: string) => `Quina Musical: ${state}`,
  },

  // ---- Sparkle's updates (D379): only with the show stopped ----------------------------------------------------
  updates: {
    refusedShow: "Ara no es pot actualitzar Quina Musical: el show està engegat. Atura'l i torna a cercar actualitzacions.",
    refusedPreparing: "Ara no es pot actualitzar Quina Musical: s'està preparant el portàtil. Quan acabi, torna a cercar actualitzacions.",
    /** Swift fills in `{version}`, `{when}`, `{done}` and `{total}` (AppUpdateWords). */
    words: {
      title: 'Actualitzacions',
      version: 'Versió instal·lada',
      neverChecked: "Encara no s'han cercat actualitzacions",
      upToDate: 'Quina Musical està actualitzada',
      checkedAt: 'Última comprovació: {when}',
      checking: "S'estan cercant actualitzacions…",
      available: 'Hi ha una versió nova: {version}',
      availableDetail: "Primer es baixa; després tries quan s'instal·la.",
      notes: 'Novetats',
      downloading: "S'està baixant la versió {version}…",
      downloaded: '{done} de {total}',
      extracting: "S'està preparant la versió {version}…",
      ready: 'La versió {version} està a punt per instal·lar',
      readyDetail: 'Quina Musical es tanca i es torna a obrir amb la versió nova.',
      installing: "S'està instal·lant la versió {version}…",
      check: 'Cerca actualitzacions',
      download: "Baixa l'actualització",
      install: 'Instal·la i reinicia',
      retry: 'Torna-ho a provar',
      failedCheck: "No s'han pogut cercar actualitzacions",
      failedDownload: "No s'ha pogut baixar la versió {version}",
      failedInstall: "No s'ha pogut instal·lar la versió {version}",
      reasons: {
        network: 'Comprova la connexió a internet.',
        feed: "El servidor de les actualitzacions no ha respost bé. Torna-ho a provar d'aquí a una estona.",
        damaged: "El fitxer baixat no és correcte i no s'ha fet servir.",
        place: "Mou Quina Musical a la carpeta Aplicacions i obre-la des d'allà.",
        permission: "macOS no deixa canviar l'app: cal un compte d'administrador.",
        macos: 'La versió nova necessita un macOS més nou.',
        other: 'Quina Musical continua com abans.',
      },
    },
  },

  // ---- Configuració (§2.9) ---------------------------------------------------------------------------------------
  settings: {
    laptopOnly: 'Sense tauleta',
    openConsole: 'Obre la consola quan s’engega el show',
    openScreens: 'Obre les pantalles locals en engegar',
    openAtLogin: "Obre l'app en iniciar la sessió",
    footer: '«Sense tauleta» adapta les comprovacions per portar el show des d’aquest portàtil.',
    testMode: 'Mode proves',
    testModeFooter: "Per assajar a casa: la consola diu «Proves». Només amb el show aturat; es desactiva cada cop que s'obre l'app. Mai la nit.",
    cloud: 'Núvol',
    cloudAddress: 'Adreça',
    pairing: 'Vinculació',
    pairedBy: (email: string) => `Vinculat per ${email}`,
    /** A developer's `.env.link`. */
    paired: (host: string) => `Vinculat amb ${host}`,
    notPaired: 'Sense vincular',
    refused: "El núvol ja no accepta la clau d'aquest portàtil",
    unlink: 'Desvincula aquest portàtil…',
    unlinkTitle: 'Vols desvincular aquest portàtil del núvol?',
    unlinkMessage: "La clau del núvol s'esborra d'aquest Mac. Per tornar-lo a vincular caldrà iniciar la sessió amb el compte de Barrakudes.",
    unlinkConfirm: 'Desvincula',
    none: '—',
  },

  /** «Cançons» (D623, D630): the review pages, for preparing the quina (the user, 18 Dec: "only for preparing the quina,
   * not for during the quina"; "the mac app should work completely standalone without the repo"). Not «Preparació»:
   * that is Comprovacions' checklist for the night. */
  cancons: {
    pages: {
      audition: { title: 'Hooks i transicions', note: "Posa els hooks de cada cançó i escolta com hi entra.", symbol: 'waveform' },
    },
    footer: "Per preparar la quina, no per a la nit. L'app serveix les pàgines amb les cançons d'aquest Mac; «Obre» les obre al navegador.",
    portTaken: (port: number) => `No s'han pogut obrir: el port ${port} l'ocupa un altre programa.`,
    saves: 'Desament',
    allSaved: 'Tot desat al núvol',
    nothingYet: 'Encara no hi ha res desat',
    pending: (n: number) => `Pendent de desar · ${n}`,
    refused: (n: number) => (n === 1 ? "El núvol n'ha refusat 1: mireu el registre." : `El núvol n'ha refusat ${n}: mireu el registre.`),
    sent: (n: number, agoText: string | null) => `${n === 1 ? '1 desada' : `${n} desades`} al núvol${agoText ? ` · l'última ${agoText}` : ''}`,
    waitCloud: "S'enviaran quan torni la connexió.",
    waitKey: "S'enviaran quan l'app estigui vinculada amb el núvol (Configuració).",
    savesFooter: "Cada decisió i cada nota es desa en aquest Mac i al núvol, on no se n'esborra cap: es pot desfer i recuperar qualsevol versió.",
  },

  // ---- windows --------------------------------------------------------------------------------------------------
  windows: {
    screen: (name: string) => name,
    console: 'Consola',
  },

  // ---- acks ------------------------------------------------------------------------------------------------------
  /** The show's refusal of a start's resume code (D634), when it gives no Catalan detail of its own. */
  resumeRefusal: (reason: string): string => (reason === 'noCardsInPlay'
    ? "Encara no hi ha cartrons en joc: afegiu-los a la consola (☰ › «Cartrons venuts») o a l'Admin (La nit)"
    : reason === 'busy' ? 'El show estava ocupat' : reason === 'noRelay' ? 'El show no ha respost' : `Motiu: ${reason}`),

  ack: {
    notNow: 'Ara no es pot: mireu l\'estat de l\'app.',
    notYet: 'Encara no funciona en aquesta versió de l\'app.',
    onlyStopped: 'Només amb el show aturat.',
    onlyQuiet: 'Només abans de començar o al descans.',
    notSetUp: 'Aquest portàtil encara no està preparat.',
    badValue: 'Aquest valor no és vàlid.',
    /** D634: the start sheet's resume code doesn't parse. */
    badCode: 'Aquest codi no és vàlid. Ha de ser com Q3N-4K7XM2P-17-S41.',
    lastScreen: "No es pot treure l'última pantalla.",
    noMacWiiPair: 'MacWiiPair no és a Aplicacions.',
    nothingToPrepare: "L'app ja ha fet tots els seus passos.",
    needsCloudKey: 'Primer cal «Vincula amb el núvol».',
    soundFailed: "No s'ha pogut tornar a engegar el so: mireu el registre del show.",
    outputFailed: "El show no ha pogut canviar de sortida: mireu el registre del show.",
    screenNotConnected: 'Aquesta pantalla no està connectada.',
    unknown: 'Ordre desconeguda.',
    reviewPortTaken: (port: number) => `El port ${port} l'ocupa un altre programa.`,
  },
} as const;
