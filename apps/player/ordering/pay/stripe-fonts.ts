// Nunito for Stripe's fields (UX.md § 7.2): the player's own font files, the ones packages/ui/fonts.css loads (the same
// hashed /assets/ names once built), in the weights the card form's look uses (stripe-options.ts: 700 the text, 800 the
// tabs and errors, 900 the labels). Stripe's iframes fetch them from another origin, so the cloud serves them with
// `Access-Control-Allow-Origin: *` (apps/cloud/static/_headers).
import nunito700 from '@fontsource/nunito/files/nunito-latin-700-normal.woff2?url';
import nunito800 from '@fontsource/nunito/files/nunito-latin-800-normal.woff2?url';
import nunito900 from '@fontsource/nunito/files/nunito-latin-900-normal.woff2?url';
import type { FontFile } from './stripe-options.ts';

export const NUNITO_FILES: readonly FontFile[] = [
  { weight: '700', url: nunito700 },
  { weight: '800', url: nunito800 },
  { weight: '900', url: nunito900 },
];
