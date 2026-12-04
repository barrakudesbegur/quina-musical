// The night's images in the background (the user, 4 Dec 2026; apps/player/logic/precache.ts, sw/routing.ts,
// sw/player-sw.ts): which URLs the page sends (every cover, its own cards' first, then the plan's logos, in the format
// the browser shows), which requests the worker answers from its media cache, what a precache message may name, when a
// kept image is checked again, and that the media cache outlives a new build.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseCards } from '../../../../../packages/ui/data/catalog.ts';
import { nightMediaUrls } from '../../../../player/logic/precache.ts';
import { isNightMedia, isOldCache, MEDIA_CACHE, MEDIA_MAX_URLS, MEDIA_REFRESH_MS, mediaStale, PRECACHE_MESSAGE, precacheUrls, routeOf } from '../../../../player/sw/routing.ts';

const ORIGIN = 'https://quina.barrakudesbegur.org';
const lines = (from: number) => [0, 1, 2].map((l) => [0, 1, 2, 3].map((i) => ({ id: from + l * 4 + i, title: 't', artist: 'a' })));
const CATALOG = parseCards([
  { id: 1, type: 'normal', sides: [{ side: 1, lines: lines(1) }] },
  { id: 2, type: 'normal', sides: [{ side: 1, lines: lines(13) }] },
]);
const LOGO = '/media/0123456789abcdef0123456789abcdef.png';
const PLAN = { sponsors: [{ id: 'a', name: 'A', logo: LOGO }, { id: 'b', name: 'B', logo: null }] };

test("every cover, the phone's own cards' first, then the plan's logos, in the format this browser shows", () => {
  const jpeg = nightMediaUrls({ catalog: CATALOG, plan: PLAN, ownCards: [2], coverBase: '/covers/', jxl: false });
  assert.equal(jpeg.length, 24 + 1);
  assert.deepEqual(jpeg.slice(0, 2), ['/covers/13.jpg', '/covers/14.jpg'], "card 2's songs first");
  assert.equal(jpeg[12], '/covers/1.jpg', 'then the rest by id');
  assert.equal(jpeg.at(-1), LOGO, 'the PNG where JPEG XL isn’t shown');
  const jxl = nightMediaUrls({ catalog: CATALOG, plan: PLAN, ownCards: [], coverBase: '/covers/', jxl: true });
  assert.deepEqual([jxl[0], jxl.at(-1)], ['/covers/1.jxl', '/media/0123456789abcdef0123456789abcdef.jxl']);
  assert.equal(nightMediaUrls({ catalog: CATALOG, plan: null, ownCards: [], coverBase: '/covers/', jxl: false }).length, 24, 'no plan yet: the covers');
});

test('the worker answers only the night images from its media cache: covers and content-keyed uploads, never audio', () => {
  const get = (path: string) => ({ url: `${ORIGIN}${path}`, method: 'GET', mode: 'no-cors' });
  for (const path of ['/covers/12.jpg', '/covers/12.jxl', `/media/${'a'.repeat(32)}.png`, `/media/${'0'.repeat(32)}.jxl`]) assert.equal(routeOf(get(path), ORIGIN), 'media', path);
  for (const path of ['/media/12.mp3', '/media/song.png', '/covers/12.webp', '/covers/x.jpg']) assert.notEqual(routeOf(get(path), ORIGIN), 'media', path);
  assert.equal(routeOf({ ...get('/covers/1.jpg'), method: 'POST' }, ORIGIN), null);
  assert.equal(routeOf(get('/covers/1.jpg'), 'https://other.example'), null, 'another origin');
  assert.equal(isNightMedia('/media/12.mp3'), false);
});

test('a precache message names same-origin night images only, at most MEDIA_MAX_URLS', () => {
  assert.deepEqual(precacheUrls({ type: PRECACHE_MESSAGE, urls: ['/covers/1.jpg', '/api/plan', 'https://evil.example/covers/1.jpg', 7] }), ['/covers/1.jpg']);
  assert.equal(precacheUrls({ type: 'other', urls: [] }), null);
  assert.equal(precacheUrls('hello'), null);
  const many = Array.from({ length: MEDIA_MAX_URLS + 5 }, (_, i) => `/covers/${String(i)}.jpg`);
  assert.equal(precacheUrls({ type: PRECACHE_MESSAGE, urls: many })?.length, MEDIA_MAX_URLS);
});

test('a kept image is checked again after MEDIA_REFRESH_MS; the media cache outlives a new build', () => {
  const now = Date.parse('2026-12-27T20:00:00Z');
  assert.equal(mediaStale(new Date(now - 60_000).toUTCString(), now), false);
  assert.equal(mediaStale(new Date(now - MEDIA_REFRESH_MS).toUTCString(), now), true);
  assert.equal(mediaStale(null, now), true);
  assert.equal(isOldCache(MEDIA_CACHE, 'quina-player-abc'), false);
  assert.equal(isOldCache('quina-player-old', 'quina-player-abc'), true);
});
