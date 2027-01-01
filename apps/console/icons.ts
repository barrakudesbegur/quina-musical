// The console's icon names, over the one registry of line icons (packages/ui/icons/line.ts, H1). The registry names
// each icon after its drawing; the console keeps its own names (the concept that shows it), mapped here, so its
// components and the board generator keep working. Every icon sits next to a text label, or carries one.
import { LINE_ICONS, partClass, pathOf, type IconPart, type IconPath, type LineIconName } from '../../packages/ui/icons/line.ts';

export { partClass, pathOf, type IconPart, type IconPath };

/** Console name → the registry's drawing. */
export const CONSOLE_ICONS = {
  next: 'skip',
  play: 'play',
  /** «Anunci» (5 Dec 2026): the bell Parlem rings with its chime switch on, on the switch and on the button. */
  announce: 'bell',
  /** Parlem (Hold): a microphone. */
  hold: 'mic',
  /** Aguanta (Stay): a raised hand. */
  stay: 'hand',
  /** Suspens: a drum with its sticks. */
  suspense: 'drum',
  heartbeat: 'pulse',
  back: 'undo',
  /** Comprovar: the verification rosette. */
  claim: 'rosette',
  /** Efectes: a speaker. */
  sound: 'speaker',
  fanfare: 'trophy',
  /** Auto-advance off: the arrows struck through. */
  autoOff: 'cycle-off',
  menu: 'menu',
  close: 'close',
  backspace: 'backspace',
  check: 'check',
  cross: 'close',
  /** «Seguides»: reveal in a row. */
  seguides: 'fast-forward',
  /** «Revisió manual». */
  search: 'magnifier',
  /** «Descarta el cartró». */
  trash: 'trash',
  eye: 'eye',
  eyeOff: 'eye-off',
  lock: 'lock',
  auto: 'cycle',
  /** Ritme. */
  gauge: 'gauge',
  /** Futur. */
  crystal: 'crystal-ball',
  /** Estat. */
  chart: 'chart',
  /** Cerca › Cartró. */
  grid: 'grid',
  enter: 'enter',
  /** Premis. */
  gift: 'gift',
  /** The round's expected end. */
  flag: 'flag',
  /** Schedule recovery. */
  timer: 'stopwatch',
  reload: 'reload',
  /** «Des del principi». */
  restart: 'restart',
  minus: 'minus',
  plus: 'plus',
  sun: 'sun',
  moon: 'moon',
  music: 'music',
  alert: 'warning',
  disconnected: 'wifi-off',
  power: 'power',
  shuffle: 'shuffle',
  pause: 'pause',
  star: 'star',
  clock: 'clock',
  /** The menu's groups: this device, the connections, plan B resume, the cheat sheet. */
  device: 'tablet',
  wifi: 'wifi',
  lifebuoy: 'lifebuoy',
  keyboard: 'keyboard',
  chevron: 'chevron-right',
  /** The Desgraciat round: a card still standing, and one that sat down. */
  standing: 'figure-standing',
  seated: 'figure-seated',
  /** «Editar» and «Al revés» (the finale's Dempeus tab). */
  edit: 'pencil',
  swap: 'swap',
  remote: 'wii-remote',
  /** «Final a l'escenari» (#92: a line icon like the others). */
  podium: 'podium',
  /** «Llançament» (D138): two swords crossed (U170 option A, D245). */
  throw: 'crossed-swords',
  /** «Tempesta» (D151): a cloud raining corn kernels (U170 option A, D245). */
  storm: 'cloud-corn',
  /** The menu's «Sons automàtics» (D237): the sounds the show plays by itself. */
  autoSounds: 'cycle',
  /** «Prova de so» (D229). */
  soundTest: 'speaker-loud',
  /** «Cartrons venuts» (D234). */
  cards: 'ticket',
  /** «Avís als mòbils» (the phones' «Avís», 5 Dec 2026). */
  notice: 'info-circle',
  /** «Proves» (test runs only): the set has no wrench or flask; the cog. */
  tests: 'cog',
} as const satisfies Record<string, LineIconName>;

export type IconName = keyof typeof CONSOLE_ICONS;

/** The console's icons by its own names: the registry's paths (what the board generator draws). */
export const ICONS = Object.fromEntries(Object.entries(CONSOLE_ICONS).map(([k, v]) => [k, LINE_ICONS[v]])) as {
  readonly [K in IconName]: (typeof LINE_ICONS)[(typeof CONSOLE_ICONS)[K]];
};
