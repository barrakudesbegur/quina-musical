// Map the expanded card back to its tile with compositor transforms. Children of a
// transformed parent only need the remaining correction in that parent's coordinates.
export interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface Fit {
  x: number;
  y: number;
  sx: number;
  sy: number;
}

export function fitCard(from: Box, to: Box, parent?: { from: Box; to: Box }): Fit | null {
  if (from.width <= 0 || from.height <= 0 || to.width <= 0 || to.height <= 0) return null;
  const sx = parent ? parent.to.width / parent.from.width : 1;
  const sy = parent ? parent.to.height / parent.from.height : 1;
  if (!(sx > 0 && sy > 0 && Number.isFinite(sx + sy))) return null;
  return {
    x: (to.left - (parent?.to.left ?? 0)) / sx - (from.left - (parent?.from.left ?? 0)),
    y: (to.top - (parent?.to.top ?? 0)) / sy - (from.top - (parent?.from.top ?? 0)),
    sx: to.width / from.width / sx,
    sy: to.height / from.height / sy,
  };
}
