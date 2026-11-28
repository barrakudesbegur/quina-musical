// Fits a line of the stage's text to its box (D344, model/text-fit.ts's rule), measured on the real fonts with a
// canvas, so fitting never lays the page out. The element's CSS gives the range: `--text-fit-max` (its agreed size)
// and `--text-fit-min` (the floor), in px; this sets `--text-fit-scale` (the size over the max, which the CSS's font
// size, stroke and drop are multiplied by) and `data-lines="2"` when it wraps (the CSS balances the two lines).
import { fitText, type MeasureText, type TextFit } from '../model/text-fit.ts';
import { setData, setVar } from './dom.ts';

let context: CanvasRenderingContext2D | null = null;

export class FitLine {
  private text = '';
  private fitted: { key: string; fit: TextFit } | null = null;
  private readonly el: HTMLElement;

  constructor(el: HTMLElement) {
    this.el = el;
    // Fitted while its scene was hidden (no width yet), or the box changed: fit to the width it has now.
    new ResizeObserver(() => this.fit(this.text)).observe(el);
  }

  /** Fit `text` (already in the element) to the element's width. */
  fit(text: string): void {
    this.text = text;
    const style = getComputedStyle(this.el);
    const max = parseFloat(style.getPropertyValue('--text-fit-max'));
    const min = parseFloat(style.getPropertyValue('--text-fit-min'));
    const width = this.el.clientWidth;
    if (!text || !(max > 0) || !(min > 0) || width <= 0) {
      this.apply({ size: max, lines: 1 }, max);
      return;
    }
    const key = `${text}\n${max}\n${min}\n${width}`;
    if (this.fitted?.key !== key) this.fitted = { key, fit: fitText(text, measurer(style, max), width, { max, min }) };
    this.apply(this.fitted.fit, max);
  }

  /** Fit again, after the fonts or the range changed. */
  refit(): void {
    this.fitted = null;
    this.fit(this.text);
  }

  private apply(fit: TextFit, max: number): void {
    setVar(this.el, '--text-fit-scale', max > 0 ? String(fit.size / max) : '1');
    setData(this.el, 'lines', fit.lines === 2 ? '2' : null);
  }
}

/**
 * The element's line width at a size: its text in its own font, case and letter spacing, plus its inline padding (both
 * in em in the stage's CSS, so read as a share of the size the element has now).
 */
function measurer(style: CSSStyleDeclaration, max: number): MeasureText {
  context ??= document.createElement('canvas').getContext('2d');
  const now = parseFloat(style.fontSize) || max;
  const spacing = (parseFloat(style.letterSpacing) || 0) / now;
  const padding = ((parseFloat(style.paddingInlineStart) || 0) + (parseFloat(style.paddingInlineEnd) || 0)) / now;
  const upper = style.textTransform === 'uppercase';
  const lang = document.documentElement.lang || 'ca';
  return (text, size) => {
    if (!context) return 0;
    context.font = `${style.fontStyle} ${style.fontWeight} ${size}px ${style.fontFamily}`;
    context.letterSpacing = `${spacing * size}px`;
    return context.measureText(upper ? text.toLocaleUpperCase(lang) : text).width + padding * size;
  };
}
