// G4 · a sponsor's name plate, its text as large as the plate allows (a sponsor without a sticker file yet: «1701»,
// «S&S», «LocadeAmor»). It wraps only at spaces, never inside a word, and the font shrinks until the longest word fits
// the plate's width and the lines its height, down to `min` px (12 CSS px on the phones, the size a plate's name still
// reads at). If even that is too wide, the plate widens to fit the word rather than cut it. Fitted once the plate has
// a size and the fonts are in, and again whenever the plate's size changes.

/** The largest font size in [min, max] (to 0.5 px) at which `fits` is true; `min` when none is. Pure. */
export function largestFit(min: number, max: number, fits: (size: number) => boolean): number {
  if (max <= min || fits(max)) return Math.max(min, max);
  let lo = min;
  let hi = max;
  while (hi - lo > 0.5) {
    const mid = (lo + hi) / 2;
    if (fits(mid)) lo = mid;
    else hi = mid;
  }
  return lo;
}

/** Fit `text` (the plate's only child) into `plate`. */
export function fitPlate(plate: HTMLElement, text: HTMLElement, min = 12): void {
  const style = getComputedStyle(plate);
  const width = plate.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
  const height = plate.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom);
  if (!(width > 0) || !(height > 0)) return;
  text.style.webkitLineClamp = 'unset';
  const fits = (size: number) => {
    text.style.fontSize = `${size}px`;
    return text.scrollWidth <= width + 0.5 && text.scrollHeight <= height + 0.5;
  };
  const size = largestFit(min, height / 1.05, fits);
  text.style.fontSize = `${size}px`;
  // At the floor a word may still be wider than the plate: the plate widens to it.
  if (text.scrollWidth > width + 0.5) plate.style.minWidth = `${Math.ceil(text.scrollWidth + plate.clientWidth - width)}px`;
  text.style.webkitLineClamp = '';
}

/** Keep `plate`'s text fitted: now (once the fonts are in) and on every resize. Returns the stop. */
export function keepFitted(plate: HTMLElement, text: HTMLElement, min = 12): () => void {
  if (typeof ResizeObserver !== 'function') return () => {};
  let width = 0;
  let height = 0;
  const observer = new ResizeObserver(([entry]) => {
    const box = entry?.contentRect;
    if (!box || !box.width || (box.width === width && box.height === height)) return;
    width = box.width;
    height = box.height;
    void (document.fonts?.ready ?? Promise.resolve()).then(() => fitPlate(plate, text, min));
  });
  observer.observe(plate);
  return () => observer.disconnect();
}
