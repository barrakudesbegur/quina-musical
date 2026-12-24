// The night's images in the background (the user, 4 Dec 2026; apps/player/logic/precache.ts, sw/routing.ts,
// device/precache.ts): which a phone keeps (its own cards' covers, then the round's, the others and the plan's logos, in
// the format the browser shows; on the cloud by their content's hash, the user, 5 Dec 2026) and how fast (17 Dec 2026:
// its own at once, the rest a trickle, through a page put away, a lost network and data saver), which requests the worker
// answers from its media cache (only names that change with their content), and that the media cache outlives a new build.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseCards } from '../../../../../packages/ui/data/catalog.ts';
import { coverSheet, coverSquare } from '../../../../../packages/ui/data/cover-source.ts';
import { readCoverIndex } from '../../../../../packages/ui/data/cover-index.ts';
import { nightImages, trickle, TRICKLE, type NightImageList, type TricklePort } from '../../../../player/logic/precache.ts';
import { isNightMedia, isOldCache, MEDIA_CACHE, routeOf } from '../../../../player/sw/routing.ts';

const ORIGIN = 'https://quina.barrakudesbegur.org';
const lines = (from: number) => [0, 1, 2].map((l) => [0, 1, 2, 3].map((i) => ({ id: from + l * 4 + i, title: 't', artist: 'a' })));
const CATALOG = parseCards([
  { id: 1, type: 'normal', sides: [{ side: 1, lines: lines(1) }] },
  { id: 2, type: 'normal', sides: [{ side: 1, lines: lines(13) }] },
]);
const LOGO = '/media/0123456789abcdef0123456789abcdef.png';
const PLAN = { sponsors: [{ id: 'a', name: 'A', logo: LOGO }, { id: 'b', name: 'B', logo: null }] };

const keyOf = (id: number) => id.toString(16).padStart(12, '0');
/** The cloud's covers: every song but 24 has a cover (24's has none in the index). */
const KEYED = { base: '/covers/', jxl: true, keyed: { base: '/assets/covers/', keys: new Map(Array.from({ length: 23 }, (_, i) => [i + 1, keyOf(i + 1)] as const)) } };

const cover = (id: number, ext = 'jpg') => `/assets/covers/${String(id)}.${keyOf(id)}.${ext}`;

test("the phone's own cards' covers, then the round's, the others and the logos, in the format this browser shows", () => {
  const jpeg = nightImages({ catalog: CATALOG, plan: PLAN, ownCards: [2], roundSongs: [5, 6, 13], covers: KEYED, jxl: false });
  assert.deepEqual(jpeg.own, [13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23].map((id) => cover(id)), "card 2's songs; 24 has no cover in the index");
  assert.deepEqual(jpeg.rest.slice(0, 4), [cover(5), cover(6), cover(1), cover(2)], "the round's first (13 is the phone's own), then by id");
  assert.equal(jpeg.rest.at(-1), LOGO, 'the logos last, the PNG where JPEG XL isn’t shown');
  assert.equal(new Set([...jpeg.own, ...jpeg.rest]).size, 23 + 1, 'each once');
  const jxl = nightImages({ catalog: CATALOG, plan: PLAN, ownCards: [], roundSongs: [], covers: KEYED, jxl: true });
  assert.deepEqual([jxl.own.length, jxl.rest[0], jxl.rest.at(-1)], [0, cover(1, 'jxl'), '/media/0123456789abcdef0123456789abcdef.jxl']);
  assert.equal(nightImages({ catalog: CATALOG, plan: null, ownCards: [], roundSongs: [], covers: KEYED, jxl: false }).rest.length, 23, 'no plan yet: the covers');
});

/** A phone on a clock of its own: what it fetched and when, until `untilMs`. */
async function phone(o: { list: () => NightImageList | null; untilMs: number; kept?: string[]; random?: () => number; down?: (nowMs: number) => boolean; gone?: string; saving?: (nowMs: number) => boolean }) {
  const end = new AbortController();
  let nowMs = 0;
  const got: { url: string; atMs: number }[] = [];
  const port: TricklePort = {
    wanted: () => (clock.nowMs = nowMs, o.list()),
    kept: async () => o.kept ?? [],
    keep: async (url) => {
      nowMs += 100;
      if (o.down?.(nowMs)) return 'failed';
      got.push({ url, atMs: nowMs });
      return url === o.gone ? 'gone' : 'kept';
    },
    savingData: () => o.saving?.(nowMs) ?? false,
    now: () => nowMs,
    random: o.random ?? (() => 0.5),
    sleep: async (ms) => {
      nowMs += ms;
      if (nowMs >= o.untilMs) end.abort();
    },
  };
  await trickle(port, end.signal);
  return got;
}
const clock = { nowMs: 0 };
const names = (n: number, from = 0) => Array.from({ length: n }, (_, i) => `i${String(from + i)}`);
/** 2026's: a card's 24 covers, and some 190 images more. */
const NIGHT: NightImageList = { own: names(24), rest: names(190, 24) };

