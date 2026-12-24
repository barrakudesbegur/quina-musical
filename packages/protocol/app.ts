// The Mac app's socket protocol (D360, temp/mac-app/plan.md §1.5): the Swift app (AppKit + SwiftUI, apps/mac) and the
// Node supervisor (apps/mac/supervisor) talk newline-delimited JSON over a Unix socket, `<home>/supervisor.sock`
// (mode 600; home is ~/Library/Application Support/Quina, or the supervisor's --home). One JSON object per line.
//
// The supervisor computes every state, rule, enabled flag and Catalan word; Swift only renders `AppView` and sends
// back what the person did. Swift owns only which sheet is open and two messages of its own ("the app is incomplete",
// "Node didn't start"). Every type here is plain JSON: no Dates, no undefined in arrays, optional fields only where
// marked. apps/mac/fixtures/*.json hold one AppView per mockup state; Swift's tests decode every one.
//
// Changes stay backwards compatible within APP_PROTOCOL_VERSION: add optional fields, never rename or remove.

export const APP_PROTOCOL_VERSION = 1 as const;

/** The supervisor's client id on the relay (it listens to the show's state there, as an admin that is not a console,
 * and hosts the Wii remote, M7). A console names a holder of D234's lock by the part before the dash, so the tablet
 * reads «la manté Comandament» while the remote holds Aguanta or Parlem. */
export const SUPERVISOR_CLIENT_ID = 'Comandament-mac';

// ---- Swift → supervisor ----------------------------------------------------------------------------------------

/** The first message on every connection. The supervisor answers with a whole `view`. */
export interface AppHello {
  type: 'hello';
  v: typeof APP_PROTOCOL_VERSION;
  /** The app's version, for the log (for example "1.0 (b23564c7)"). */
  app: string;
  windowOpen: boolean;
  /** Only when reconnecting mid-show. A fresh app has no window state to restore. */
  consoleOpen?: boolean;
}

/** The main window opened or closed (notifications only go out while it's closed, D354). */
export interface AppUi {
  type: 'ui';
  windowOpen: boolean;
}

/** One NSScreen. `id` is its CGDirectDisplayID. */
export interface AppDisplay {
  id: number;
  name: string;
  builtIn: boolean;
  /** Mirroring another display (the projector must never be a mirror). */
  mirrored: boolean;
  frame: { x: number; y: number; width: number; height: number };
}

/** Every NSScreen, sent on connect and whenever they change. */
export interface AppDisplays {
  type: 'displays';
  displays: AppDisplay[];
}

/** CoreAudio's transport type, as one word. */
export type AppAudioTransport =
  | 'builtin' | 'usb' | 'hdmi' | 'displayport' | 'thunderbolt' | 'pci' | 'firewire'
  | 'bluetooth' | 'airplay' | 'virtual' | 'aggregate' | 'unknown';

/** One CoreAudio output device. */
export interface AppAudioDevice {
  uid: string;
  name: string;
  transport: AppAudioTransport;
  /** The system's default output now. */
  isDefault: boolean;
  /** kAudioDevicePropertyLatency and the output stream's kAudioStreamPropertyLatency, in frames. */
  latencyFrames: number;
  streamLatencyFrames: number;
  sampleRate: number;
  /** The device's output volume, 0..1, or null when it has no volume control. */
  volume: number | null;
  muted: boolean | null;
}

/** Every output device, sent on connect and whenever they change. */
export interface AppAudioDevices {
  type: 'audioDevices';
  devices: AppAudioDevice[];
}

/** One of the WKWebView windows `AppView.windows` asked for. */
export interface AppWindowEvent {
  type: 'windowEvent';
  windowId: string;
  event: 'opened' | 'loaded' | 'closed' | 'crashed';
}

/** A media key pressed while any app is in front (D356): ⏭ = the Console's default action, ⏯ = Parlem / Reprèn. */
export interface AppMediaKey {
  type: 'mediaKey';
  key: 'next' | 'playPause';
}

/** Something the person did. The supervisor always answers with an `ack` carrying the same id. */
export interface AppCmd {
  type: 'cmd';
  /** Unique per connection (a counter is enough). */
  id: string;
  cmd: AppCommand;
}

/**
 * The laptop's cloud key (D382): the laptop's Access service token, as the organizers' sign-in handed it to the app
 * (apps/cloud/src/laptop-key.ts). Swift keeps it in the Keychain; the supervisor keeps it in memory only.
 */
export interface AppCloudKey {
  /** CF-Access-Client-Id. */
  id: string;
  /** CF-Access-Client-Secret. Never logged, never written to a file. */
  secret: string;
  /** The cloud's origin it came from (`https://quina.barrakudesbegur.org`). */
  cloud: string;
  /** The organizer who signed in (an email): only for «Vinculat per …». */
  by: string;
}

