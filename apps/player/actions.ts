// The player app's controls (components-v2.md § 11.4; D205, D210): each one's look, words and sound in one preset,
// spread into a generic component: `<Button {...PLAYER.addCard} onclick={…} />`. Labels come from strings.ts, never
// typed here. Pure data, tested in apps/show/tests/ui/ds/registry.test.ts.
import type { ButtonColor, ButtonPreset, IconName, ToastPreset } from '../../packages/ui/components/types.ts';
import { SHELL_O as O } from './ordering/strings-shell.ts';
import { S } from './strings.ts';

/** A phone preset: a Button's look, its icon named by its drawing (packages/ui/icons). */
export type PlayerPreset = Omit<ButtonPreset, 'color'> & { readonly color: ButtonColor };

export const PLAYER = {
  /** «+ Cartró» on last year's card's notice (LegacyNotice). */
  addCard: { color: 'orange', size: 'l', icon: 'plus', label: S.addCard },
  /**
   * «+ Cartró» floating at the end of the cards list (D188, D218): a quiet pill, navy on the night sky with the floating
   * shadow, since it claims less attention than the cards (the user's phone test, 27 Nov). The home places it.
   */
  addCardFloating: { color: 'navy', floating: true, size: 's', icon: 'plus', label: S.addCard, sound: 'floating' },
  /**
   * The home's empty state (no cards, 28 Nov; EmptyCards): two floating pills, centred. «Escanejar el QR» is the main
   * one, big and in the add colour; it opens «Afegir cartró» with the camera already over it.
   */
  emptyScan: { color: 'orange', floating: true, size: 'l', icon: 'qr-code', label: S.emptyScan, sound: 'floating' },
  /** …and «Escriure el número», the quiet navy pill (as the floating «+ Cartró»): «Afegir cartró» on its number pad. */
  emptyWrite: { color: 'navy', floating: true, size: 's', icon: 'hash', label: S.emptyWrite, sound: 'floating' },
  /** Historial before its first song, with cards (B3, HistoryEmpty): the big floating pill in its middle, in the add
   *  colour, opening «Afegir cartró». */
  historyAdd: { color: 'orange', floating: true, size: 'l', icon: 'plus', label: S.historyAdd, sound: 'floating' },
  /** The same in Ajustos: the smaller rounded rectangle (D189, D201). */
  addCardSmall: { color: 'orange', size: 's', icon: 'plus', label: S.addCard },
  enableSongNotices: { color: 'navy', size: 'xs', icon: 'bell', label: S.songNoticeEnable },
  /**
   * «Instal·la l'app» (D221; the home's InstallPrompt): shown only while Chrome holds an install prompt. A quiet floating
   * pill, as «+ Cartró» (navy on the night sky), so it never competes with the cards; fully rounded, as every floating
   * button (Q22, the user: "floating buttons have to be fully rounded").
   */
  install: { color: 'navy', floating: true, size: 's', icon: 'phone-arrow-down', label: S.install, sound: 'floating' },
  /** The add-card pad's «Desar»: lit once the number is a card. */
  save: { color: 'green', size: 'm', icon: 'check', label: S.save, sound: 'submit' },
  /** After «Desar» (`pad-saved`, §8 Y3): add another card, in the add colour… */
  addAnother: { color: 'orange', size: 'm', icon: 'plus', label: S.addAnother },
  /** …or finish: the drawers close and the new card shows on the home. */
  padDone: { color: 'green', size: 'm', icon: 'check', label: S.done },
  /** The secondary action under a manually expanded tile, like the home's floating «+ Cartró». */
  editCard: { color: 'navy', floating: true, size: 'xs', icon: 'pencil', label: S.editTitle, sound: 'floating' },
  /** The edit drawer's «Desar»: green, as «Afegir cartró»'s (the user's phone test, 27 Nov). */
  renameSave: { color: 'green', size: 'l', label: S.save, sound: 'submit' },
  /** «Escriure el número» under the camera (D141). */
  typeNumber: { color: 'orange', size: 's', label: S.qrWrite },
  /** «Continuar» when leaving the pad with a number typed (D188). */
  keepEditing: { color: 'green', size: 's', icon: 'pencil', label: S.discardNo },
  /** «Descartar» there: the destructive one, a soft red Button with the bin (C4, D188). */
  discardChanges: { color: 'red', variant: 'soft', size: 's', icon: 'trash', label: S.discardYes },
  close: { color: 'navy', size: 'l', label: S.close },
  ok: { color: 'navy', size: 'l', label: S.ok },
} as const satisfies Record<string, PlayerPreset>;

