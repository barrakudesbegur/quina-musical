// B2 · SegmentedControl's thumb slide (ANIMATIONS.md › segment-slide) as a FLIP: the thumb is laid out at once under the
// chosen option (anchor positioning) and slides there from where it showed by `translate` and `scale` alone, which the
// compositor runs, instead of transitioning its insets (a layout of the whole surface every frame: 4 Dec, the Info
// drawer's tabs). Its scale's origin is its left edge. Pure.

/** A box along the track: its left edge and its width, px. */
export interface Span {
  left: number;
  width: number;
}

/** The first number of a computed `translate` or `scale` (`none`: `none`'s own value). */
function first(value: string, none: number): number {
  const n = Number.parseFloat(value);
  return value.trim() === 'none' || !Number.isFinite(n) ? none : n;
}

/** Where the thumb shows now: its laid-out box moved by its computed `translate` (px) and `scale` (a slide under way). */
export function shownSpan(laid: Span, translate: string, scale: string): Span {
  return { left: laid.left + first(translate, 0), width: laid.width * first(scale, 1) };
}

/** The slide's first keyframe, to play into the thumb's new box `to` from the box it showed in; null if it doesn't move. */
export function slideFrom(from: Span, to: Span): { translate: string; scale: string } | null {
  if (!(to.width > 0) || !(from.width > 0)) return null;
  const dx = from.left - to.left;
  const sx = from.width / to.width;
  if (Math.abs(dx) < 0.5 && Math.abs(sx - 1) < 0.002) return null;
  return { translate: `${String(dx)}px 0px`, scale: `${String(sx)} 1` };
}

/** A CSS time (`280ms`, `0.28s`) in ms; 0 for anything else. */
export function msOf(time: string): number {
  const t = time.trim();
  const n = Number.parseFloat(t);
  if (!Number.isFinite(n) || n <= 0) return 0;
  if (t.endsWith('ms')) return n;
  return t.endsWith('s') ? n * 1000 : 0;
}
