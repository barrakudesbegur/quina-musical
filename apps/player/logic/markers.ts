// Where a song row's card icons sit (Historial; board Mobil-B-J2): packed zig-zag at the row's right edge, so several
// cards take little width. One is centred, two side by side, three a triangle, four a rhombus, five three below and
// two above, and so on. Pure: positions in px for icons of `size`.

export interface MarkerSpot {
  left: number;
  top: number;
}

export interface MarkerLayout {
  width: number;
  height: number;
  spots: MarkerSpot[];
}

export function markerLayout(count: number, size = 28, dx = 25, dy = 20, height = 50): MarkerLayout {
  if (count <= 0) return { width: 0, height, spots: [] };
  let pos: [number, number][];
  if (count <= 2) {
    pos = Array.from({ length: count }, (_, i) => [(i - (count - 1) / 2) * dx, 0]);
  } else {
    const base = Math.ceil(count / 2);
    const top = count - base;
    const shift = top === base ? -dx / 2 : 0;
    pos = [
      ...Array.from({ length: base }, (_, i): [number, number] => [(i - (base - 1) / 2) * dx, dy / 2]),
      ...Array.from({ length: top }, (_, i): [number, number] => [(i - (top - 1) / 2) * dx + shift, -dy / 2]),
    ];
  }
  const xs = pos.map(([x]) => x);
  const min = Math.min(...xs);
  const width = Math.max(...xs) - min + size;
  return { width, height, spots: pos.map(([x, y]) => ({ left: x - min, top: height / 2 + y - size / 2 })) };
}

/** One shared arrangement for the strip and song rows. The narrow strip stacks
 * a pair. With many matches, keep space for the song even on a 320 px phone. */
export function songMarkers(count: number, strip: boolean): MarkerLayout & { size: number } {
  if (count === 2 && strip) {
    return { width: 28, height: 50, size: 28, spots: [{ left: 0, top: 0 }, { left: 0, top: 22 }] };
  }
  if (count <= 8) return { ...markerLayout(count), size: 28 };
  const rows = count > 14 ? 3 : 2;
  const columns = Math.ceil(count / rows);
  const size = rows === 3 ? 17 : 22;
  const dx = Math.min(size - 2, (120 - size) / (columns - 1));
  const width = (columns - 1) * dx + size;
  const spots = Array.from({ length: count }, (_, i) => {
    const row = Math.floor(i / columns);
    const length = Math.min(columns, count - row * columns);
    return { left: (i % columns + (columns - length) / 2) * dx, top: (50 - size) * row / (rows - 1) };
  });
  return { width, height: 50, size, spots };
}
