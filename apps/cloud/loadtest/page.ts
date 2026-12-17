// What the player's page makes a phone fetch, read from the page itself, so a new build is tested as it is. What it asks
// for and when was seen in a real Chrome on 17 Dec 2026 (a 390 px phone opening /26/17 for the first time):
//   1. the page, its scripts and styles;
//   2. /ordering.json, /version.json, cards.json and card-types.json, the fonts, and the feed's socket;
//   3. the service worker, which fetches every build file again (304s: the year-long cache has them) and the rest;
//   4. in the background, the night's images, at the app's own pace (apps/player/logic/precache.ts): the repertoire's
//      covers, then every sponsor's logo (the plan's, from /media/, each a Worker request).
import { parseCards, type Catalog } from '../../../packages/ui/data/catalog.ts';
import { readCoverIndex, type CoverKeys } from '../../../packages/ui/data/cover-index.ts';

export interface PageFiles {
  /** The scripts and styles the page itself names. */
  first: string[];
  /** What the app asks for as it opens, besides the feed. */
  app: string[];
  /** What the service worker keeps for offline, not fetched yet by then. */
  worker: string[];
  covers: CoverKeys;
  catalog: Catalog;
}

const unique = (items: Iterable<string>): string[] => [...new Set(items)];

/** The files behind a player page. `swText`: /player-sw.js, which lists the build's files it keeps; `cards`: cards.json. Pure. */
export function pageFiles(html: string, swText: string, cards: unknown): PageFiles {
  const first = unique([...html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map((m) => m[1] as string));
  const listed = unique([...swText.matchAll(/\/assets\/[\w.-]+\.\w+/g)].map((m) => m[0]));
  const covers = readCoverIndex(/<script type="application\/json" id="[^"]*">(\{.*?\})<\/script>/s.exec(html)?.[1]);
  if (first.length === 0 || covers === null) throw new Error('the page at /26/<card> is not the built player (no scripts, or no covers index): is this a deployed dist/?');
  return {
    first,
    app: ['/player.webmanifest', '/cards/cards.json', '/cards/card-types.json', '/version.json', '/player-sw.js', '/icons/favicon.svg'],
    worker: listed.filter((path) => !first.includes(path)),
    covers,
    catalog: parseCards(cards),
  };
}
