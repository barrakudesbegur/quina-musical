// One World per mockup state (temp/mac-app/mockups/final/index.md): the fixtures (apps/mac/fixtures/*.json) are
// view(world) of each, and view.test.ts checks each against the spec's labels and its S/E tables. The facts are the
// mockups' own (two screens, the Scarlett and the headphones, Quina 3 with 14 songs counted…), so a fixture drawn
// by the Swift app can be laid beside its mockup image.
import type { AppAudioDevice, AppDisplay, GameStand } from '@quina/protocol';
import { defaultSettings, type Settings } from './settings.ts';
import { START_STEPS, STOP_STEPS, type CheckFact, type LastGame, type ReviewFacts, type ShowGame, type SetupFacts, type StepRun, type World } from './world.ts';

/** 27 Dec 2026, 21:00 in Begur (20:00 UTC). */
export const NOW = Date.UTC(2026, 11, 27, 20, 0, 0);
const MIN = 60_000;

export const DEVICES: AppAudioDevice[] = [
  { uid: 'BuiltInHeadphoneOutputDevice', name: 'Auriculars externs', transport: 'builtin', isDefault: true, latencyFrames: 32, streamLatencyFrames: 424, sampleRate: 48000, volume: 0.75, muted: false },
  { uid: 'AppleUSBAudioEngine:Focusrite:Scarlett 2i2', name: 'Scarlett 2i2', transport: 'usb', isDefault: false, latencyFrames: 24, streamLatencyFrames: 96, sampleRate: 48000, volume: 1, muted: false },
  { uid: 'LG-HDR-4K-HDMI', name: 'LG HDR 4K', transport: 'hdmi', isDefault: false, latencyFrames: 0, streamLatencyFrames: 1024, sampleRate: 48000, volume: null, muted: null },
  { uid: 'BuiltInSpeakerDevice', name: 'Altaveus del MacBook Pro', transport: 'builtin', isDefault: false, latencyFrames: 32, streamLatencyFrames: 424, sampleRate: 48000, volume: 0.75, muted: false },
  { uid: 'AirPods-Bluetooth', name: 'AirPods', transport: 'bluetooth', isDefault: false, latencyFrames: 0, streamLatencyFrames: 4096, sampleRate: 48000, volume: 0.5, muted: false },
];

export const DISPLAYS: AppDisplay[] = [
  { id: 1, name: 'Pantalla integrada', builtIn: true, mirrored: false, frame: { x: 0, y: 0, width: 1728, height: 1117 } },
  { id: 2, name: 'LG HDR 4K', builtIn: false, mirrored: false, frame: { x: 1728, y: 0, width: 1920, height: 1080 } },
];

export function settings(): Settings {
  return {
    ...defaultSettings(),
    screens: [
      { n: 1, name: 'Projector 1', where: 'local', displayId: 2, preset: 'epson-eb-w49', lagMs: 0, distanceM: 12 },
      { n: 2, name: "Pantalla de l'escenari", where: 'online', displayId: null, preset: null, lagMs: 120, distanceM: 18 },
    ],
    output: { uid: '7001', name: 'Auriculars externs', transport: 'builtin' },
  };
}

/** Who signed the laptop in (D382): a made-up organizers' address. */
const BY = 'organitzacio@barrakudesbegur.org';

export function setupDone(): SetupFacts {
  return {
    disk: { step: 'disk', done: true, freeBytes: 84e9, needBytes: 10e9 },
    macWiiPair: { step: 'macWiiPair', done: true },
    cloudKey: { step: 'cloudKey', done: true, source: 'key', cloudHost: 'quina.barrakudesbegur.org', by: BY, problem: null },
    media: { step: 'media', done: true, repertoire: '2026', problem: null, files: 1612, missing: 0, bytes: 7.2e9, missingBytes: 0, hasReference: true, songsWithoutAudio: 0 },
    plan: { step: 'plan', done: true, title: 'Quina Musical 2026', rounds: 6, edition: '26', repertoire: '2026', images: 56, imagesMissing: 0, jxlMissing: 0 },
    remotePairing: { step: 'remotePairing', done: true },
  };
}

const check = (group: CheckFact['group'], name: string, status: CheckFact['status'], detail: string): CheckFact => ({ group, name, status, detail });