/** The key in the Keychain, or null when there is none: after every `hello`, after a sign-in and after
 * «Desvincula aquest portàtil…». */
export interface AppCloudKeyMessage {
  type: 'cloudKey';
  key: AppCloudKey | null;
}

/** Mac-only Spotify setup. Secrets never belong to AppView, the activity log or the relay. */
export interface SpotifySetup {
  connected: boolean;
  busy: boolean;
  problem: string;
  devices: { id: string; name: string }[];
  selected: string;
  route: SpotifyRouteStatus | null;
  receiverChecked?: boolean;
}
export interface SpotifyRouteStatus {
  invitation?: string;
  revision: string;
  output: string;
  device: string;
  local: boolean;
  canPrepare?: boolean;
  canTest: boolean;
  testing: boolean;
  preparing: boolean;
  problem: string;
}
export type SpotifySetupAction = 'checkReceiver' | 'automatic' | 'invite' | 'restore' | 'login' | 'prepare' | 'disconnect' | 'test' | 'stop' | 'cancel';
/** `automatic` comes with its own action only: «Prepara el so en engegar el show». */
export type SpotifySetupMessage = { type: 'spotify'; action: SpotifySetupAction; automatic?: boolean; invitation?: string; secret?: string; device?: string; revision?: string };
export type AppInbound = SpotifySetupMessage | AppHello | AppUi | AppDisplays | AppAudioDevices | AppWindowEvent | AppMediaKey | AppCloudKeyMessage | AppCmd;

/** The setup steps «Prepara aquest portàtil» runs, in its order, and the two by hand (D362). The app carries its own
 * engine, packages and pages (D381), so those are never steps. `cloudKey`: «Vincula amb el núvol» (D382; a developer's
 * `.env.link` does too). */
export const APP_SETUP_STEPS = ['disk', 'macWiiPair', 'cloudKey', 'media', 'plan', 'remotePairing'] as const;
export type AppSetupStepId = (typeof APP_SETUP_STEPS)[number];

/** «Preparació»: the night's checks the presenters tick by hand in Comprovacions (F1: the console's setup checklist,
 * moved to the Mac app), in their order: the printed cheat sheet's «Abans de començar» too, word for word (Q26,
 * packages/ui/setup-checklist.ts). Informational: an unticked one never blocks «Engegar el show». */
export const APP_CHECKLIST = ['hotspot', 'charger', 'backupPhone', 'autolock', 'reach', 'address', 'resumeCode', 'tabletClicks'] as const;
export type AppChecklistId = (typeof APP_CHECKLIST)[number];

/** A setting changed in the Configuració pane. `repertoire` and `testMode` only while the show is stopped. */
export type AppSettingChange =
  | { key: 'laptopOnly'; value: boolean }
  | { key: 'openConsoleAtStart'; value: boolean }
  | { key: 'openScreensAtStart'; value: boolean }
  | { key: 'openAtLogin'; value: boolean }
  | { key: 'testMode'; value: boolean };

/** A Screens list change (D349). `delay`'s fields are each optional: only what changed. */
export type AppScreenCommand =
  | { cmd: 'screen'; op: 'add' }
  | { cmd: 'screen'; op: 'remove'; screen: number }
  | { cmd: 'screen'; op: 'rename'; screen: number; name: string }
  | { cmd: 'screen'; op: 'delay'; screen: number; preset?: string | null; lagMs?: number; distanceM?: number }
  /** Local on that display (null: the first display that isn't the built-in one), or online. */
  | { cmd: 'screen'; op: 'display'; screen: number; where: 'local' | 'online'; displayId?: number | null }
  | { cmd: 'screen'; op: 'identify'; screen: number }
  /** Open (or bring back) that local screen's window. */
  | { cmd: 'screen'; op: 'open'; screen: number };

/** The calibration of one screen (D349, the sheet «Calibra»): the PA clicks every 1.5 s, ±5 ms, then save. */
export type AppCalibrateCommand =
  | { cmd: 'calibrate'; op: 'start'; screen: number; filmDistanceM: number }
  | { cmd: 'calibrate'; op: 'stop' }
  | { cmd: 'calibrate'; op: 'nudge'; deltaMs: number }
  | { cmd: 'calibrate'; op: 'save' }
  | { cmd: 'calibrate'; op: 'cancel' };

/**
 * The Game a start plays (D633, Q15: the start sheet is the one place that picks it): «Continua la partida», «Partida
 * nova», one of the cloud's Games taken over (`cloud:<gameId>`: the cloud makes it current, and the show resumes it), or
 * a round resumed from its resume code (`code`, D634 Q21 b: the start's `code` field; the show's `resumeAt` once it is up).
 */
