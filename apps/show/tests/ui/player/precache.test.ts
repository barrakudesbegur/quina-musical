// The night's images in the background (the user, 4 Dec 2026; apps/player/logic/precache.ts, sw/routing.ts,
// sw/player-sw.ts): which URLs the page sends (every cover, its own cards' first, then the plan's logos, in the format
// the browser shows; on the cloud by their content's hash, the user, 5 Dec 2026), which requests the worker answers
// from its media cache (only names that change with their content), what a precache message may name, and that the
// media cache outlives a new build.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseCards } from '../../../../../packages/ui/data/catalog.ts';
import { nightMediaUrls } from '../../../../player/logic/precache.ts';
import { isNightMedia, isOldCache, MEDIA_CACHE, MEDIA_MAX_URLS, PRECACHE_MESSAGE, precacheUrls, routeOf } from '../../../../player/sw/routing.ts';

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

test("every cover, the phone's own cards' first, then the plan's logos, in the format this browser shows", () => {
  const jpeg = nightMediaUrls({ catalog: CATALOG, plan: PLAN, ownCards: [2], covers: KEYED, jxl: false });
  assert.equal(jpeg.length, 23 + 1, 'a song with no cover in the index is left out');
  assert.deepEqual(jpeg.slice(0, 2), [`/assets/covers/13.${keyOf(13)}.jpg`, `/assets/covers/14.${keyOf(14)}.jpg`], "card 2's songs first");
  assert.equal(jpeg[11], `/assets/covers/1.${keyOf(1)}.jpg`, 'then the rest by id');
  assert.equal(jpeg.at(-1), LOGO, 'the PNG where JPEG XL isn’t shown');
  const jxl = nightMediaUrls({ catalog: CATALOG, plan: PLAN, ownCards: [], covers: KEYED, jxl: true });
  assert.deepEqual([jxl[0], jxl.at(-1)], [`/assets/covers/1.${keyOf(1)}.jxl`, '/media/0123456789abcdef0123456789abcdef.jxl']);
  assert.equal(nightMediaUrls({ catalog: CATALOG, plan: null, ownCards: [], covers: KEYED, jxl: false }).length, 23, 'no plan yet: the covers');
  // The laptop's relay: the plain names (it has no worker to keep them, but the list is the same shape).
  const plain = nightMediaUrls({ catalog: CATALOG, plan: null, ownCards: [], covers: { base: '/covers/', jxl: false }, jxl: false });
  assert.equal(plain[0], '/covers/1.jpg');
});

test('the worker answers only the night images from its media cache: content-keyed covers and uploads, never audio', () => {
  const get = (path: string) => ({ url: `${ORIGIN}${path}`, method: 'GET', mode: 'no-cors' });
  const cover = `/assets/covers/12.${keyOf(12)}`;
  for (const path of [`${cover}.jpg`, `${cover}.jxl`, `/media/${'a'.repeat(32)}.png`, `/media/${'0'.repeat(32)}.jxl`]) assert.equal(routeOf(get(path), ORIGIN), 'media', path);
  // A cover's plain name keeps its address across a new preparation: never kept by the worker (the HTTP cache revalidates it).
  for (const path of ['/covers/12.jpg', '/covers/12.jxl', '/media/12.mp3', '/media/song.png', '/covers/12.webp', '/covers/x.jpg', '/assets/covers/12.jpg', `/assets/covers/12.${keyOf(12)}.webp`]) {
    assert.notEqual(routeOf(get(path), ORIGIN), 'media', path);
  }
  assert.equal(routeOf({ ...get(`${cover}.jpg`), method: 'POST' }, ORIGIN), null);
  assert.equal(routeOf(get(`${cover}.jpg`), 'https://other.example'), null, 'another origin');
  assert.equal(isNightMedia('/media/12.mp3'), false);
});

test('a precache message names same-origin night images only, at most MEDIA_MAX_URLS', () => {
  const cover = `/assets/covers/1.${keyOf(1)}.jpg`;
  assert.deepEqual(precacheUrls({ type: PRECACHE_MESSAGE, urls: [cover, '/covers/1.jpg', '/api/plan', `https://evil.example${cover}`, 7] }), [cover]);
  assert.equal(precacheUrls({ type: 'other', urls: [] }), null);
  assert.equal(precacheUrls('hello'), null);
  const many = Array.from({ length: MEDIA_MAX_URLS + 5 }, (_, i) => `/assets/covers/${String(i)}.${keyOf(i)}.jpg`);
  assert.equal(precacheUrls({ type: PRECACHE_MESSAGE, urls: many })?.length, MEDIA_MAX_URLS);
});

test('the media cache outlives a new build', () => {
  assert.equal(isOldCache(MEDIA_CACHE, 'quina-player-abc'), false);
  assert.equal(isOldCache('quina-player-old', 'quina-player-abc'), true);
});
