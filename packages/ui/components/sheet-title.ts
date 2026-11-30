// C3 · Sheet's title on one line (Sheet.svelte): it steps down the type scale, from the sheet's own size
// (--sheet-title-size, 2rem on the phone) to --text-xl, then --text-lg, when it wouldn't fit beside ‹ and ✕ (a 360 px
// phone's «LA TEVA COMANDA» needs --text-lg); a title too long even for that wraps, balanced, at --text-xl, so it stays
// a title rather than shrinking further. Measured once the fonts are in, and again whenever its box or its text changes.

/** The steps, largest first: `data-fit` values sheet.css sizes ('' is the sheet's own size). */
export const TITLE_STEPS = ['', 'xl', 'lg'] as const;
export type TitleStep = (typeof TITLE_STEPS)[number];
/** Where a title that fits on no step wraps. */
export const WRAP_STEP: TitleStep = 'xl';

/** The largest step at which the title's one line fits its width (`overflows(step)`), else WRAP_STEP. Pure. */
export function titleStep(overflows: (step: TitleStep) => boolean): TitleStep {
  return TITLE_STEPS.find((step) => !overflows(step)) ?? WRAP_STEP;
}

/** `{@attach}` for the title: fits it now, when the fonts are in, and on every resize; `text` is read so a new title fits again. */
export function fitSheetTitle(node: HTMLElement, text: string): () => void {
  void text;
  const fit = (): void => {
    const step = titleStep((candidate) => {
      node.dataset['fit'] = candidate;
      node.style.whiteSpace = 'nowrap';
      const over = node.scrollWidth > node.clientWidth + 0.5;
      node.style.whiteSpace = '';
      return over;
    });
    node.dataset['fit'] = step;
  };
  fit();
  let live = true;
  void document.fonts.ready.then(() => {
    if (live) fit();
  });
  let width = node.clientWidth;
  const observer = new ResizeObserver(() => {
    // Its width only: a step changes the height, never the width (the title takes the bar's room).
    if (node.clientWidth === width) return;
    width = node.clientWidth;
    fit();
  });
  observer.observe(node);
  return () => {
    live = false;
    observer.disconnect();
  };
}
