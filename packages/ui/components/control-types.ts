// The controls family's props (components-v2.md § 3, B1–B10, with the 27 Nov comments' rules in comments-27nov.md).
// Like types.ts, they say what a control draws, never a game concept; a control's look comes from its real inputs
// (its value, its validity, `disabled`), never from a `state` prop (D-c). The presets that name the concepts live in
// each app's actions.ts.
import type { IconName, PaletteColor, UiSound } from './types.ts';

/** B1 · Switch. `row`: the label, then the track at the end (the menus); `inline`: the track after the words, in a
 *  line of text; `track`: the track alone, the label its accessible name but not drawn (the Futur tab's, F37). */
export type SwitchLayout = 'row' | 'inline' | 'track';

/** B1 · Switch's size: `m` the menus' (a 50×30 track on the console, 56×32 on the phone); `s` a control's corner (a
 *  40×24 track whatever the surface: the console's chime switch on Parlem, 5 Dec 2026), still a 44 px tap target. */
export type SwitchSize = 'm' | 's';

/** The sounds of turning it on and off; `null` is silent (the phone's «Sons» plays its own). */
export interface SwitchSound {
  readonly on: UiSound;
  readonly off: UiSound;
}

/** B2 · one option of a SegmentedControl. */
export interface SegmentOption<T extends string = string> {
  readonly id: T;
  readonly label: string;
  readonly icon?: IconName | null;
  /** A second line under the label («suggerida»). */
  readonly note?: string | null;
  /**
   * A count after the label on a small filled disc (NumberDisc xs, orange: the bar drawer's «Comandes» and its open
   * orders), with its words for screen readers («2 obertes»: the option is named «Comandes, 2 obertes»); none at 0 or
   * null.
   */
  readonly badge?: { readonly count: number; readonly label: string } | null;
  readonly disabled?: boolean;
}

export type SegmentSize = 'xs' | 's' | 'm' | 'l';

/** B3 · one tab. */
export interface TabSpec<T extends string = string> {
  readonly id: T;
  readonly label: string;
  readonly icon: IconName;
  /** A count after the label («Premis, 3»). */
  readonly badge?: string | number | null;
  /** It can't be chosen now (faded; the arrows skip it). */
  readonly disabled?: boolean;
}

/** B4 · Chip. */
export type ChipColor = Extract<PaletteColor, 'grey' | 'ink' | 'green' | 'red' | 'orange' | 'cyan' | 'purple' | 'gold' | 'live' | 'slate' | 'snow'>;
export type ChipVariant = 'subtle' | 'solid';
export type ChipSize = 's' | 'm';
/** The status dot: green (on), grey (off), the live green with its glow, red (alert). */
export type ChipDot = 'on' | 'off' | 'live' | 'alert';

/** B8 · one IconPicker option: a mark, whether it can be picked, and a tag on it (the owner's name). */
export interface IconPickerOption<T extends string | number = number> {
  readonly value: T;
  /** The option's accessible name («Barret»). */
  readonly label: string;
  readonly disabled?: boolean;
  /** A short tag over the option's foot (the card's owner, #54); it joins the accessible name. */
  readonly tag?: string | null;
}

/** B7 · the keys a NumberPad draws besides the digits. */
export type PadKey = '0' | '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9' | 'back' | 'enter';