export type AppStartGame = 'continue' | 'new' | 'code' | `cloud:${string}`;

/** The cloud's Game a start takes over, or null. */
export const cloudGameOf = (game: AppStartGame): string | null => (game.startsWith('cloud:') ? game.slice('cloud:'.length) || null : null);

/** The closed set of commands (plan §1.5). */
export type AppCommand =
  | { cmd: 'prepare' }
  | { cmd: 'prepareStep'; step: AppSetupStepId }
  | { cmd: 'stopPreparing' }
  | { cmd: 'recheck' }
  /** `code`: the resume code typed in the start sheet, with `game: 'code'`. */
  | { cmd: 'start'; game: AppStartGame; takeOver: boolean; code?: string }
  | { cmd: 'cancelStart' }
  | { cmd: 'retryStart' }
  /** `force`: stop without waiting for the uploads (S10's «Atura igualment»). */
  | { cmd: 'stop'; force: boolean }
  /** Stop the show if it runs, then the supervisor exits (after `bye`). */
  | { cmd: 'quit' }
  | { cmd: 'restartShow' }
  /** E2b's «Torna a engegar»: the cloud link, after it failed to start too many times in a row. */
  | { cmd: 'restartLink' }
  | { cmd: 'restartSound' }
  | { cmd: 'retakeOver' }
  /** «Acaba la partida…» (D633, Q15: the Mac app ends the Game): the show's `endGame`, as a console sends it. */
  | { cmd: 'endGame' }
  /** The resume code's banner «Torna a provar el codi» (D634): `resumeAt` again with the code the start was given. */
  | { cmd: 'resumeCode' }
  | { cmd: 'runChecks' }
  | ({ cmd: 'setSetting' } & AppSettingChange)
  | { cmd: 'setOutput'; uid: string }
  | AppScreenCommand
  | AppCalibrateCommand
  | { cmd: 'addPreset'; name: string; lagMs: number; includes: string }
  | { cmd: 'rumble' }
  | { cmd: 'openMacWiiPair' }
  | { cmd: 'openConsoleWindow' }
  | { cmd: 'openLocalScreens' }
  /** A «Preparació» check ticked (`done`) or unticked (AppChecklistItem). */
  | { cmd: 'checklist'; item: AppChecklistId; done: boolean }
  | AppHooksCommand;

/** «Cançons» (D623, D630): the review pages, for preparing the quina, never on the night. `open` starts the app's own
 * review server when it isn't running, then opens the page in the default browser. */
export type AppHooksCommand = { cmd: 'hooks'; op: 'open'; page: AppHooksPage };

/** The hook editor (apps/show/engine/audition.html), where the hooks are placed and their transitions heard: one page. */
export type AppHooksPage = 'audition';

export type AppCommandName = AppCommand['cmd'];

// ---- supervisor → Swift ----------------------------------------------------------------------------------------

/** The whole view: on connect, and after every change (debounced about 100 ms). `seq` increases. */
export interface AppViewMessage {
  type: 'view';
  v: typeof APP_PROTOCOL_VERSION;
  seq: number;
  view: AppView;
}

/** The answer to one `cmd`. `message` is Catalan, for the person, or null. */
export interface AppAck {
  type: 'ack';
  id: string;
  ok: boolean;
  message: string | null;
}

/** A macOS notification: only while the window is closed, only for a new FALLA (D354). Clicking it opens `pane`. */
export interface AppNotify {
  type: 'notify';
  id: string;
  title: string;
  body: string;
  pane: AppPane;
}

/** The supervisor is going (a quit, or stopped with no app connected). */
export interface AppBye {
  type: 'bye';
  reason: 'quit' | 'idle' | 'replaced';
}

export type AppOutbound = { type: 'spotify'; setup: SpotifySetup; secret?: string } | AppViewMessage | AppAck | AppNotify | AppBye;

// ---- the view ----------------------------------------------------------------------------------------------------

/** The app's state (the spec's S1–S11; S1 has three forms, S7 is Pausa and the Hold alike, S10 has its stuck form). */
export type AppStateName =
  | 'notSetUp' | 'preparing' | 'needsHand'
  | 'ready' | 'starting' | 'startFailed'
  | 'doors' | 'round' | 'paused' | 'interval' | 'end'
  | 'stopping' | 'stoppingStuck' | 'readyAfterGame';

export type AppStateCode = 'S1' | 'S2' | 'S3' | 'S4' | 'S5' | 'S6' | 'S7' | 'S8' | 'S9' | 'S10' | 'S11';

export const APP_STATE_CODES: Record<AppStateName, AppStateCode> = {
  notSetUp: 'S1', preparing: 'S1', needsHand: 'S1',
  ready: 'S2', starting: 'S3', startFailed: 'S4',
  doors: 'S5', round: 'S6', paused: 'S7', interval: 'S8', end: 'S9',
  stopping: 'S10', stoppingStuck: 'S10', readyAfterGame: 'S11',
};