export type PlayerActionId = keyof typeof PLAYER;

/** An IconButton's preset (A7): its drawing, look and name; a card's own name comes from the call site. */
export interface PlayerIconPreset {
  readonly icon: IconName;
  readonly label?: string;
  readonly variant?: 'framed' | 'bare';
  readonly color?: 'surface' | 'navy' | 'grey' | 'red' | 'gold' | 'snow';
  readonly size?: 's' | 'm';
  /** The paper disc over content (D189): the floating ✕. */
  readonly floating?: boolean;
}

/** The phone's icon-only buttons (IconButton, components-v2.md § 11.4). */
export const PLAYER_ICONS = {
  /** The header's Ajustos: the plain cog on a rounded square (D87). */
  settings: { icon: 'cog', label: S.settings },
  /** A sheet's ‹ and ✕ (R7 places them), navy on the sheet. */
  sheetBack: { icon: 'chevron-left', label: S.back, color: 'navy' },
  sheetClose: { icon: 'close', label: S.close, color: 'navy' },
  /** The Premis drawer's round selector (D244, P1's stepper): ‹ and ›, navy on the sheet; the label names the round. */
  prizesPrev: { icon: 'chevron-left', color: 'navy' },
  prizesNext: { icon: 'chevron-right', color: 'navy' },
  /** A card's edit and remove in Ajustos: bare icons in the row. */
  cardEdit: { icon: 'pencil', variant: 'bare' },
  cardRemove: { icon: 'trash', variant: 'bare' },
  /** In the editor, open the removal confirmation for the saved card. */
  removeCard: { icon: 'trash', color: 'red', label: S.removeCard },
  /** The home's «Instal·la l'app» hidden for good on this phone (Q22): the floating ✕ beside it, the paper disc. */
  installHide: { icon: 'close', label: S.installHide, floating: true },
} as const satisfies Record<string, PlayerIconPreset>;

/** The phone's text links (TextLink, A8): they only open something, never confirm (D188). */
export const PLAYER_LINKS = {
  wipe: { color: 'red', label: S.wipeData },
  seeOwned: { color: 'gold', label: S.seeCard },
  later: { color: 'gold', label: S.songNoticeLater },
} as const satisfies Record<string, { color: 'red' | 'gold'; label: string }>;

/**
 * The home's two corner discs (CornerButton, A5; D401, the user's 27 and 30 Nov): «Info» on the left (the prizes and
 * the schedule, with the alarm clock: the user, 3 Dec, "in info corner button i prefer the clock icon instead of the
 * gift") and «Barra» on the right (ordering, a tall glass with a straw: Q1, Q2).
 */
export const PLAYER_CORNERS = {
  info: { side: 'left', icon: 'alarm-clock', label: O.cornerInfo },
  bar: { side: 'right', icon: 'glass-straw', label: O.cornerBar },
} as const satisfies Record<string, { side: 'left' | 'right'; icon: 'alarm-clock' | 'glass-straw'; label: string }>;

/** A confirmation sheet's two answers: the risky yes in red, or the kind one in orange; the other is the neutral. */
export function confirmColors(danger: boolean): { yes: ButtonColor; no: ButtonColor } {
  return danger ? { yes: 'red', no: 'navy' } : { yes: 'navy', no: 'orange' };
}

/** The toasts (E3, Toast.svelte): a card added is green with its mark (the board's «Cartró #88 afegit»); any other
 *  notice is on paper, navy-edged (#85: the bottom edge in the toast's colour). */
export const PLAYER_TOASTS = {
  card: { color: 'green', variant: 'solid', icon: null },
  info: { color: 'navy', variant: 'paper', icon: null },
} as const satisfies Record<string, ToastPreset>;
