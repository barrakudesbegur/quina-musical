// G4 · the phones' sponsor stickers at one zoom (D309, D336, D343): every sticker drawn at its natural size × the same
// factor, so their sizes stay exactly in proportion, except a very long one, which gets a max width (the user, D343:
// "some logos are very long, they should have a max width"): above it the sticker scales down to fit, its own aspect
// kept, and only those stickers leave the one zoom. A sponsor without a file yet gets its name on a white plate, sized
// as prepare.py sizes a solid 1.6 : 1 box. The phone's zoom is a fixed number, so it works in the prepared files' units:
// the upload may shrink every file by one common factor (tools/edition logos.ts, 0.6 for 2026), and a file's natural
// size ÷ the files' scale (logo-sticker.ts uploadScale) is its prepared size whatever that factor was. Pure.
import { targetWidth } from './sticker-sizing.ts';

export interface StickerSize {
  width: number;
  height: number;
}

/**
 * The phone's numbers (D343, board Mobil-Premis-Adhesius-Propostes): `zoom` × the prepared files' size (a round sticker
 * about 66 px, the design system's 68–70 px phone logo tile; a name plate about 78 × 49); the max width in the prize
 * rows (`rowMaxWidth`, so the prize's text keeps its room on a 390 px phone) and in the flow of «Col·laboren aquesta
 * nit» (`flowMaxWidth`, about half the drawer).
 */
export const PHONE_STICKERS = Object.freeze({ zoom: 0.145, rowMaxWidth: 112, flowMaxWidth: 176 });

/** A sticker's size on screen: its natural size × `zoom`, or, when that is wider than `maxWidth`, scaled to it. */
export function fitSticker(natural: StickerSize, zoom: number, maxWidth = Infinity): StickerSize {
  const width = natural.width * zoom;
  const height = natural.height * zoom;
  return width > maxWidth ? { width: maxWidth, height: (height * maxWidth) / width } : { width, height };
}

/** A name plate's natural size (at the prepared files' scale): a solid box 1.6 wide to 1 high, sized by the formula. */
export function namePlateSize(aspect = 1.6): StickerSize {
  const width = targetWidth(aspect, 1, 1);
  return { width, height: width / aspect };
}

/**
 * A sponsor's size on the phone, at most `maxWidth` wide: its file in the prepared files' units (its natural size ÷
 * `scale`, the files' uploadScale) × the phone's zoom, or, without a file, its name plate × the zoom. So the sizes are
 * the same whatever factor the files were uploaded at.
 */
export function phoneStickerSize(file: StickerSize | null, scale: number, maxWidth: number): StickerSize {
  const { zoom } = PHONE_STICKERS;
  return file ? fitSticker(file, zoom / scale, maxWidth) : fitSticker(namePlateSize(), zoom, maxWidth);
}

/** What a prize shows beside its text (D343 (c)): the club's own sticker when Barrakudes gives it (the user, 4 and 5 Dec
 * 2026: brand.ts BARRAKUDES_STICKER), else its sponsor's sticker, or its sponsor's name plate while the sponsor has no
 * file. */
export function prizeBadge(prize: { club: boolean; logo: string | null }): 'club' | 'sticker' | 'name' {
  if (prize.club) return 'club';
  return prize.logo ? 'sticker' : 'name';
}