/** A status level: the spec's OK, AVÍS, FALLA and «aturat», plus a step in progress and one not started. */
export type AppLevel = 'ok' | 'warn' | 'fail' | 'off' | 'busy' | 'pending';

/** The window's panes (D369's sidebar): the show's six, «Cançons» (D623, D630: the review pages the app serves, only
 * with the repertoire's media here and the show stopped), then the app's own «Configuració» (with Sparkle's updates in it). */
export type AppPane = 'estat' | 'pantalles' | 'adreces' | 'comandament' | 'so' | 'comprovacions' | 'cancons' | 'configuracio';
export const APP_PANES = ['estat', 'pantalles', 'adreces', 'comandament', 'so', 'comprovacions', 'cancons', 'configuracio'] as const satisfies readonly AppPane[];

/** A sheet Swift opens over the main window. Its content is in the view (`AppView.sheets`, or the screen's row). */
export type AppSheetRef =
  | { sheet: 'start' }
  | { sheet: 'qr'; qr: AppQr }
  | { sheet: 'calibrate'; screen: number }
  | { sheet: 'addProjector' };

/** A standard alert (D369 (1): no held buttons). «Cancel·la» is always the cancel button; never a default on a destructive one. */
export interface AppAlert {
  title: string;
  message: string;
  confirm: string;
  cancel: string;
  /** The confirm button in red (destructive). */
  destructive: boolean;
  /** The caution symbol: only where loss is possible and unexpected (a round in play, a take-over). */
  critical: boolean;
}

/** What a button, a menu item or a pop-up option does. */
export type AppAction =
  /** Send this command; with `confirm`, only after that alert's confirm button. */
  | { do: 'cmd'; cmd: AppCommand; confirm?: AppAlert }
  | { do: 'sheet'; sheet: AppSheetRef }
  /** Show the main window on this pane. */
  | { do: 'pane'; pane: AppPane }
  /** Open in the default browser. */
  | { do: 'url'; url: string }
  /** Copy to the clipboard, then show `AppView.common.copied` beside the row for a moment. */
  | { do: 'copy'; text: string }
  /**
   * «Vincula amb el núvol» (D382): the organizers' sign-in in an ephemeral ASWebAuthenticationSession on `url` plus
   * `?state=<random>`, callback scheme `quinamusical-auth`. Swift checks the callback's state and that its cloud is
   * `url`'s origin, keeps the key in the Keychain and sends it as `cloudKey`; any other ending (but the person's cancel)
   * shows `failed`.
   */
  | { do: 'signIn'; url: string; failed: string }
  /** «Desvincula aquest portàtil…»: after `confirm`, Swift removes the key from the Keychain and sends `cloudKey` null. */
  | { do: 'forgetCloudKey'; confirm: AppAlert }
  /** The main window (⌘0). */
  | { do: 'window' }
  /** Sparkle's check for an update, asked by the person («Cerca actualitzacions…», D379): the window opens on
   * «Configuració», where the check and what it finds show. Enabled only while `AppView.updates.allowed`. */
  | { do: 'checkForUpdates' };

export interface AppButton {
  title: string;
  enabled: boolean;
  /** `prominent`: the view's one default-looking button; `destructive`: red. */
  style: 'plain' | 'prominent' | 'destructive';
  /** An SF Symbol name, or null for a text-only button. */
  symbol: string | null;
  action: AppAction;
}

/** One state light (D282, spec §2.2). */
export type AppLightId = 'show' | 'so' | 'enllac' | 'nuvol' | 'pantalles' | 'consoles' | 'comandament';
export const APP_LIGHTS = ['show', 'so', 'enllac', 'nuvol', 'pantalles', 'consoles', 'comandament'] as const satisfies readonly AppLightId[];

export interface AppLight {
  id: AppLightId;
  /** «Show», «So», «Enllaç»… */
  name: string;
  level: AppLevel;
  /** The level's one word: «OK», «AVÍS», «FALLA», «aturat», or "" (busy, pending). */
  word: string;
  /** One line, for example «Connectat · bateria 80 %»; "" while the show is stopped. */
  message: string;
  /** The pane its row opens. */
  pane: AppPane;
}

/** A warning or error row under the header (E1–E13), worst first. */
export interface AppBanner {
  id: string;
  level: AppLevel;
  title: string;
  /** "" when none; may hold line breaks (numbered steps). */
  detail: string;
  action: AppButton | null;
}

export type AppStepState = 'done' | 'running' | 'pending' | 'failed' | 'needsYou';