/** The preflight as the app runs it (checks.ts with words.ts's Catalan and the app's facts, plan §4), the mockups' rows. */
export function preflightChecks(scope: 'stopped' | 'running'): CheckFact[] {
  const repertoire = [
    check('Repertoire', 'Songs', 'pass', '135 amb àudio'),
    check('Repertoire', 'Hooks', 'pass', 'Tots triats'),
    check('Repertoire', 'Cards', 'pass', '699 (699 normal)'),
    check('Repertoire', 'Card types', 'pass', '2: Normal i Especial'),
    check('Repertoire', 'Fanfares and effects', 'pass', 'Tots'),
    check('Repertoire', 'Hold music', 'pass', '3 cançons'),
    check('Repertoire', 'Pause music', 'pass', '37 cançons'),
    check('Repertoire', 'Break music', 'pass', '50 cançons'),
    check('Repertoire', 'Chime', 'pass', 'La gravada'),
    check('Repertoire', 'Plan images', 'pass', '56 de 56 al portàtil'),
    check('Repertoire', 'Media files', 'pass', 'Coincideixen amb el manifest'),
  ];
  const laptop = [
    check('Laptop', 'Audio output', 'pass', 'Auriculars externs (cable)'),
    check('Laptop', 'Projector', 'pass', 'LG HDR 4K, no duplicada'),
    check('Laptop', 'Reduce motion', 'warn', 'Activat: el tambor del projector giraria en mode calma i no coincidiria amb els mòbils. Desactiveu-lo a Configuració del Sistema › Accessibilitat › Pantalla.'),
    check('Laptop', 'Sleep', 'pass', "L'app manté el portàtil despert"),
    check('Laptop', 'Power', 'warn', 'Amb bateria (64 %): endolleu el portàtil.'),
    check('Laptop', 'Clock', 'pass', 'Sincronitzat'),
    check('Laptop', 'Disk', 'pass', '84 GB lliures'),
    check('Laptop', 'Show build', 'pass', 'Al dia'),
  ];
  if (scope === 'stopped') return [...repertoire, ...laptop];
  return [
    ...repertoire,
    ...laptop,
    check('Network', 'Relay', 'pass', 'Respon · repertori 2026'),
    check('Network', 'Screens', 'pass', '2 de 2 connectades'),
    check('Network', 'Console', 'pass', 'Tauleta connectada'),
    check('Network', 'Audio clock', 'pass', 'Avança'),
    check('Network', 'Wii remote', 'pass', 'Connectat · bateria 80 %'),
    check('Network', 'Console on the LAN', 'pass', 'Respon a 192.168.43.27'),
    check('Cloud', 'Cloud', 'pass', 'quina.barrakudesbegur.org respon'),
    check('Cloud', 'Laptop sign-in', 'pass', 'Acceptada'),
    check('Cloud', 'Daily usage', 'pass', '12 %'),
    check('Cloud', 'Cloud link', 'pass', 'Al dia'),
    check('Cloud', 'Game', 'pass', 'La mateixa que la del portàtil'),
    check('Cloud', 'Game plan', 'pass', '6 quines · edició 26'),
    check('Cloud', 'Card prices', 'pass', 'Iguals al pla'),
    check('Cloud', 'Card sides', 'pass', 'Totes'),
  ];
}

const GAME_ID = 'g-2026-12-27-q3m8';

export const roundGame = (o: Partial<ShowGame> = {}): ShowGame => ({
  scene: 'play', status: 'playing', round: { number: 3, kind: 'normal' }, intro: null, songsCounted: 14, paused: false, held: false, audioStalled: false, ...o,
});

const steps = <K extends string>(ids: readonly K[], states: StepRun[]): Record<K, StepRun> =>
  Object.fromEntries(ids.map((id, i) => [id, states[i] ?? 'pending'])) as Record<K, StepRun>;

