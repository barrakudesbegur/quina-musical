// The covers' sheet (24 Dec 2026, the user: the covers "shold have very low quality at first and then load higher quality
// later"): every cover of the repertoire at 40 px in one small image, the phones' first picture of each
// (packages/ui/data/cover-index.ts, cover-source.ts › coverSquare). 135 covers are about 26 KB as JPEG XL and 43 KB as
// JPEG, one or two real covers' weight. In rows, by song id: it says nothing of the Queue. Drawn here from bitmaps (sips
// writes them, scripts/assets.ts), so the deploy needs no more tools than the covers do. Pure: bytes in, bytes out.

/** Each cover's side (px), the covers in a row, and the two files' settings (sips' JPEG quality, cjxl's distance): soft on
 * purpose, it shows for a moment, enlarged. */
export const COVER_SHEET = Object.freeze({ px: 40, cols: 12, jpegQuality: 30, jxlDistance: 6, jxlEffort: 9 });

export interface Bitmap {
  width: number;
  height: number;
  /** RGB, three bytes a pixel, the top row first. */
  rgb: Uint8Array;
}

/** A 24 or 32-bit uncompressed BMP, as sips writes them. */
export function readBmp(file: Uint8Array): Bitmap {
  const view = new DataView(file.buffer, file.byteOffset, file.byteLength);
  if (file[0] !== 0x42 || file[1] !== 0x4d) throw new Error('not a BMP');
  const [start, width, tall, bits] = [view.getUint32(10, true), view.getInt32(18, true), view.getInt32(22, true), view.getUint16(28, true)];
  if (bits !== 24 && bits !== 32) throw new Error(`a ${String(bits)}-bit BMP`);
  const [height, step, stride] = [Math.abs(tall), bits / 8, Math.ceil((width * bits) / 32) * 4];
  const rgb = new Uint8Array(width * height * 3);
  for (let y = 0; y < height; y++) {
    const row = start + (tall < 0 ? y : height - 1 - y) * stride; // a positive height is bottom row first
    for (let x = 0; x < width; x++) for (let c = 0; c < 3; c++) rgb[(y * width + x) * 3 + c] = file[row + x * step + (2 - c)] as number;
  }
  return { width, height, rgb };
}

/** A 24-bit BMP, bottom row first. */
export function writeBmp({ width, height, rgb }: Bitmap): Uint8Array {
  const stride = Math.ceil((width * 3) / 4) * 4;
  const file = new Uint8Array(54 + stride * height);
  const view = new DataView(file.buffer);
  file.set([0x42, 0x4d]);
  view.setUint32(2, file.length, true);
  view.setUint32(10, 54, true);
  view.setUint32(14, 40, true);
  view.setInt32(18, width, true);
  view.setInt32(22, height, true);
  view.setUint16(26, 1, true);
  view.setUint16(28, 24, true);
  view.setUint32(34, stride * height, true);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) for (let c = 0; c < 3; c++) file[54 + (height - 1 - y) * stride + x * 3 + (2 - c)] = rgb[(y * width + x) * 3 + c] as number;
  return file;
}

/** The covers in rows of `cols`, each its middle square (as `object-fit: cover` shows it) averaged down to `px`. */
export function drawSheet(covers: readonly Bitmap[], { px, cols }: { px: number; cols: number } = COVER_SHEET): Bitmap {
  const sheet: Bitmap = { width: cols * px, height: Math.ceil(covers.length / cols) * px, rgb: new Uint8Array(0) };
  sheet.rgb = new Uint8Array(sheet.width * sheet.height * 3);
  covers.forEach((cover, place) => {
    const side = Math.min(cover.width, cover.height);
    const scale = side / px;
    const [left, top] = [(cover.width - side) / 2, (cover.height - side) / 2];
    const [toX, toY] = [(place % cols) * px, Math.floor(place / cols) * px];
    for (let y = 0; y < px; y++) {
      const [y0, y1] = [Math.floor(top + y * scale), Math.max(Math.floor(top + y * scale) + 1, Math.floor(top + (y + 1) * scale))];
      for (let x = 0; x < px; x++) {
        const [x0, x1] = [Math.floor(left + x * scale), Math.max(Math.floor(left + x * scale) + 1, Math.floor(left + (x + 1) * scale))];
        for (let c = 0; c < 3; c++) {
          let sum = 0;
          for (let v = y0; v < y1; v++) for (let u = x0; u < x1; u++) sum += cover.rgb[(v * cover.width + u) * 3 + c] as number;
          sheet.rgb[((toY + y) * sheet.width + toX + x) * 3 + c] = Math.round(sum / ((y1 - y0) * (x1 - x0)));
        }
      }
    }
  });
  return sheet;
}