export interface AppStep {
  /** A setup step (AppSetupStepId), a start step or a stop step. */
  id: string;
  name: string;
  detail: string;
  state: AppStepState;
  /** 0..1 for a determinate bar, or null. */
  progress: number | null;
  /** The bar's accessibility label, when there is a bar. */
  progressLabel: string | null;
  button: AppButton | null;
}

export interface AppStepGroup {
  title: string;
  footer: string | null;
  steps: AppStep[];
}

export interface AppRow {
  label: string;
  value: string;
}

export interface AppEstat {
  header: {
    /** SF Symbol and its tone. */
    symbol: string;
    tone: 'secondary' | 'ok' | 'warn' | 'fail';
    title: string;
    /** «Mode proves: la consola diu «Proves». Mai la nit.», or null. */
    testModeLine: string | null;
    note: string | null;
    /** «En marxa fa 25 min», or null. */
    since: string | null;
    /** The header's own buttons (S1, S4, S10), trailing; the first may be prominent. */
    buttons: AppButton[];
  };
  banners: AppBanner[];
  steps: AppStepGroup[];
  /** The cloud refused the laptop's key (/api/ping): the alert to show once, whose confirm signs in again; null otherwise. */
  signInAgain: AppAsk | null;
  /** «Llums», or null when the lights are hidden (S1, S3, S4, S10). */
  lightsTitle: string | null;
  lights: AppLight[];
  /** «Partida», or null when hidden. */
  game: { title: string; rows: AppRow[]; footer: string | null } | null;
}

/** A pop-up button. Choosing an option performs its action (the selected one does nothing). */
export interface AppPicker {
  label: string;
  /** The selected option's id, or null. */
  selected: string | null;
  enabled: boolean;
  sections: { title: string | null; options: AppPickerOption[] }[];
  /** Items after a divider («Afegeix un projector…»). */
  extra: AppButton[];
}

export interface AppPickerOption {
  id: string;
  title: string;
  enabled: boolean;
  action: AppAction;
}

/** An editable field. The value typed goes back as `editCommand(edit, value)`. */
export interface AppField {
  label: string;
  /** The current value, as text ("12", "Projector 1"). */
  value: string;
  placeholder: string;
  enabled: boolean;
  kind: 'text' | 'integer';
  min: number | null;
  max: number | null;
  /** For integer fields with a stepper. */
  step: number | null;
  /** The text after the field («ms», «m ≈ 35 ms»), or null. */
  suffix: string | null;
  edit: AppEdit;
}

/** What an edited field changes. */
export type AppEdit =
  | { edit: 'screenName'; screen: number }
  | { edit: 'screenLag'; screen: number }
  | { edit: 'screenDistance'; screen: number }
  /** The calibrate sheet's «Filmeu des de»: kept by Swift until «Comença» sends it. */
  | { edit: 'calibrateDistance'; screen: number };

/** The command an edited field sends, or null when it only stays in the sheet (or the value isn't valid). */
export function editCommand(edit: AppEdit, value: string): AppCommand | null {
  const n = Number(value.trim());
  const integer = /^-?\d+$/.test(value.trim()) ? n : null;
  switch (edit.edit) {
    case 'screenName':
      return value.trim() ? { cmd: 'screen', op: 'rename', screen: edit.screen, name: value.trim() } : null;
    case 'screenLag':
      return integer === null ? null : { cmd: 'screen', op: 'delay', screen: edit.screen, lagMs: integer };
    case 'screenDistance':
      return integer === null ? null : { cmd: 'screen', op: 'delay', screen: edit.screen, distanceM: integer };
    case 'calibrateDistance':
      return null;
  }
}

/** The QR sheet's content (D338). Swift draws the QR from `url`. */
export interface AppQr {
  title: string;
  url: string;
  /** The pairing-code note, or null. */
  note: string | null;
}

/** One address with «Obre», «Copia» and «QR…» (D338). */
export interface AppAddressRow {
  id: string;
  title: string;
  /** The address in full, or the reason there is none («Sense xarxa»). */
  url: string;
  note: string | null;
  /** SF Symbols read at a glance before the title (the user, 5 Dec): what the address opens (the Console, Admin, a
   * screen) and where it's opened (the tablet, this laptop, online). Swift draws none from a view without them. */
  pageSymbol: string;
  placeSymbol: string;
  open: AppButton;
  copy: AppButton;
  qr: AppButton;
}