/** S2: set up and stopped, no Game yet. */
export function ready(): World {
  return {
    nowMs: NOW,
    settings: settings(),
    port: 5174,
    testMode: false,
    presets: [
      { id: 'epson-eb-w49', name: 'Epson EB-W49 · divisor HDMI', lagMs: 48, includes: 'Divisor HDMI 1×2, cable de 15 m' },
      { id: 'benq-mw560', name: 'BenQ MW560 · HDMI sense fil', lagMs: 95, includes: 'Kit HDMI sense fil de 5 GHz' },
    ],
    setup: setupDone(),
    signInUrl: 'https://quina.barrakudesbegur.org/api/laptop/key',
    preparing: null,
    setupFailure: null,
    life: { kind: 'stopped' },
    show: { child: 'off', restarts: 0, resumedAtMs: null, repertoire: null, clients: null, game: null, token: null, health: null },
    link: { child: 'off', status: null },
    cloud: {
      origin: 'https://quina.barrakudesbegur.org',
      answer: { ok: true, refused: false, edition: '26', ms: 180, usage: { share: 0.12, level: 'pass' }, linkOnline: false, writes: { tripped: false, trippedAtMs: null, top: null }, current: null },
      downSinceMs: null,
      games: [],
    },
    remote: null,
    remoteRefused: false,
    sound: { devices: DEVICES, engine: null, level: null, none: false },
    displays: DISPLAYS,
    screens: [{ n: 1, connected: false, pendingDelay: false }, { n: 2, connected: false, pendingDelay: false }],
    calibration: null,
    preflight: { checks: preflightChecks('stopped'), atMs: NOW - MIN, running: false, scope: 'stopped' },
    lan: { address: '192.168.43.27', iface: 'en0' },
    lastGame: null,
    ownGame: null,
    manualResume: null,
    takeOver: null,
    resumeCode: null,
    windows: [],
    // The night's look: no «Cançons» (the p-cancons-* fixtures have the repertoire's media).
    review: reviewFacts({ media: false }),
  };
}

/** «Cançons» (D630): the repertoire's media here, the app linked, nothing saved yet. */
const reviewFacts = (o: Partial<ReviewFacts> = {}): ReviewFacts => ({
  media: true,
  port: 5178,
  failure: null,
  linked: true,
  saves: { sent: 0, refused: 0, pending: 0, lastSentAtMs: null },
  ...o,
});

/** Running at the doors (S5), with everything fine. */
export function running(game: ShowGame | null, sinceMs = NOW - 25 * MIN): World {
  const w = ready();
  return {
    ...w,
    life: { kind: 'running', sinceMs },
    show: {
      child: 'up', restarts: 0, resumedAtMs: null, repertoire: '2026',
      clients: [{ role: 'drum', clientId: 'screen-1' }, { role: 'tablet', clientId: 'tablet-7f3a' }, { role: 'cloud', clientId: 'laptop-3be2a1' }, { role: 'console', clientId: 'cloud:Tauleta-9' }],
      game, token: 'K7Q2M9XDHT4PVW3N', health: { atMs: NOW - 2000, contextState: 'running', memoryOver: false },
    },
    link: { child: 'up', status: { updatedAtMs: NOW - 3000, cloud: 'online', gameId: GAME_ID, journalled: 120, ackSeq: 120, pending: 0, uploader: { kind: 'syncing' } } },
    cloud: { ...w.cloud, answer: { ...w.cloud.answer!, linkOnline: true, current: { gameId: GAME_ID, seq: 120 } } },
    remote: { connected: true, battery: 0.8, sinceMs: NOW - 42 * MIN, drops: 0, lastDropMs: null },
    // The show process lists the same devices (its own ids), and plays on the chosen one.
    sound: { devices: DEVICES, engine: { devices: DEVICES.map((d, i) => ({ id: String(7001 + i), label: d.name })), sink: '7001', lost: false }, level: 0.62, none: false },
    screens: [{ n: 1, connected: true, pendingDelay: false }, { n: 2, connected: true, pendingDelay: false }],
    preflight: { checks: preflightChecks('running'), atMs: NOW - 2 * MIN, running: false, scope: 'running' },
    windows: [{ id: 'screen-1', kind: 'screen', title: 'Projector 1', url: 'http://localhost:5174/projector/?screen=1', displayId: 2, fullScreen: true }],
  };
}

const doorsGame: ShowGame = { scene: 'before', status: 'idle', round: { number: 0, kind: 'normal' }, intro: null, songsCounted: 0, paused: false, held: false, audioStalled: false };
/** The stopped laptop's Game as its journal has it. */
const OWN_GAME: GameStand = { gameId: GAME_ID, seq: 214, atMs: NOW - 20 * MIN, scene: 'interval', round: { number: 3, kind: 'normal' }, intro: null, songsCounted: 41 };
const lastGameAt = (g: ShowGame, atMs: number): LastGame => ({ ...g, atMs, gameId: GAME_ID, roundsInPlan: 6 });

