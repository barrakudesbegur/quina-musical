// The deploy's stamps (scripts/assets.ts): each page the cloud serves gets its build in its HTML, and /version.json
// lists them all, so an open page sees a new deploy and moves to it by itself (packages/protocol/site-version.ts; the
// user, 5 Dec 2026: "if we make a hotfix during the event ALL phones must get the update as soon as possible, even if
// the players dont refresh the screen"). And the player's page carries the covers' index: every cover under a name with
// its content's hash (`/assets/covers/12.3f9a1c0b7d22.jxl`, kept a year, immutable), so a cover prepared again is a new
// name the phone has never seen, never a stale copy of the old one. Pure: strings and bytes in, strings out.
import { createHash } from 'node:crypto';
import { BUILD_META, BUILD_META_DEPLOYED_AT, type PageBuild, type SitePage } from '@quina/protocol';
import { COVER_INDEX_ID, type CoverIndex } from '../../../packages/ui/data/cover-index.ts';

/** Each page the cloud serves, and its HTML in the assembled folder. */
export const STAMPED_PAGES: readonly { page: SitePage; html: string }[] = [
  { page: 'player', html: 'index.html' },
  { page: 'projector', html: 'projector/index.html' },
  { page: 'console', html: 'console/index.html' },
  { page: 'admin', html: 'admin/index.html' },
];

/** Where the covers' hashed copies go (under /assets/: static/_headers keeps them a year, immutable). */
export const HASHED_COVERS = '/assets/covers/';

const hex12 = (hash: ReturnType<typeof createHash>): string => hash.digest('hex').slice(0, 12);

/**
 * A page's id: its HTML as built (the player's with its covers' index), so the same code keeps the same id, and any
 * other file it runs by a stable name (the player's service worker: a new worker comes with the page's reload).
 */
export function pageId(html: string, ...files: readonly Uint8Array[]): string {
  const hash = createHash('sha256').update(html);
  for (const file of files) hash.update('\0').update(file);
  return hex12(hash);
}

/** A cover's content key: both its files (each format is shown by some phones). */
export const coverKey = (jxl: Uint8Array, jpg: Uint8Array): string => hex12(createHash('sha256').update(jxl).update('\0').update(jpg));

/** Insert `tag` at the end of the page's <head> (the charset's <meta> stays within the first 1024 bytes). */
function intoHead(html: string, tag: string): string {
  const at = html.search(/<\/head>/i);
  if (at < 0) throw new Error('stamp: the page has no </head>');
  return `${html.slice(0, at)}  ${tag}\n  ${html.slice(at)}`;
}

/** The page with its build's meta (after any earlier stamp is taken out: a page is stamped once per deploy). */
export function stampHtml(html: string, build: PageBuild): string {
  const clean = html.replace(new RegExp(`\\n\\s*<meta name="${BUILD_META}"[^>]*>`, 'g'), '');
  return intoHead(clean, `<meta name="${BUILD_META}" content="${build.id}" ${BUILD_META_DEPLOYED_AT}="${build.deployedAtMs}" />`);
}

/**
 * The player's page with the covers' index as a JSON script (`<` escaped, so no text can close the script), and the
 * covers' sheet asked for as the page opens. A browser that doesn't show JPEG XL skips that and asks for the JPEG with its
 * first cover.
 */
export function withCoverIndex(html: string, index: CoverIndex): string {
  const json = JSON.stringify(index).replace(/</g, '\\u003c');
  const page = intoHead(html, `<script type="application/json" id="${COVER_INDEX_ID}">${json}</script>`);
  return index.sheet ? intoHead(page, `<link rel="preload" as="image" type="image/jxl" href="${HASHED_COVERS}sheet.${index.sheet.key}.jxl" />`) : page;
}