export interface AppScreenRow {
  /** The screen's number, also in its address (`/projector/?screen=2`). */
  n: number;
  /** The section's header: the screen's name. */
  header: string;
  name: AppField;
  connection: {
    label: string;
    /** Local on a display, or online. */
    where: AppPicker;
    status: { text: string; level: AppLevel };
  };
  /** «Desfasament»: the presets, «A mà», «Afegeix un projector…». */
  delay: AppPicker;
  /** «Retard del projector» (ms), only with «A mà». */
  lag: AppField | null;
  /** «Distància dels altaveus» (m), with «m ≈ 35 ms» after it. */
  distance: AppField;
  total: { label: string; value: string; pending: string | null };
  addresses: AppAddressRow[];
  calibrate: AppButton;
  identify: AppButton;
  remove: AppButton;
  footer: string | null;
  /** The calibrate sheet for this screen. */
  calibrateSheet: AppCalibrateSheet;
}

export interface AppCalibrateSheet {
  title: string;
  clicks: string;
  distance: AppField;
  /** The clicks are running (between «Comença» and «Atura»). */
  running: boolean;
  explanation: string;
  /** «Comença» or «Atura». */
  toggle: AppButton;
  instruction: string;
  rule: string;
  value: { label: string; value: string };
  minus: AppButton;
  plus: AppButton;
  footer: string;
  saveAsPreset: AppButton;
  cancel: AppButton;
  save: AppButton;
}

export interface AppAddProjectorSheet {
  title: string;
  name: AppSheetField;
  lag: AppSheetField;
  includes: AppSheetField;
  footer: string;
  cancel: string;
  /** «Desa»: sends `{cmd: 'addPreset', name, lagMs, includes}` from the three fields. */
  save: string;
}

export interface AppSheetField {
  label: string;
  value: string;
  placeholder: string;
}

export interface AppPantalles {
  screens: AppScreenRow[];
  add: AppButton;
}

export interface AppAdreces {
  sections: { title: string; rows: AppAddressRow[]; footer: string | null }[];
}

export interface AppValueRow {
  label: string;
  value: string;
  /** A status symbol beside the value, or null. */
  level: AppLevel | null;
  /** An SF Symbol for the value (a battery), or null. */
  symbol: string | null;
}

export interface AppComandament {
  title: string;
  rows: AppValueRow[];
  /** The not-paired line, or null. */
  text: string | null;
  buttons: AppButton[];
  warning: { level: AppLevel; text: string } | null;
  lost: { title: string; lines: string[] };
  keys: { title: string; rows: { symbol: string; label: string; value: string }[]; footer: string };
  /** macOS refused to open the remote for lack of Input Monitoring (M7): the alert, whose confirm opens that pane of
   * System Settings (`{do: 'url'}`, x-apple.systempreferences:…Privacy_ListenEvent); null otherwise. */
  permission: AppAsk | null;
}

/** An alert the view asks for, shown once per `id` (taken away when the view drops it): its confirm performs `confirm`
 * (a Swift action, never a command); its cancel does nothing. */
export interface AppAsk {
  id: string;
  alert: AppAlert;
  confirm: AppAction;
}

export interface AppSo {
  title: string;
  output: AppPicker;
  /** The meter, from the show's output. `off`: the word drawn in place of the meter while the show doesn't run and there
   * is no level to show («aturat», as the audio clock's row says), so it never reads as an empty meter; null while it runs. */
  level: { label: string; value: number | null; off: string | null; accessibilityLabel: string; accessibilityValue: string };
  volume: AppRow;
  clock: { label: string; text: string; level: AppLevel };
  footer: string;
}

export interface AppCheckRow {
  level: AppLevel;
  name: string;
  detail: string;
  word: string;
}

/** One «Preparació» check, a checkbox: flipping it sends `{cmd: 'checklist', item: id, done: <the new value>}`. */
export interface AppChecklistItem {
  id: AppChecklistId;
  title: string;
  done: boolean;
  enabled: boolean;
}

export interface AppComprovacions {
  /** «Preparació» (F1), first in the pane: the checks by hand, kept in the laptop's settings until the show stops. */
  checklist: { title: string; items: AppChecklistItem[]; footer: string };
  summary: { title: string; detail: string };
  run: AppButton;
  running: boolean;
  /** Repertori · Portàtil · Xarxa · Núvol; a group not run yet has `empty` instead of rows. */
  groups: { title: string; rows: AppCheckRow[]; empty: string | null }[];
}

export type AppMenuEntry =
  | { kind: 'header'; title: string }
  | { kind: 'item'; title: string; enabled: boolean; /** ⌘ + this key, or null. */ key: string | null; action: AppAction }
  | { kind: 'separator' };

/** A switch: flipping it sends `{cmd: 'setSetting', key: id, value: <the new value>}`. */
export interface AppToggle {
  id: AppSettingChange['key'];
  title: string;
  value: boolean;
  enabled: boolean;
}

/** One review page in «Cançons», as Adreces lists an address: its «Obre» sends `hooks` `open`. */
export interface AppHooksPageRow {
  id: AppHooksPage;
  title: string;
  /** The page's address in full. */
  url: string;
  note: string;
  /** An SF Symbol before the title. */
  symbol: string;
  open: AppButton;
}

