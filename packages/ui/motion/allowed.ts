// Whether an element may move (ANIMATIONS.md › Principles 5, D209), the script's side of the CSS rule every component
// follows: moving animations only under `prefers-reduced-motion: no-preference`, and only inside a console's or the
// projector's density or a phone page that allows motion (`data-motion='full'`, which the player sets from the media
// query and Data Saver). Colour and opacity fades run either way.

/** The roots inside which motion may run (the CSS's `:where(…)` before every moving rule). */
export const MOTION_ROOTS = "[data-density='console'], [data-density='projector'], [data-motion='full']";

/** A motion token's value as `el` sees it (an easing or a length the tokens define), or `fallback` when it's unset: the
 *  scripted animations (WAAPI) take the same curves as the CSS ones. */
export function motionToken(el: Element, name: string, fallback: string): string {
  const value = getComputedStyle(el).getPropertyValue(name).trim();
  return value === '' ? fallback : value;
}

/** The CSS's condition for `el`: the user allows motion and `el` sits inside a root that does. */
export function motionAllowed(el: Element): boolean {
  if (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches) return false;
  return el.closest(MOTION_ROOTS) !== null;
}
