// A shipped nino sticker (packages/ui/assets/ninos, written by tools/ninos/stickers.ts) made ready to draw inline in a
// card's colour (StandNino): its body's fill becomes `currentColor`, everything else stays exactly as the sticker draws
// it (the white border, the ink outline, the white eyes and props, capita's ink parts). A sticker has one body colour,
// a palette hex; white (#FFFFFF), ink (#17132B) and `none` are its other fills. Its paths live once in <defs> and are
// drawn by <use>: each <use> becomes the path itself, so many ninos on one page never share ids. Pure: StandNino
// fetches the file (the service worker keeps the build's ninos), so a fix to the sticker files lands by itself. A small
// file reaches the page as a data: URL, its attributes in single quotes (Vite inlines assets under 4 KB): either reads.

const WHITE = '#FFFFFF';
const INK = '#17132B';

export interface NinoArt {
  viewBox: string;
  /** width / height of the viewBox. */
  aspect: number;
  /** The <svg>'s content, the body filled with `currentColor`. */
  inner: string;
}

export function ninoArt(svg: string): NinoArt {
  const box = /<svg\b[^>]*\bviewBox=["']([^"']+)["']/.exec(svg)?.[1];
  if (!box) throw new Error('a nino sticker without a viewBox');
  const [, , w, h] = box.split(/[\s,]+/).map(Number);
  const defs = new Map([...svg.matchAll(/<path\b[^>]*\bid=["']([^"']+)["'][^>]*\bd=["']([^"']+)["'][^>]*\/?>/g)].map((m) => [m[1], m[2]] as const));
  const body = (fill: string) => (fill.toUpperCase() === WHITE || fill.toUpperCase() === INK || fill === 'none' ? fill : 'currentColor');
  const inner = svg
    .replace(/^[\s\S]*?<svg\b[^>]*>/, '')
    .replace(/<\/svg>\s*$/, '')
    .replace(/<defs>[\s\S]*?<\/defs>/, '')
    .replace(/<use\b([^>]*?)\bhref=["']#([^"']+)["']([^>]*?)\/?>/g, (_, before: string, id: string, after: string) => {
      const d = defs.get(id);
      if (d === undefined) throw new Error(`a nino sticker's <use> of a missing path: #${id}`);
      return `<path d="${d}"${before.trimEnd() ? ` ${before.trim()}` : ''}${after.trimEnd() ? ` ${after.trim()}` : ''}/>`;
    })
    .replace(/\bfill=["']([^"']+)["']/g, (_, fill: string) => `fill="${body(fill)}"`);
  return { viewBox: box, aspect: w && h ? w / h : 1, inner };
}