/** The «Cançons» pane (D623, D630): the two review pages, then where their saves stand (this Mac and the cloud). */
export interface AppCancons {
  pages: { rows: AppHooksPageRow[]; footer: string };
  saves: {
    title: string;
    /** «Tot desat al núvol», «Pendent de desar · 3»… */
    status: { text: string; level: AppLevel };
    /** How many reached the cloud and when the last one did, or why they wait; null when nothing was saved yet. */
    detail: string | null;
    footer: string;
  };
}

/** The «Configuració» pane, below Swift's «Actualitzacions» section (AppUpdates). */
export interface AppSettings {
  toggles: AppToggle[];
  footer: string;
  testMode: { toggle: AppToggle; footer: string };
  /** The address and the link; `button`: «Vincula amb el núvol» while unlinked, «Desvincula aquest portàtil…» for a
   * signed-in key, null for a developer's `.env.link`. */
  cloud: { title: string; rows: AppValueRow[]; button: AppButton | null };
}

export interface AppStartSheet {
  title: string;
  /** Swift's label for the radio group (hidden). */
  label: string;
  options: { game: AppStartGame; title: string; detail: string }[];
  selected: AppStartGame;
  /** The cloud's Game isn't this laptop's, or null. */
  warning: string | null;
  /** The resume code's field (D634, Q21 b), under the radio group: typing in it picks the `code` option. */
  code: { label: string; placeholder: string } | null;
  cancel: string;
  /** «Engegar»: sends `{cmd: 'start', game: <the chosen option>, takeOver: false}`. */
  confirm: string;
}

/** An alert the supervisor asks for (E12's take-over at the start): confirm or cancel sends its command. */
export interface AppPrompt {
  id: string;
  alert: AppAlert;
  confirm: AppCommand;
  cancel: AppCommand;
}

/** A WKWebView window the app should have open: Swift opens the new ones, closes the missing ones, and reports with `windowEvent`. */
export interface AppWindow {
  id: string;
  kind: 'screen' | 'console';
  title: string;
  /** What to open it on. A later change of an open window's url (`?fresh=1` dropped once it loaded) is for when it
   * reopens: never navigate an open window to it. */
  url: string;
  /** The display it goes on (a CGDirectDisplayID), or null: a screen on the first display that isn't built in, the Console on the built-in one. */
  displayId: number | null;
  /** Borderless and full screen with the cursor hidden (a projector screen), or a normal window (the Console). */
  fullScreen: boolean;
}

/** The app's own menu bar while the window is open (D369's index: standard menus plus the show's items). The app menu
 * takes Cerca actualitzacions…, Configuració… and Sortir from `menu`; «Show» takes `menu`'s items after its state lines
 * (but those three and «Obre Quina Musical», which goes to the Window menu); these are the words of the rest. */
export interface AppMenuBar {
  show: string;
  edit: { title: string; undo: string; redo: string; cut: string; copy: string; paste: string; selectAll: string };
  window: { title: string; minimize: string; zoom: string; close: string };
}

/** Sparkle's updates (D379, apps/mac Updates.swift): it checks (by itself every 6 h in the person's app, or when asked),
 * downloads and installs only while `allowed`, and installing first asks the supervisor to quit. */
export interface AppUpdates {
  /** The show is stopped and nothing is starting, stopping or preparing. */
  allowed: boolean;
  /** The «Actualitzacions» section's note while it isn't allowed (its buttons are dimmed then). */
  refused: string;
  words: AppUpdateWords;
}

/**
 * The words of «Configuració» › «Actualitzacions». Which of them shows is Swift's: only the app hears Sparkle (a check,
 * a download's progress, a failure), so the view sends them all, with `{version}`, `{when}`, `{done}` and `{total}` for
 * Swift to fill in.
 */
export interface AppUpdateWords {
  title: string;
  /** The installed version's label. */
  version: string;
  /** No check answered yet. */
  neverChecked: string;
  upToDate: string;
  /** `{when}`: the last check that got an answer. */
  checkedAt: string;
  checking: string;
  /** Also the sidebar badge's words for VoiceOver, and the title «Cerca actualitzacions…» takes in the menus. */
  available: string;
  availableDetail: string;
  /** The notes' label, when the appcast has any. */
  notes: string;
  downloading: string;
  /** `{done}` of `{total}`. */
  downloaded: string;
  extracting: string;
  ready: string;
  readyDetail: string;
  installing: string;
  /** The buttons (and `common.cancel`). */
  check: string;
  download: string;
  install: string;
  retry: string;
  failedCheck: string;
  failedDownload: string;
  failedInstall: string;
  /** What failed, under one of the three above. */
  reasons: {
    /** No answer from the network. */
    network: string;
    /** An appcast that isn't one. */
    feed: string;
    /** A download whose signature or archive is wrong. */
    damaged: string;
    /** The app runs from the dmg, or from where macOS put a copy of it. */
    place: string;
    /** macOS doesn't let this person replace the app. */
    permission: string;
    /** The new version needs a newer macOS. */
    macos: string;
    other: string;
  };
}