test("its own covers come at once; the rest from a start of its own, one image every couple of seconds, each once", async () => {
  const got = await phone({ list: () => NIGHT, untilMs: 20 * 60_000 });
  assert.deepEqual(got.map((g) => g.url), [...NIGHT.own, ...NIGHT.rest]);
  assert.ok((got[23]?.atMs ?? Infinity) < 5_000, 'its own, one after another');
  const rest = got.slice(24);
  assert.ok((rest[0]?.atMs ?? 0) >= TRICKLE.startWithinMs * 0.5);
  for (const [i, g] of rest.entries()) if (i > 0) assert.ok(g.atMs - (rest[i - 1]?.atMs ?? 0) >= TRICKLE.gapMs[0]);
  assert.ok((got.at(-1)?.atMs ?? Infinity) < 10 * 60_000, 'all here within ten minutes');
});

test('400 phones opening together: never more than a few of the trickle in the same instant', async () => {
  let seed = 7;
  const random = () => ((seed = (seed * 48_271) % 2_147_483_647) / 2_147_483_647);
  const perSecond = new Map<number, number>();
  for (let i = 0; i < 400; i++) {
    for (const { atMs } of (await phone({ list: () => ({ own: [], rest: NIGHT.rest }), untilMs: 15 * 60_000, random })).values()) {
      const second = Math.floor(atMs / 1_000);
      perSecond.set(second, (perSecond.get(second) ?? 0) + 1);
    }
  }
  const most = Math.max(...perSecond.values());
  assert.ok(most < 210, `${String(most)} images in the busiest second (400 phones, one every 2.6 s: about 155)`);
});

test('a card added later: its covers come next, before the rest goes on', async () => {
  const added = names(12, 100);
  const got = await phone({ list: () => (clock.nowMs < 120_000 ? NIGHT : { own: [...NIGHT.own, ...added], rest: NIGHT.rest.filter((u) => !added.includes(u)) }), untilMs: 20 * 60_000 });
  const first = got.findIndex((g) => g.url === 'i100');
  assert.ok((got[first]?.atMs ?? Infinity) < 125_000);
  assert.deepEqual(got.slice(first, first + 12).map((g) => g.url), added);
});

test('a page opened again goes on from what it has, soon', async () => {
  const got = await phone({ list: () => NIGHT, kept: names(100), untilMs: 15 * 60_000 });
  assert.equal(got[0]?.url, 'i100');
  assert.ok((got[0]?.atMs ?? Infinity) <= TRICKLE.resumeWithinMs + TRICKLE.gapMs[0] + 100);
  assert.equal(got.length, 114);
});

test('offline for a while: it waits, loses nothing and goes on; an image that is gone is not asked for again', async () => {
  const got = await phone({ list: () => NIGHT, down: (t) => t > 60_000 && t < 240_000, gone: 'i30', untilMs: 25 * 60_000 });
  assert.equal(got.some((g) => g.atMs > 60_000 && g.atMs < 240_000), false);
  assert.deepEqual(got.map((g) => g.url).sort(), [...NIGHT.own, ...NIGHT.rest].sort());
});

test('nothing while the phone saves data or the cards have not loaded; then it goes on', async () => {
  const saving = await phone({ list: () => NIGHT, saving: (t) => t < 300_000, untilMs: 20 * 60_000 });
  assert.ok((saving[0]?.atMs ?? 0) >= 300_000);
  assert.equal(saving.length, 214);
  const loading = await phone({ list: () => (clock.nowMs < 30_000 ? null : NIGHT), untilMs: 20 * 60_000 });
  assert.ok((loading[0]?.atMs ?? 0) >= 30_000);
});

