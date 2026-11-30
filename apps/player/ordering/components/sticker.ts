// Which file a sticker shows: comandes's illustration (resolveIllustration's match, or the one an order line kept), or
// the neutral placeholder, which the app draws itself (comandes domain.md › Catalog, rule 5). The placeholder is
// comandes's design/illustrations/placeholder.svg (6ece395), kept here so the phone never asks for it.
import type { Illustration, ResolvedIllustration } from '../../../../packages/comandes/index.ts';

export const PLACEHOLDER_STICKER = new URL('../assets/sticker-placeholder.svg', import.meta.url).href;

/** The file for a resolved illustration (or a line's kept one, or none). */
export function stickerSrc(illustration: ResolvedIllustration<Illustration> | Illustration | null | undefined): string {
  if (illustration === null || illustration === undefined) return PLACEHOLDER_STICKER;
  if ('url' in illustration) return illustration.url;
  return illustration.level === 'placeholder' ? PLACEHOLDER_STICKER : illustration.illustration.url;
}

/** A hand-placed tilt for a sticker in a list, −4° … 4°, the same for the same id. */
export function stickerTilt(id: string): number {
  let hash = 0;
  for (const char of id) hash = (hash * 31 + (char.codePointAt(0) ?? 0)) % 9973;
  return (hash % 9) - 4;
}
