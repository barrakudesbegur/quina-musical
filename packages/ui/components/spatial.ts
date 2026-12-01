// The arrow keys across a two-dimensional group (modern-web-guidance `spatial-navigation`): the next item in the
// pressed direction from where things are drawn now, never from the DOM's order. A candidate lies in the direction when
// its near edge is at or past the current one's far edge (a pixel's tolerance); among those, the ones that overlap the
// current one across the axis come first, nearest first, then the one nearest the current one's centre; with none
// overlapping, the smallest `gap + 2 × offset`. Nothing there: null (the caller then leaves the key alone). Pure.

export type Direction = 'up' | 'down' | 'left' | 'right';

export interface Box {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

/** The direction an arrow key moves, or null for any other key. */
export function arrowDirection(key: string): Direction | null {
  switch (key) {
    case 'ArrowUp':
      return 'up';
    case 'ArrowDown':
      return 'down';
    case 'ArrowLeft':
      return 'left';
    case 'ArrowRight':
      return 'right';
    default:
      return null;
  }
}

/** How much more an item off the axis weighs than its distance along it, when nothing overlaps. */
const OFF_AXIS_WEIGHT = 2;

/** The candidate to move to from `current` in `direction`, or null when none lies that way. */
export function spatialTarget<T>(current: Box, candidates: readonly { readonly item: T; readonly box: Box }[], direction: Direction, tolerance = 1): T | null {
  const horizontal = direction === 'left' || direction === 'right';
  const ahead = (b: Box): boolean => {
    switch (direction) {
      case 'right':
        return b.left >= current.right - tolerance;
      case 'left':
        return b.right <= current.left + tolerance;
      case 'down':
        return b.top >= current.bottom - tolerance;
      case 'up':
        return b.bottom <= current.top + tolerance;
      default:
        return direction satisfies never;
    }
  };
  const gap = (b: Box): number => {
    switch (direction) {
      case 'right':
        return b.left - current.right;
      case 'left':
        return current.left - b.right;
      case 'down':
        return b.top - current.bottom;
      case 'up':
        return current.top - b.bottom;
      default:
        return direction satisfies never;
    }
  };
  const centre = (low: number, high: number): number => (low + high) / 2;
  const offset = (b: Box): number =>
    horizontal ? Math.abs(centre(b.top, b.bottom) - centre(current.top, current.bottom)) : Math.abs(centre(b.left, b.right) - centre(current.left, current.right));
  const overlaps = (b: Box): boolean =>
    horizontal ? b.top < current.bottom - tolerance && b.bottom > current.top + tolerance : b.left < current.right - tolerance && b.right > current.left + tolerance;

  const inDirection = candidates.filter((candidate) => candidate.box !== current && ahead(candidate.box));
  const aligned = inDirection.filter((candidate) => overlaps(candidate.box));
  if (aligned.length > 0) {
    return aligned.toSorted((a, b) => gap(a.box) - gap(b.box) || offset(a.box) - offset(b.box))[0]?.item ?? null;
  }
  const score = (b: Box): number => gap(b) + OFF_AXIS_WEIGHT * offset(b);
  return inDirection.toSorted((a, b) => score(a.box) - score(b.box))[0]?.item ?? null;
}
