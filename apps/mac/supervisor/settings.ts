// Each laptop's own settings (plan §1.4), in `<home>/settings.json`: the screens and their delays, the output device,
// «Sense tauleta», opening the screens at the start, opening the app at login, the relay's port, «Preparació»'s ticks
// (F1) until the show stops, and where «Cançons» finds the hooks worktree (D623). The test mode is not kept: it's off at every launch (D356). A missing file
// gives the defaults; an unreadable one is moved aside and settings.json.bak (the file before the last save) loads instead
// (kept-file.ts, D631); every value read is checked.
import path from 'node:path';
import { APP_CHECKLIST, type AppAudioTransport, type AppChecklistId } from '@quina/protocol';
import { readKept, writeKept, type Log } from './kept-file.ts';

export interface ScreenSetting {
  /** Its number, also in its address (`/projector/?screen=N`); never reused while the screen exists. */
  n: number;
  name: string;
  where: 'local' | 'online';
  /** For a local screen: its display (CGDirectDisplayID), or null for the first display that isn't built in. */
  displayId: number | null;
  /** A preset's id (data/projectors.json), or null: «A mà» with `lagMs`. */
  preset: string | null;
  /** The projector's own lag when «A mà», in ms. */
  lagMs: number;
  /** The distance from the speakers, in metres (12 m ≈ 35 ms by default, D349). */
  distanceM: number;
}

export interface Settings {
  v: 1;
  repertoire: string;
  screens: ScreenSetting[];
  /** The output device chosen in So, or null: the system's default. The name is what finds it (CoreAudio and the show
   * process both list it by name); `uid` is the show process's id for it when last seen (its `--sink`); the name and
   * kind say what went missing (E7). */
  output: { uid: string; name: string; transport: AppAudioTransport } | null;
  /** «Sense tauleta»: the start also opens this laptop's Console, and the preflight runs --laptop-only. */
  laptopOnly: boolean;
  openScreensAtStart: boolean;
  openAtLogin: boolean;
  /** The relay's port (5174; another one so a verify run never collides). */
  port: number;
  /** «Preparació»'s checks ticked by hand (F1), in APP_CHECKLIST's order: kept across launches and the show's restarts,
   * all unticked when the show stops, so the next night starts with them to do. */
  checklist: AppChecklistId[];
  /** «Cançons» (D623): the checkout whose `.claude/worktrees/hooks` holds the hooks server, or null for the developer's
   * usual place (hooks-server.ts defaultCheckout), and the server's port. Only in the file: no control sets them. */
  hooks: { checkout: string | null; port: number };
}

export const DEFAULT_PORT = 5174;
export const DEFAULT_DISTANCE_M = 12;
/** The hooks server's port: the one the developer reviews the hooks on (docs/HANDOFF.md, the worktree `hooks`). */
export const DEFAULT_HOOKS_PORT = 5180;

export function defaultSettings(repertoire: string): Settings {
  return {
    v: 1,
    repertoire,
    screens: [{ n: 1, name: 'Projector 1', where: 'local', displayId: null, preset: null, lagMs: 0, distanceM: DEFAULT_DISTANCE_M }],
    output: null,
    laptopOnly: false,
    openScreensAtStart: true,
    openAtLogin: true,
    port: DEFAULT_PORT,
    checklist: [],
    hooks: { checkout: null, port: DEFAULT_HOOKS_PORT },
  };
}

const isInt = (v: unknown, min: number, max: number): v is number => Number.isInteger(v) && (v as number) >= min && (v as number) <= max;
const TRANSPORTS: readonly AppAudioTransport[] = ['builtin', 'usb', 'hdmi', 'displayport', 'thunderbolt', 'pci', 'firewire', 'bluetooth', 'airplay', 'virtual', 'aggregate', 'unknown'];

function readScreen(value: unknown): ScreenSetting | null {
  if (!value || typeof value !== 'object') return null;
  const s = value as Record<string, unknown>;
  if (!isInt(s.n, 1, 99) || typeof s.name !== 'string' || !s.name.trim()) return null;
  return {
    n: s.n,
    name: s.name.trim(),
    where: s.where === 'online' ? 'online' : 'local',
    displayId: isInt(s.displayId, 0, 2 ** 32) ? s.displayId : null,
    preset: typeof s.preset === 'string' && s.preset ? s.preset : null,
    lagMs: isInt(s.lagMs, -1000, 2000) ? s.lagMs : 0,
    distanceM: isInt(s.distanceM, 0, 200) ? s.distanceM : DEFAULT_DISTANCE_M,
  };
}