test('the worker answers only the night images from its media cache: content-keyed covers and uploads, never audio', () => {
  const get = (path: string) => ({ url: `${ORIGIN}${path}`, method: 'GET', mode: 'no-cors' });
  const twelve = `/assets/covers/12.${keyOf(12)}`;
  for (const path of [`${twelve}.jpg`, `${twelve}.jxl`, `/media/${'a'.repeat(32)}.png`, `/media/${'0'.repeat(32)}.jxl`]) assert.equal(routeOf(get(path), ORIGIN), 'media', path);
  // A cover's plain name keeps its address across a new preparation: never kept by the worker (the HTTP cache revalidates it).
  for (const path of ['/covers/12.jpg', '/covers/12.jxl', '/media/12.mp3', '/media/song.png', '/covers/12.webp', '/covers/x.jpg', '/assets/covers/12.jpg', `/assets/covers/12.${keyOf(12)}.webp`]) {
    assert.notEqual(routeOf(get(path), ORIGIN), 'media', path);
  }
  assert.equal(routeOf({ ...get(`${twelve}.jpg`), method: 'POST' }, ORIGIN), null);
  assert.equal(routeOf(get(`${twelve}.jpg`), 'https://other.example'), null, 'another origin');
  assert.equal(isNightMedia('/media/12.mp3'), false);
});

test('the media cache outlives a new build', () => {
  assert.equal(isOldCache(MEDIA_CACHE, 'quina-player-abc'), false);
  assert.equal(isOldCache('quina-player-old', 'quina-player-abc'), true);
});

// ---- the covers' sheet (24 Dec 2026): every cover tiny in one image ----------------------------------------------------
const SHEET_KEY = 'abcdefabcdef';
const INDEX = JSON.stringify({ base: '/assets/covers/', keys: { '1': keyOf(1), '2': 'broken', '10': keyOf(10), '3': keyOf(3) }, sheet: { key: SHEET_KEY, cols: 2, px: 40 } });

test("the covers' sheet comes first, in the browser's format, and the worker keeps it", () => {
  const keyed = readCoverIndex(INDEX);
  assert.ok(keyed);
  const files = { jpg: `/assets/covers/sheet.${SHEET_KEY}.jpg`, jxl: `/assets/covers/sheet.${SHEET_KEY}.jxl` };
  assert.deepEqual(coverSheet({ base: '/covers/', jxl: true, keyed }), files);
  const of = (jxl: boolean) => nightImages({ catalog: CATALOG, plan: null, ownCards: [], roundSongs: [], covers: { base: '/covers/', jxl: true, keyed }, jxl }).own;
  assert.deepEqual([of(true), of(false)], [[files.jxl], [files.jpg]]);
  for (const file of Object.values(files)) assert.equal(isNightMedia(file), true);
  assert.equal(isNightMedia('/assets/covers/sheet.jpg'), false);
});

test("a song's square: its place by id among the index's songs, inside its outermost pixel, whatever the box's size", () => {
  const keyed = readCoverIndex(INDEX);
  const source = { base: '/covers/', jxl: false, keyed };
  /** Where the square's first shown pixel and the box's side land, in the sheet's px, worked out as CSS does. */
  const shownAt = (id: number, box = 120) => {
    const [, x, y, w, h] = /^url\("[^"]+"\) ([\d.]+)% ([\d.]+)% \/ ([\d.]+)% ([\d.]+)% no-repeat$/.exec(coverSquare(id, source) ?? '') ?? [];
    const [width, height] = [(Number(w) / 100) * box, (Number(h) / 100) * box];
    const scale = width / 80; // two covers of 40 px
    return [(-(box - width) * Number(x)) / 100 / scale, (-(box - height) * Number(y)) / 100 / scale, box / scale].map((n) => Math.round(n * 100) / 100);
  };
  // Songs 1, 2, 3, 10: a cover with a broken key still has its square's place.
  assert.deepEqual(shownAt(1), [1, 1, 38]);
  assert.deepEqual(shownAt(2), [41, 1, 38]);
  assert.deepEqual(shownAt(3, 62), [1, 41, 38]);
  assert.deepEqual(shownAt(10), [41, 41, 38]);
  assert.equal(coverSquare(4, source), null, 'a song without a cover');
  assert.match(coverSquare(1, { ...source, jxl: true, typedSets: false }) ?? '', /^url\("[^"]+\.jpg"\) /, 'a browser that drops a typed image-set gets the JPEG');
  assert.match(coverSquare(1, { ...source, jxl: true }) ?? '', /^image-set\(url\("[^"]+\.jxl"\) type\("image\/jxl"\), url\("[^"]+\.jpg"\) type\("image\/jpeg"\)\) /);
  for (const none of [{ base: '/covers/', jxl: false }, KEYED]) assert.equal(coverSquare(1, none), null, 'no sheet: the relay, or an older page');
  assert.equal(readCoverIndex(INDEX.replace(SHEET_KEY, 'x'))?.sheet, null);
});
