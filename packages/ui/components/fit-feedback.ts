// Short, floating messages should hug the longest line even when they wrap. Balance inside the
// available width, keeping the browser's own text, live region and line breaks intact.
import { measureLineStats, prepare, type LineStats, type PreparedText } from '@chenglou/pretext';

/** Narrowest whole-pixel width that keeps the original number of lines. Allow for fractional glyph
 *  widths being rounded differently by the canvas and the browser's text layout. */
export function compactWidth(limit: number, measure: (width: number) => LineStats): number {
  const max = Math.max(1, Math.floor(limit));
  const { lineCount, maxLineWidth } = measure(max);
  if (lineCount <= 1) return Math.min(max, Math.ceil(maxLineWidth) + 1);
  let lo = 1, hi = max;
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2);
    if (measure(mid).lineCount > lineCount) lo = mid + 1;
    else hi = mid;
  }
  return Math.min(max, hi + 1);
}

const px = (value: string): number => parseFloat(value) || 0;

/** One measurement per message and font, then just line layout on scroll and resize. Never cache
 *  a fallback font's metrics while the real typeface is loading. */
function message(text: string) {
  let lastFont = '', lastSpacing = 0, prepared: PreparedText | undefined;
  return (style: CSSStyleDeclaration) => {
    const font = [style.fontStyle, style.fontWeight, style.fontSize, style.fontFamily].join(' ');
    const letterSpacing = px(style.letterSpacing);
    if (!prepared || font !== lastFont || letterSpacing !== lastSpacing) {
      if (!document.fonts.check(font, text)) return null;
      prepared = prepare(text, font, { letterSpacing });
      lastFont = font;
      lastSpacing = letterSpacing;
    }
    const source = prepared;
    return (width: number) => measureLineStats(source, width);
  };
}

type Bounds = Pick<DOMRect, 'left' | 'right' | 'top' | 'bottom'>;

/** A scrollable sheet can clip the hint well before the viewport edge. */
function boundsOf(owner: HTMLElement): Bounds {
  const box = { left: 0, top: 0, right: document.documentElement.clientWidth, bottom: innerHeight };
  for (let parent = owner.parentElement; parent; parent = parent.parentElement) {
    const style = getComputedStyle(parent);
    if (style.overflowX === 'visible' && style.overflowY === 'visible') continue;
    const rect = parent.getBoundingClientRect();
    if (style.overflowX !== 'visible') {
      box.left = Math.max(box.left, rect.left);
      box.right = Math.min(box.right, rect.right);
    }
    if (style.overflowY !== 'visible') {
      box.top = Math.max(box.top, rect.top);
      box.bottom = Math.min(box.bottom, rect.bottom);
    }
  }
  return box;
}

export function hintPosition(button: Bounds, box: Bounds, width: number, height: number, gap: number) {
  const center = (button.left + button.right) / 2;
  const x = Math.max(box.left + gap + width / 2, Math.min(center, box.right - gap - width / 2));
  const above = button.top - box.top;
  const below = box.bottom - button.bottom;
  return { offset: x - center, below: above < height + gap && below > above };
}

/** For an absolutely positioned, plain-text status. A hold hint follows its button inside scroll
 *  containers. A centred notice remains in the slot chosen by the app. */
export function fitFeedback(node: HTMLElement, text: string, hold = false): (() => void) | undefined {
  const owner = node.parentElement;
  if (!owner || !text) return;
  const read = message(text);
  const fit = () => {
    const anchor = owner.getBoundingClientRect();
    if (!anchor.width) return;
    const style = getComputedStyle(node);
    const measure = read(style);
    if (!measure) return;
    const em = px(style.fontSize);
    const sides = px(style.paddingLeft) + px(style.paddingRight) + px(style.borderLeftWidth) + px(style.borderRightWidth);
    const box = boundsOf(owner);
    const gap = px(getComputedStyle(document.documentElement).fontSize) / 2;
    const max = hold ? Math.min(18 * em, Math.max(anchor.width, 10.5 * em)) : Math.min(anchor.width * 0.94, 28 * em);
    const content = compactWidth(Math.min(max, box.right - box.left - 2 * gap) - sides, measure);
    const width = content + sides;
    if (hold) {
      const height = px(style.lineHeight) * measure(content).lineCount
        + px(style.paddingTop) + px(style.paddingBottom) + px(style.borderTopWidth) + px(style.borderBottomWidth);
      const position = hintPosition(anchor, box, width, height, gap);
      node.style.setProperty('--hint-offset', position.offset + 'px');
      node.toggleAttribute('data-below', position.below);
    }
    node.style.width = width + 'px';
  };
  const observer = new ResizeObserver(fit);
  observer.observe(owner);
  if (hold) document.addEventListener('scroll', fit, true);
  document.fonts.addEventListener('loadingdone', fit);
  fit();
  return () => {
    observer.disconnect();
    if (hold) document.removeEventListener('scroll', fit, true);
    document.fonts.removeEventListener('loadingdone', fit);
    node.style.removeProperty('width');
    node.style.removeProperty('--hint-offset');
    node.removeAttribute('data-below');
  };
}

/** The toast's flex layout reserves space for the optional mark, close button and padding. Fit
 *  the text and detail together inside that space, each measured in its own font. */
export function fitToast(body: HTMLElement, text: string, detail: string | null): () => void {
  const messages = detail ? [message(text), message(detail)] : [message(text)];
  const fit = () => {
    body.style.removeProperty('max-width');
    const limit = body.clientWidth;
    if (!limit) return;
    const widths = messages.map((read, i) => {
      const line = body.children[i];
      if (!line) return limit;
      const style = getComputedStyle(line);
      // A single line already fits by construction. Ignore sub-pixel differences between
      // canvas and clientWidth that could otherwise turn that line into two.
      const measure = read(style);
      if (!measure) return limit;
      if (line.clientHeight <= px(style.lineHeight) + 1) return Math.ceil(measure(Infinity).maxLineWidth) + 1;
      return compactWidth(limit, measure);
    });
    const widest = Math.max(...widths);
    if (widest < limit) body.style.maxWidth = widest + 'px';
  };
  fit();
  window.addEventListener('resize', fit);
  document.fonts.addEventListener('loadingdone', fit);
  return () => {
    window.removeEventListener('resize', fit);
    document.fonts.removeEventListener('loadingdone', fit);
    body.style.removeProperty('max-width');
  };
}
