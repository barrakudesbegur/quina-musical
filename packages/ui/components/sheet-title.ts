// C3 · Sheet's title on one line (Sheet.svelte): it steps down the type scale, from the sheet's own size
// (--sheet-title-size, 2rem on the phone) to --text-xl, then --text-lg, when it wouldn't fit beside ‹ and ✕ (a 360 px
// phone's «LA TEVA COMANDA» needs --text-lg); a title too long even for that wraps, balanced, at --text-xl, so it stays
// a title rather than shrinking further. Measured once the fonts are in, and again whenever its box or its text changes.

import { measureNaturalWidth, prepare } from '@chenglou/pretext';

/** The steps, largest first: `data-fit` values sheet.css sizes ('' is the sheet's own size). */
export const TITLE_STEPS = ['', 'xl', 'lg'] as const;
export type TitleStep = (typeof TITLE_STEPS)[number];
/** Where a title that fits on no step wraps. */
export const WRAP_STEP: TitleStep = 'xl';

/** The largest step at which the title's one line fits its width (`overflows(step)`), else WRAP_STEP. Pure. */
export function titleStep(overflows: (step: TitleStep) => boolean): TitleStep {
  return TITLE_STEPS.find((step) => !overflows(step)) ?? WRAP_STEP;
}

const SIZE = { '': '--sheet-title-size', xl: '--text-xl', lg: '--text-lg' } as const;

/** `{@attach}` for the title: fits it now, when the fonts are in, and on every resize; `text` is read so a new title fits again. */
export function fitSheetTitle(node: HTMLElement, text: string): () => void {
  const caps = text.toLocaleUpperCase('ca');
  const fit = (): void => {
    const available = node.clientWidth;
    const style = getComputedStyle(node);
    if (!available || style.flexGrow === '0') return;
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
    const tracking = (parseFloat(style.letterSpacing) || 0) / parseFloat(style.fontSize);
    if (!document.fonts.check(`${style.fontWeight} ${style.fontSize} ${style.fontFamily}`, caps)) return;
    // The title tokens are in rem. Check the three sizes before changing what the reader sees.
    node.dataset['fit'] = titleStep((candidate) => {
      const token = style.getPropertyValue(SIZE[candidate]).trim();
      const size = parseFloat(token) * (token.endsWith('rem') ? rem : 1);
      const font = `${style.fontWeight} ${size}px ${style.fontFamily}`;
      const title = prepare(caps, font, { letterSpacing: tracking * size });
      return measureNaturalWidth(title) > available + 0.5;
    });
  };
  fit();
  document.fonts.addEventListener('loadingdone', fit);
  let width = node.clientWidth;
  let frame = 0;
  const observer = new ResizeObserver(() => {
    // Only the bar's width matters. A size change can reflow the title's height, so write it
    // outside this observer's delivery cycle.
    if (node.clientWidth === width) return;
    width = node.clientWidth;
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(fit);
  });
  observer.observe(node);
  return () => {
    document.fonts.removeEventListener('loadingdone', fit);
    cancelAnimationFrame(frame);
    observer.disconnect();
  };
}
