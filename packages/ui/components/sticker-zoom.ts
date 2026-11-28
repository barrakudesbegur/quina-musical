// G4 · the phones' sponsor stickers at one zoom (D309, D336, D343): every sticker drawn at its natural size × the same
// factor, so their sizes stay exactly in proportion, except a very long one, which gets a max width (the user, D343:
// "some logos are very long, they should have a max width"): above it the sticker scales down to fit, its own aspect
// kept, and only those stickers leave the one zoom. A sponsor without a file yet gets its name on a white plate, sized
// as prepare.py sizes a solid 1.6 : 1 box. Pure.
import { targetWidth } from './sticker-sizing.ts';

export interface StickerSize {
  width: number;
  height: number;
}

/**
 * The phone's numbers (D343, board Mobil-Premis-Adhesius-Propostes): `zoom` × the prepared files (a round sticker about
 * 66 px, the design system's 68–70 px phone logo tile); the max width in the prize rows (`rowMaxWidth`, so the prize's
 * text keeps its room on a 390 px phone) and in the flow of «Col·laboren aquesta nit» (`flowMaxWidth`, about half the
 * drawer).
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

/** What a prize shows beside its text (D343 (c)): its sponsor's sticker, its sponsor's name plate while the sponsor has
 * no file, or the gift when no sponsor gave it. */
export function prizeBadge(prize: { sponsor: string | null; logo: string | null }): 'sticker' | 'name' | 'gift' {
  if (!prize.sponsor) return 'gift';
  return prize.logo ? 'sticker' : 'name';
}
