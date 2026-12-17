// What the player's page makes a phone fetch, read from the page itself, so a new build is tested as it is. What it asks
// for and when was seen in a real Chrome on 17 Dec 2026 (a 390 px phone opening /26/17 for the first time):
//   1. the page, its scripts and styles;
//   2. /ordering.json, /version.json, cards.json and card-types.json, the fonts, and the feed's socket;
//   3. the service worker, which fetches every build file again (304s: the year-long cache has them) and the rest;
//   4. once idle and the plan has come (about 5 s in), the night's images one after another: the repertoire's covers,
//      then every sponsor's logo (the plan's, from /media/, each a Worker request).
import type { PublicPlan } from '@quina/protocol';

export interface PageFiles {
  /** The scripts and styles the page itself names. */
  first: string[];
  /** What the app asks for as it opens, besides the feed. */
  app: string[];
  /** What the service worker keeps for offline, not fetched yet by then. */
  worker: string[];
  covers: { jxl: string[]; jpg: string[] };
}

const unique = (items: Iterable<string>): string[] => [...new Set(items)];

/** The files behind a player page. `swText`: /player-sw.js, which lists the build's files it keeps. Pure. */
export function pageFiles(html: string, swText: string): PageFiles {
  const first = unique([...html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map((m) => m[1] as string));
  const listed = unique([...swText.matchAll(/\/assets\/[\w.-]+\.\w+/g)].map((m) => m[0]));
  const index = /<script type="application\/json" id="[^"]*">(\{.*?\})<\/script>/s.exec(html)?.[1];
  const covers = index === undefined ? null : (JSON.parse(index) as { base: string; keys: Record<string, string> });
  const names = Object.entries(covers?.keys ?? {}).map(([id, key]) => `${covers?.base ?? ''}${id}.${key}`);
  if (first.length === 0 || names.length === 0) throw new Error('the page at /26/<card> is not the built player (no scripts, or no covers index): is this a deployed dist/?');
  return {
    first,
    app: ['/player.webmanifest', '/cards/cards.json', '/cards/card-types.json', '/version.json', '/player-sw.js', '/icons/favicon.svg'],
    worker: listed.filter((path) => !first.includes(path)),
    covers: { jxl: names.map((n) => `${n}.jxl`), jpg: names.map((n) => `${n}.jpg`) },
  };
}

/** The sponsors' logos in the format this phone shows, as the app lists them (apps/player/logic/precache.ts). Pure. */
export const logoPaths = (plan: Pick<PublicPlan, 'sponsors'> | null, jxl: boolean): string[] =>
  unique((plan?.sponsors ?? []).flatMap((s) => (s.logo ? [jxl ? s.logo.replace(/\.(png|jpg)$/, '.jxl') : s.logo] : [])));