const NOT_LINKED: SetupFacts['cloudKey'] = { step: 'cloudKey', done: false, source: null, cloudHost: null, by: null, problem: 'missing' };

const notSetUpSetup = (): SetupFacts => ({
  ...setupDone(),
  macWiiPair: { step: 'macWiiPair', done: false },
  cloudKey: NOT_LINKED,
  media: { step: 'media', done: false, repertoire: null, problem: 'noPlan', files: 0, missing: 0, bytes: 0, missingBytes: 0, hasReference: false, songsWithoutAudio: 0 },
  plan: { step: 'plan', done: false, title: null, rounds: null, edition: null, repertoire: null, images: 0, imagesMissing: 0, jxlMissing: 0 },
  remotePairing: { step: 'remotePairing', done: false },
});

function err(base: World, change: (w: World) => void): World {
  const w = structuredClone(base);
  change(w);
  return w;
}

const round = () => running(roundGame(), NOW - 72 * MIN);
const doors = () => running(doorsGame);

/** Every mockup state, by the mockup image's name (without -light/-dark). */
export const WORLDS: Record<string, () => World> = {
  's01a-not-set-up': () => ({ ...ready(), setup: notSetUpSetup(), cloud: { origin: null, answer: null, downSinceMs: null, games: null }, preflight: { checks: null, atMs: null, running: false, scope: 'stopped' } }),
  's01b-preparing': () => ({
    ...ready(),
    // The plan came first (it names the repertoire, D633); now the media.
    setup: { ...notSetUpSetup(), macWiiPair: { step: 'macWiiPair', done: true }, cloudKey: setupDone().cloudKey, plan: setupDone().plan, media: { ...notSetUpSetup().media, repertoire: '2026', problem: null } },
    preparing: { step: 'media', queue: [], progress: { doneBytes: 3.1e9, totalBytes: 7.2e9, etaS: 360 } },
    preflight: { checks: null, atMs: null, running: false, scope: 'stopped' },
  }),
  's01c-needs-hand': () => ({
    ...ready(),
    setup: { ...setupDone(), cloudKey: NOT_LINKED },
    cloud: { origin: null, answer: null, downSinceMs: null, games: null },
    preflight: { checks: null, atMs: null, running: false, scope: 'stopped' },
  }),
  // D633: the plan names the repertoire. A plan that names none, and one naming a repertoire this app lacks.
  's01d-plan-no-repertoire': () => ({
    ...ready(),
    setup: { ...setupDone(), plan: { ...setupDone().plan, repertoire: null }, media: { ...notSetUpSetup().media, problem: 'noRepertoire' } },
    preflight: { checks: null, atMs: null, running: false, scope: 'stopped' },
  }),
  's01e-repertoire-unknown': () => ({
    ...ready(),
    setup: { ...setupDone(), plan: { ...setupDone().plan, repertoire: '2027' }, media: { ...notSetUpSetup().media, repertoire: '2027', problem: 'unknownRepertoire' } },
    preflight: { checks: null, atMs: null, running: false, scope: 'stopped' },
  }),
  's02-ready': ready,
  's02t-ready-test-mode': () => ({ ...ready(), testMode: true }),
  's03-starting': () => ({ ...ready(), life: { kind: 'starting', sinceMs: NOW - 4000, steps: steps(START_STEPS, ['done', 'done', 'done', 'running']) } }),
  's04-start-failed': () => ({
    ...ready(),
    life: { kind: 'startFailed', sinceMs: NOW - 9000, steps: steps(START_STEPS, ['done', 'failed']), failed: 'show', why: { kind: 'portTaken', port: 5174 } },
  }),
  // «Continua la partida» with a Game in the cloud that couldn't be copied, and none here.
  's04b-nothing-to-continue': () => ({
    ...ready(),
    life: { kind: 'startFailed', sinceMs: NOW - 12_000, steps: steps(START_STEPS, ['done', 'failed']), failed: 'show', why: { kind: 'nothingToContinue' } },
  }),
  // The start sheet took over one of the cloud's Games (D633) and the cloud refused it.
  's04c-cloud-game-refused': () => ({
    ...ready(),
    life: { kind: 'startFailed', sinceMs: NOW - 3000, steps: steps(START_STEPS, ['done', 'failed']), failed: 'show', why: { kind: 'cloudGame', gameId: 'g-2026-12-20-assaig', status: 404 } },
  }),
  // At the doors with «Preparació» four-sixths done (F1): the resume code comes at the Shuffle, the sound check still to do.
  's05-doors': () => err(doors(), (w) => { w.settings.checklist = ['hotspot', 'charger', 'autolock', 'reach']; }),
  's05t-doors-test-mode': () => ({ ...doors(), testMode: true }),
  's06-round': round,
  's07a-pause': () => running(roundGame({ paused: true, status: 'hold' }), NOW - 72 * MIN),
  's07b-hold': () => running(roundGame({ held: true, status: 'hold' }), NOW - 72 * MIN),
  // Quina 4's intro after the Break (F73): no round in play yet, so no songs counted; Quina 3's 41 are its own.
  's08b-intro': () => running(roundGame({ scene: 'roundStart', status: 'hold', songsCounted: 41, intro: { number: 4, kind: 'normal' } }), NOW - 98 * MIN),
  's08-break': () => running(roundGame({ scene: 'interval', status: 'idle', songsCounted: 41 }), NOW - 95 * MIN),
  's09-end': () => running(roundGame({ scene: 'after', status: 'idle', round: { number: 6, kind: 'special' }, songsCounted: 38 }), NOW - 243 * MIN),
  's10a-stopping': () => ({
    ...round(),
    life: { kind: 'stopping', sinceMs: NOW - 5000, steps: steps(STOP_STEPS, ['running']), uploads: { left: 12, total: 30 }, stuck: false },
  }),
  's10b-stopping-stuck': () => ({
    ...round(),
    life: { kind: 'stopping', sinceMs: NOW - 31_000, steps: steps(STOP_STEPS, ['running']), uploads: { left: 12, total: 30 }, stuck: true },
  }),
  's11-ready-after-game': () => ({
    ...ready(),
    lastGame: lastGameAt(roundGame({ scene: 'interval', status: 'idle', songsCounted: 41 }), NOW - 20 * MIN),
    ownGame: OWN_GAME,
    cloud: { ...ready().cloud, answer: { ...ready().cloud.answer!, current: OWN_GAME } },
  }),
  'e01a-show-crashed': () => err(round(), (w) => { w.show.child = 'restarting'; w.show.restarts = 1; }),
  'e01b-show-restart-failed': () => err(round(), (w) => { w.show.child = 'failed'; w.show.restarts = 2; w.show.repertoire = null; }),
  'e01c-show-resumed': () => err(round(), (w) => { w.show.restarts = 1; w.show.resumedAtMs = NOW - MIN; }),
  'e02-link-stopped': () => err(round(), (w) => { w.link.child = 'restarting'; }),
  // Five runs in a row ended before they worked: the link waits for «Torna a engegar».
  'e02b-link-failed': () => err(round(), (w) => { w.link = { child: 'failed', status: null }; }),
  'e03-no-cloud': () => err(round(), (w) => { w.cloud.answer = { ...w.cloud.answer!, ok: false }; w.cloud.downSinceMs = NOW - 2 * MIN; w.link.status!.cloud = 'offline'; }),
  'e04a-cloud-slow': () => err(round(), (w) => { w.cloud.answer!.ms = 2300; }),
  'e04b-cloud-quota': () => err(round(), (w) => { w.cloud.answer!.usage = { share: 0.88, level: 'fail' }; }),
  // The GameRoom's write breaker tripped 4 min ago (a loop writing the usage row); the day's usage is still low.
  'e04c-cloud-writes-tripped': () => err(round(), (w) => {
    w.cloud.answer!.writes = { tripped: true, trippedAtMs: NOW - 4 * MIN, top: { statement: 'INSERT usage', rows: 820, skipped: 1460 } };
  }),
  'e05-uploads-stopped': () => err(round(), (w) => { w.link.status!.uploader = { kind: 'stopped', reason: 'CONFLICT at entry 214' }; w.link.status!.pending = 3; }),
  'e06-other-laptop-took-over': () => err(round(), (w) => { w.link.status!.cloud = 'replaced'; }),
  'e07a-sound-device-gone': () => err(round(), (w) => {
    // The Scarlett pulled mid-round: gone from both lists, the show playing on no device until it is back (E7).
    w.settings.output = { uid: '7002', name: 'Scarlett 2i2', transport: 'usb' };
    w.sound.devices = DEVICES.filter((d) => d.transport !== 'usb');
    w.sound.engine = { devices: w.sound.engine!.devices.filter((d) => d.label !== 'Scarlett 2i2'), sink: 'none', lost: true };
  }),
  'e07b-sound-laptop-speakers': () => err(doors(), (w) => { w.settings.output = { uid: '7004', name: 'Altaveus del MacBook Pro', transport: 'builtin' }; }),
  'e08-audio-stalled': () => err(round(), (w) => { w.show.game!.audioStalled = true; }),
  'e09a-remote-lost': () => err(round(), (w) => { w.remote = { connected: false, battery: 0.8, sinceMs: NOW - 3 * MIN, drops: 2, lastDropMs: NOW - 3 * MIN }; }),
  'e09b-remote-battery-low': () => err(round(), (w) => { w.remote!.battery = 0.15; }),
  'e10-screen-disconnected': () => err(round(), (w) => { w.screens[0]!.connected = false; }),
  'e11a-media-missing': () => err(ready(), (w) => {
    w.setup.media.songsWithoutAudio = 3;
    w.preflight.checks = w.preflight.checks!.map((c) => (c.name === 'Songs' ? { ...c, status: 'fail', detail: '3 cançons sense àudio: 41, 87, 112. «Baixa els fitxers»' } : c));
  }),
  'e11b-wrong-repertoire': () => err(round(), (w) => { w.show.repertoire = '2025'; }),
  'e12-take-over-at-start': () => err(WORLDS['s11-ready-after-game']!(), (w) => { w.cloud.answer!.linkOnline = true; w.takeOver = { game: 'continue' }; }),
  'e13-no-console': () => err(doors(), (w) => { w.show.clients = w.show.clients!.filter((c) => c.role === 'show' || c.role === 'cloud'); }),
  'p-pantalles-round': () => err(round(), (w) => { w.screens[0]!.pendingDelay = true; }),
  'p-adreces-no-network': () => err(doors(), (w) => { w.lan = null; }),
  'p-comandament-not-paired': () => err(ready(), (w) => { w.setup.remotePairing.done = false; }),
  // /api/ping refused the signed-in key (D382): not linked any more; the alert asks to sign in again.
  'p-cloud-key-refused': () => err(ready(), (w) => {
    w.setup.cloudKey = { ...w.setup.cloudKey, done: false, problem: 'refused' };
    w.cloud.answer = { ...w.cloud.answer!, refused: true, usage: null, current: null };
    w.preflight = { checks: null, atMs: null, running: false, scope: 'stopped' };
  }),
  // macOS refused to open the remote (Input Monitoring): it never connected.
  'p-comandament-permission': () => err(doors(), (w) => { w.remote = null; w.remoteRefused = true; }),
  'sh-start-cloud-differs': () => err(WORLDS['s11-ready-after-game']!(), (w) => {
    // A spare laptop with the morning's test, and the night's Game in the cloud.
    w.ownGame = { ...OWN_GAME, atMs: NOW - 7 * 60 * MIN, scene: 'play', round: { number: 1, kind: 'normal' }, songsCounted: 4 };
    w.lastGame = lastGameAt(roundGame({ round: { number: 1, kind: 'normal' }, songsCounted: 4 }), NOW - 7 * 60 * MIN);
    w.cloud.answer!.current = { gameId: 'g-2026-12-27-r2x9', seq: 361, atMs: NOW - 3 * MIN, scene: 'play', round: { number: 6, kind: 'normal' }, intro: null, songsCounted: 23 };
  }),
  // D633, Q15: the start sheet also takes over the cloud's other Games (Admin's manual resume, moved): the night's
  // Game continues, and two rehearsals are there to take over.
  'sh-start-cloud-games': () => err(WORLDS['sh-start-cloud-differs']!(), (w) => {
    w.cloud.games = [
      { gameId: 'g-2026-12-27-r2x9', seq: 361, lastAtMs: NOW - 3 * MIN, rounds: 6, current: true },
      { gameId: 'g-2026-12-22-assaig', seq: 402, lastAtMs: NOW - 5 * 24 * 60 * MIN, rounds: 3, current: false },
      { gameId: 'g-2026-12-20-proves', seq: 88, lastAtMs: NOW - 7 * 24 * 60 * MIN, rounds: 1, current: false },
    ];
  }),
  // D634, Q21 (b): a start from a resume code; the show took it (a banner for a few minutes), or refused it (no cards).
  'p-resume-code-resumed': () => err(round(), (w) => { w.resumeCode = { round: 3, kind: 'normal', counted: 14, state: 'resumed', detail: null, atMs: NOW - MIN }; }),
  'p-resume-code-refused': () => err(doors(), (w) => {
    w.resumeCode = { round: 3, kind: 'normal', counted: 14, state: 'refused', detail: "Encara no hi ha cartrons en joc: afegiu-los a la consola (☰ › «Cartrons venuts») o a l'Admin (La nit)", atMs: NOW - MIN };
  }),
  'sh-calibrate': () => err(doors(), (w) => { w.calibration = { screen: 1, filmDistanceM: 12, running: true, totalMs: -13 }; }),
  'p-cancons-new': () => ({ ...ready(), review: reviewFacts() }),
  'p-cancons-saved': () => ({ ...ready(), review: reviewFacts({ saves: { sent: 42, refused: 0, pending: 0, lastSentAtMs: NOW - 3 * MIN } }) }),
  'p-cancons-pending': () => ({ ...ready(), review: reviewFacts({ saves: { sent: 42, refused: 0, pending: 3, lastSentAtMs: NOW - 25 * MIN } }) }),
  'p-cancons-unlinked': () => ({ ...ready(), review: reviewFacts({ linked: false, saves: { sent: 0, refused: 0, pending: 5, lastSentAtMs: null } }) }),
  'p-cancons-port-taken': () => ({ ...ready(), review: reviewFacts({ failure: "No s'han pogut obrir: el port 5178 l'ocupa un altre programa." }) }),
  'm05-running-warn': () => err(round(), (w) => { w.remote!.battery = 0.15; w.cloud.answer!.ms = 2300; }),
  'm06-running-fail': () => err(round(), (w) => { w.show.game!.audioStalled = true; w.remote!.battery = 0.15; }),
};