/** The settings file read and checked: whatever is missing or wrong takes its default. */
export function parseSettings(json: unknown, repertoire: string): Settings {
  const d = defaultSettings(repertoire);
  if (!json || typeof json !== 'object') return d;
  const s = json as Record<string, unknown>;
  const screens = Array.isArray(s.screens) ? s.screens.map(readScreen).filter((x): x is ScreenSetting => x !== null) : [];
  const unique = screens.filter((x, i) => screens.findIndex((y) => y.n === x.n) === i);
  const o = s.output as Record<string, unknown> | null | undefined;
  const h = s.hooks as Record<string, unknown> | null | undefined;
  return {
    v: 1,
    repertoire: typeof s.repertoire === 'string' && /^[\w.-]+$/.test(s.repertoire) ? s.repertoire : d.repertoire,
    screens: unique.length ? unique : d.screens,
    output: o && typeof o.uid === 'string' && typeof o.name === 'string'
      ? { uid: o.uid, name: o.name, transport: TRANSPORTS.includes(o.transport as AppAudioTransport) ? (o.transport as AppAudioTransport) : 'unknown' }
      : null,
    laptopOnly: typeof s.laptopOnly === 'boolean' ? s.laptopOnly : d.laptopOnly,
    openScreensAtStart: typeof s.openScreensAtStart === 'boolean' ? s.openScreensAtStart : d.openScreensAtStart,
    openAtLogin: typeof s.openAtLogin === 'boolean' ? s.openAtLogin : d.openAtLogin,
    port: isInt(s.port, 1024, 65535) ? s.port : d.port,
    checklist: Array.isArray(s.checklist) ? APP_CHECKLIST.filter((id) => (s.checklist as unknown[]).includes(id)) : d.checklist,
    hooks: {
      checkout: typeof h?.checkout === 'string' && path.isAbsolute(h.checkout) ? path.normalize(h.checkout) : d.hooks.checkout,
      port: isInt(h?.port, 1024, 65535) ? h.port : d.hooks.port,
    },
  };
}

export const settingsFile = (home: string): string => path.join(home, 'settings.json');

const isObject = (json: unknown): boolean => Boolean(json) && typeof json === 'object' && !Array.isArray(json);

export function loadSettings(home: string, repertoire: string, log?: Log): Settings {
  const json = readKept(settingsFile(home), isObject, log);
  return json === undefined ? defaultSettings(repertoire) : parseSettings(json, repertoire);
}

/** Written atomically (a temp file, then a rename), private to this user; the file before it kept as settings.json.bak. */
export function saveSettings(home: string, settings: Settings, log?: Log): void {
  writeKept(settingsFile(home), `${JSON.stringify(settings, null, 2)}\n`, isObject, { mode: 0o600, ...(log ? { log } : {}) });
}

// ---- the Screens list's changes (D349) -------------------------------------------------------------------------

/** A new screen: the next number, online (a local one picks its display afterwards). */
export function addScreen(s: Settings): Settings {
  const n = Math.max(0, ...s.screens.map((x) => x.n)) + 1;
  return { ...s, screens: [...s.screens, { n, name: `Projector ${n}`, where: 'online', displayId: null, preset: null, lagMs: 0, distanceM: DEFAULT_DISTANCE_M }] };
}

/** Never the last screen. */
export function removeScreen(s: Settings, n: number): Settings | null {
  if (s.screens.length < 2 || !s.screens.some((x) => x.n === n)) return null;
  return { ...s, screens: s.screens.filter((x) => x.n !== n) };
}

/** A «Preparació» check ticked or unticked: the list stays in APP_CHECKLIST's order, each check once. */
export function tickChecklist(s: Settings, item: AppChecklistId, done: boolean): Settings {
  return { ...s, checklist: APP_CHECKLIST.filter((id) => (id === item ? done : s.checklist.includes(id))) };
}

export function changeScreen(s: Settings, n: number, change: Partial<Omit<ScreenSetting, 'n'>>): Settings | null {
  const screen = s.screens.find((x) => x.n === n);
  if (!screen) return null;
  const next = readScreen({ ...screen, ...change, n });
  return next ? { ...s, screens: s.screens.map((x) => (x.n === n ? next : x)) } : null;
}