export interface AppView {
  state: AppStateName;
  code: AppStateCode;
  /** The show is running (the doors to the end). */
  running: boolean;
  /** The window's subtitle, on every pane («Quina 3 · En joc», «Preparat · Mode proves»). */
  subtitle: string;
  /** A status symbol drawn before the subtitle, or null: `ok` (a green check) on «Preparat», so it never reads as
   * «Preparant» or «No preparat» at a glance (the user, 5 Dec); not while a FALLA stands. */
  subtitleLevel: AppLevel | null;
  testMode: boolean;
  /** The menu-bar icon: a template image with a badge per level (D369 (4)), «Proves» beside it in test mode. */
  icon: { badge: 'none' | 'busy' | 'ok' | 'warn' | 'fail'; title: string | null; accessibilityLabel: string };
  /** The start/stop action and a visible game chooser when Start would resume directly. */
  toolbar: { primary: AppButton; options: AppButton | null };
  sidebar: { pane: AppPane; title: string; symbol: string; mark: 'warn' | 'fail' | null }[];
  estat: AppEstat;
  pantalles: AppPantalles;
  adreces: AppAdreces;
  comandament: AppComandament;
  so: AppSo;
  comprovacions: AppComprovacions;
  /** «Cançons» (D623, D630), or null when its row isn't in the sidebar (no repertoire media here, or the show not
   * stopped). */
  cancons: AppCancons | null;
  /** The menu-bar menu, top to bottom (D350). */
  menu: AppMenuEntry[];
  menuBar: AppMenuBar;
  settings: AppSettings;
  sheets: {
    /** The start sheet's content, or null when «Engegar el show» starts at once (no Game anywhere). */
    start: AppStartSheet | null;
    addProjector: AppAddProjectorSheet;
  };
  prompt: AppPrompt | null;
  /** The first time the window closes, a one-time notification (D369 (5)). */
  notices: { firstClose: { title: string; body: string } };
  windows: AppWindow[];
  updates: AppUpdates;
  /** Words every pane shares. */
  common: { open: string; copy: string; qr: string; close: string; cancel: string; save: string; copied: string };
}

// ---- reading lines ------------------------------------------------------------------------------------------------

const INBOUND_TYPES: readonly AppInbound['type'][] = ['spotify', 'hello', 'ui', 'displays', 'audioDevices', 'windowEvent', 'mediaKey', 'cloudKey', 'cmd'];

/** One line from Swift as a message, or null when it isn't one (the supervisor ignores it and logs it). */
export function readAppInbound(line: string): AppInbound | null {
  let value: unknown;
  try {
    value = JSON.parse(line);
  } catch {
    return null;
  }
  if (!value || typeof value !== 'object') return null;
  const m = value as { type?: unknown; id?: unknown; cmd?: unknown };
  if (typeof m.type !== 'string' || !(INBOUND_TYPES as readonly string[]).includes(m.type)) return null;
  if (m.type === 'cmd' && (typeof m.id !== 'string' || !m.cmd || typeof m.cmd !== 'object' || typeof (m.cmd as { cmd?: unknown }).cmd !== 'string')) return null;
  if (m.type === 'spotify') {
    const s = value as SpotifySetupMessage;
    if (!['checkReceiver','automatic','invite','restore','login','prepare','disconnect','test','stop','cancel'].includes(s.action) ||
        [s.secret, s.device, s.revision, s.invitation].some(v => v !== undefined && typeof v !== 'string') ||
        (s.action === 'automatic' ? typeof s.automatic !== 'boolean' : s.automatic !== undefined)) return null;
  }
  if (m.type === 'cloudKey') {
    const key = (value as { key?: unknown }).key;
    if (key !== null && !(key && typeof key === 'object' && (['id', 'secret', 'cloud', 'by'] as const).every((k) => typeof (key as Record<string, unknown>)[k] === 'string'))) return null;
  }
  // The two lists the supervisor keeps as they come: a list of objects, or not a message.
  const list = m.type === 'displays' ? (value as { displays?: unknown }).displays : m.type === 'audioDevices' ? (value as { devices?: unknown }).devices : [];
  if (!Array.isArray(list) || !list.every((x) => x && typeof x === 'object')) return null;
  return value as AppInbound;
}

/** One line to the other side: JSON and a newline. */
export const appLine = (message: AppInbound | AppOutbound): string => `${JSON.stringify(message)}\n`;