/** The states of «Configuració» › «Actualitzacions» a click away from its usual one (up to date, in p-configuracio-stopped). */
const UPDATE_STATES = ['never', 'checking', 'available', 'downloading', 'extracting', 'ready', 'installing', 'failedCheck', 'failedDownload', 'failedInstall'];

/**
 * Every mockup image (without -light/-dark) and how to show it from a fixture: which fixture, which pane, and which
 * sheet, alert or menu is open. Swift's snapshot tests render each; the Swift agent lays them beside the images.
 */
export const MOCKUPS: { image: string; fixture: string; pane?: string; open?: string }[] = [
  ...Object.keys(WORLDS).filter((k) => /^[se]\d/.test(k) && k !== 'e12-take-over-at-start').map((k) => ({ image: k, fixture: k })),
  { image: 'p-pantalles-doors', fixture: 's05-doors', pane: 'pantalles' },
  { image: 'p-pantalles-round', fixture: 'p-pantalles-round', pane: 'pantalles' },
  { image: 'p-pantalles-e10', fixture: 'e10-screen-disconnected', pane: 'pantalles' },
  { image: 'p-adreces-running', fixture: 's05-doors', pane: 'adreces', open: 'copied:laptop' },
  { image: 'p-adreces-stopped', fixture: 's02-ready', pane: 'adreces' },
  { image: 'p-adreces-no-network', fixture: 'p-adreces-no-network', pane: 'adreces' },
  { image: 'p-comandament-connected', fixture: 's06-round', pane: 'comandament' },
  { image: 'p-comandament-lost', fixture: 'e09a-remote-lost', pane: 'comandament' },
  { image: 'p-comandament-battery-low', fixture: 'e09b-remote-battery-low', pane: 'comandament' },
  { image: 'p-comandament-not-paired', fixture: 'p-comandament-not-paired', pane: 'comandament' },
  { image: 'p-so-running', fixture: 's06-round', pane: 'so' },
  { image: 'p-comprovacions-running-top', fixture: 's05-doors', pane: 'comprovacions' },
  { image: 'p-comprovacions-running-bottom', fixture: 's05-doors', pane: 'comprovacions', open: 'scrolledToBottom' },
  { image: 'p-comprovacions-stopped', fixture: 's02-ready', pane: 'comprovacions' },
  { image: 'sh-start-continue-or-new', fixture: 's11-ready-after-game', open: 'sheet:start' },
  { image: 'sh-start-cloud-differs', fixture: 'sh-start-cloud-differs', open: 'sheet:start' },
  { image: 'sh-start-cloud-games', fixture: 'sh-start-cloud-games', open: 'sheet:start' },
  { image: 'al-end-game', fixture: 's06-round', open: 'alert:estat.header.buttons[0]' },
  { image: 'al-takeover-at-start', fixture: 'e12-take-over-at-start', open: 'prompt' },
  { image: 'al-retake-e06', fixture: 'e06-other-laptop-took-over', open: 'alert:estat.banners[0].action' },
  { image: 'al-stop', fixture: 's05-doors', open: 'alert:toolbar.primary' },
  { image: 'al-stop-round-in-play', fixture: 's06-round', open: 'alert:toolbar.primary' },
  { image: 'al-quit-running', fixture: 's06-round', open: 'alert:menu.quit' },
  { image: 'al-stop-anyway', fixture: 's10b-stopping-stuck', open: 'alert:estat.header.buttons[0]' },
  { image: 'al-output-change-in-round', fixture: 's06-round', pane: 'so', open: 'alert:so.output[Scarlett 2i2]' },
  { image: 'al-remove-screen', fixture: 's05-doors', pane: 'pantalles', open: 'alert:pantalles.screens[1].remove' },
  { image: 'al-permission-input', fixture: 'p-comandament-permission', pane: 'comandament', open: 'swift:inputMonitoring' },
  { image: 'al-cloud-key-refused', fixture: 'p-cloud-key-refused', open: 'swift:cloudKeyRefused' },
  { image: 'al-unlink', fixture: 's02-ready', open: 'alert:settings.cloud.button' },
  { image: 'sh-qr-tablet-console', fixture: 's05-doors', pane: 'adreces', open: 'sheet:adreces.sections[0].rows[0].qr' },
  { image: 'sh-qr-projector-online', fixture: 's05-doors', pane: 'pantalles', open: 'sheet:pantalles.screens[1].addresses[1].qr' },
  { image: 'sh-calibrate', fixture: 'sh-calibrate', pane: 'pantalles', open: 'sheet:calibrate:1' },
  { image: 'sh-add-projector', fixture: 's05-doors', pane: 'pantalles', open: 'sheet:addProjector' },
  ...['new', 'saved', 'pending', 'unlinked', 'port-taken'].map((s) => ({ image: `p-cancons-${s}`, fixture: `p-cancons-${s}`, pane: 'cancons' })),
  { image: 'p-configuracio-stopped', fixture: 's02-ready', pane: 'configuracio', open: 'updates:upToDate' },
  // «Actualitzacions» while the show runs: a version found before it started, its buttons dimmed, and why.
  { image: 'p-configuracio-running', fixture: 's05-doors', pane: 'configuracio', open: 'updates:available' },
  // Sparkle's states are Swift's (no view carries them): Snapshot.swift's `updateState` draws each one by its name.
  ...UPDATE_STATES.map((s) => ({ image: `p-configuracio-update-${s}`, fixture: 's02-ready', pane: 'configuracio', open: `updates:${s}` })),
  { image: 's02-ready-update-badge', fixture: 's02-ready', open: 'updates:available' },
  { image: 'm01-not-set-up', fixture: 's01a-not-set-up', open: 'menu' },
  { image: 'm02-stopped', fixture: 's02-ready', open: 'menu' },
  { image: 'm03-starting', fixture: 's03-starting', open: 'menu' },
  { image: 'm04-running-ok', fixture: 's06-round', open: 'menu' },
  { image: 'm05-running-warn', fixture: 'm05-running-warn', open: 'menu' },
  { image: 'm06-running-fail', fixture: 'm06-running-fail', open: 'menu' },
  { image: 'm07-test-mode', fixture: 's02t-ready-test-mode', open: 'menu' },
  { image: 'm08-stopping', fixture: 's10a-stopping', open: 'menu' },
  { image: 'n01-notification-fail', fixture: 'm06-running-fail', open: 'notify' },
  { image: 'n02-first-close', fixture: 's06-round', open: 'notices.firstClose' },
];
