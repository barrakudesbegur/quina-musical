// Which touch sound each of the phone's controls makes (temp/design-canvas/ds/ui-sounds.md § 5; ANIMATIONS.md
// `press`, `pad-keys`, `icon-pick`, `corner-press`, `tab-switch`, `refused-tap`). The first rule an element matches
// wins, so the specific ones come first; any other button is a small one. The generic components (packages/ui/components)
// carry their own `data-touch` (their `sound` prop, by kind: Button's is 'big'), which wins over these rules. The drawers' own sounds play from
// Drawer.svelte (closing) and PlayerApp.open (opening); the Sons switch plays its own (PlayerApp.toggleSounds).
import type { TouchWiring } from '../../../packages/ui/sounds/delegate.ts';

export const PLAYER_TOUCH: TouchWiring = {
  rules: [
    { selector: '.menu__switch', cls: () => null },
    { selector: '.numpad__key--delete', cls: 'backspace', refuse: true },
    { selector: '.numpad__key', cls: 'digit', refuse: true },
    { selector: '.number-pad__save', cls: 'submit', refuse: true },
    { selector: '.rename button[type="submit"]', cls: 'submit' },
    { selector: '.icon-picker__option', cls: 'iconPick', refuse: true },
    { selector: '.corner-button', cls: 'corner' },
    // Ordering's controls (UX.md § 11.1): a stepper's − and + the keypad's digit, a choice chip or a radio card a tab.
    { selector: '.quantity-stepper__button', cls: 'digit', refuse: true },
    { selector: '.choice-chips__chip', cls: 'tab', refuse: true },
    { selector: '.radio-card', cls: 'tab', refuse: true },
    { selector: '.ara__add-button', cls: 'floating' },
    { selector: 'button, [role="button"]', cls: 'small' },
  ],
  // The body scrolls or drags, the sheet's fixed back, close and footer controls don't. On the home screen
  // a gesture on a card or history row can scroll vertically or swipe between views.
  scrollers: ':is(.drawer--info, .drawer--bar, .drawer--taula, .drawer--ajustos, .drawer--any-passat) > .sheet__body, .cards, .tiles, .song-list, .view-switch, .sponsor-loop, .sponsor-sticker',
  deferTouchPress: true,
  // An icon another card has is a label over a disabled radio: the label itself isn't disabled.
  unusable: ':disabled, [aria-disabled="true"], [data-disabled]',
  // A short vibration with each press (R4), where the phone can.
  haptics: true,
  // Typing a card's name (or any text field) with the phone's keyboard plays the keypad's sounds.
  typing: true,
};
