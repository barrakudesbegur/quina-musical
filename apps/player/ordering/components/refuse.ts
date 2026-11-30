// `refused-tap` for the ordering controls the touch delegate can't refuse by itself (U185; ANIMATIONS.md › Ordering):
// «Afegeix» before every group has its pick, and a «+» or «Tria» that can't add (a card «Durant la quina»). The control
// shakes once (the player's `[data-anim='refused-tap']`, moving only where motion is allowed), the refused thud plays
// and Android buzzes the error pattern. The delegate already does it for a control its rules mark (`refuse: true`);
// this only adds the error buzz there.
import { touchPress } from '../../../../packages/ui/sounds/touch.ts';
import { haptic } from '../haptics.ts';

/** How long the hook stays on (longer than its 280 ms), as the delegate's. */
const HOLD_MS = 400;

/** Shake `el` and play the thud and the buzz. */
export function refuse(el: Element): void {
  const anim = el.getAttribute('data-anim');
  if (anim === null || anim === 'refused-tap') {
    el.removeAttribute('data-anim');
    requestAnimationFrame(() => {
      el.setAttribute('data-anim', 'refused-tap');
      setTimeout(() => {
        if (el.getAttribute('data-anim') === 'refused-tap') el.removeAttribute('data-anim');
      }, HOLD_MS);
    });
  }
  touchPress('refused');
  haptic('refused');
}

/** A tap the delegate already refused (a stepper's + at its top): only the error buzz is ours. */
export function refusedBuzz(): void {
  haptic('refused');
}
